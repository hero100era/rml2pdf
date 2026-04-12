import { rmlToPdfY } from "../utils/coordinates.js";
import { createLogger } from "../utils/helpers.js";
import { getDiagnostics } from "../runtime/Diagnostics.js";
import { GraphicsRenderer } from "./GraphicsRenderer.js";

/**
 * Manages the low-level state of PDF pages, frames, and coordinates.
 */
export class PageState {
    constructor(pdfDoc, parsedDoc, options = {}) {
        this.doc = pdfDoc;
        this.parsedDoc = parsedDoc;
        this.options = options;
        this.dryRun = options.dryRun || false;

        this.graphicsRenderer = new GraphicsRenderer(pdfDoc, options);
        this.log = createLogger("PageState", options.debug, options);
        this.diagnostics = getDiagnostics(options);

        // State
        this.currentTemplate = null;
        this.currentFrame = null;
        this.currentFrameIndex = 0;
        this.pageNumber = 0;
        this.nextTemplateName = null;
        this.isPageEmpty = true;
        this.pendingPage = false;
        
        // Track whether a frame change/new page was requested during a render invocation
        this.frameChanged = false;
        this.suppressInlineForeground = false;
        this.warnedUnsupportedFeatures = new Set();

        // Position tracking
        this.currentY = 0;
        this.frameTop = 0;
        this.frameBottom = 0;
        this.frameLeft = 0;
        this.frameWidth = 0;
    }

    /**
     * Start a new page
     */
    async startNewPage(context, orchestrator) {
        // Draw foreground graphics on the previous page before starting new one
        if (
            this.pageNumber > 0 &&
            !this.pendingPage &&
            !this.suppressInlineForeground
        ) {
            await this.drawForegroundGraphics(context, orchestrator);
        }

        // If we already have a pending page that is empty, don't add another one
        // and don't increment page count, JUST apply the template change if any.
        if (this.pendingPage && this.isPageEmpty && this.pageNumber > 0) {
            if (this.nextTemplateName) {
                const template = this.parsedDoc.templates[this.nextTemplateName];
                if (template) {
                    this.currentTemplate = template;
                }
                this.nextTemplateName = null;
                await this.setCurrentFrame(0, context, orchestrator);
            }
            return;
        }

        // Apply next template if set
        if (this.nextTemplateName) {
            const template = this.parsedDoc.templates[this.nextTemplateName];
            if (template) {
                this.currentTemplate = template;
            }
            this.nextTemplateName = null;
        }

        // Use default template if not set
        if (!this.currentTemplate) {
            this.currentTemplate =
                this.parsedDoc.templates[this.parsedDoc.defaultTemplate];
        }

        this.pageNumber++;
        if (context) context.pageNumber = this.pageNumber;
        this.currentFrameIndex = 0;
        this.isPageEmpty = true;
        this.pendingPage = true;

        // Set up frame state (needed for layout calcs)
        await this.setCurrentFrame(0, context, orchestrator);
    }

    /**
     * Ensure the current pending page is actually added to the PDF
     */
    async ensurePage(context, orchestrator) {
        if (!this.pendingPage) return;

        // Add page if PDFDocument supports it
        if (typeof this.doc.addPage === "function") {
            this.doc.addPage({
                size: this.currentTemplate.pageSize,
                margins: { top: 0, bottom: 0, left: 0, right: 0 },
            });
            const normalizedRotation =
                (((this.currentTemplate?.rotation || 0) % 360) + 360) % 360;
            if (
                [90, 180, 270].includes(normalizedRotation) &&
                this.doc.page?.dictionary?.data
            ) {
                this.doc.page.dictionary.data.Rotate = normalizedRotation;
            } else if (normalizedRotation !== 0) {
                this._warn(
                    this._rotationWarningKey(),
                    `[PageState] Warning: pageTemplate rotation=${this.currentTemplate.rotation} is not a supported right-angle rotation.`,
                );
            }
            
            if (this.doc._pageBuffer) {
                this.doc._pages = this.doc._pageBuffer;
            }
        }

        this.pendingPage = false;

        // Only attempt to draw page graphics and frame boundary if a real page exists and not in dryRun.
        if (this.doc.page && !this.dryRun) {
            // Draw background page graphics (first pageGraphics)
            await this.drawBackgroundGraphics(context, orchestrator);

            // Draw current frame boundary if needed
            if (this.currentFrame) {
                this.drawFrameBoundary(this.currentFrame);
            }
        }
    }

    drawFrameBoundary(frame) {
        if (!frame.showBoundary || this.dryRun) return;

        const [, pageHeight] = this.currentTemplate.pageSize;

        // Use centralized coordinate transformation
        const rectY = rmlToPdfY(frame.y + frame.height, pageHeight);

        this.doc.save();
        this.doc.strokeColor("red").lineWidth(0.5);
        this.doc.rect(frame.x, rectY, frame.width, frame.height).stroke();
        this.doc.restore();
    }

    /**
     * Set current frame by index or name
     */
    _activateFrame(indexOrName) {
        const frames = this.currentTemplate.frames;

        let index = indexOrName;

        // If string, find frame by name
        if (typeof indexOrName === "string") {
            const namedIndex = frames.findIndex((f) => f.id === indexOrName);
            index = namedIndex >= 0 ? namedIndex : 0;
        }

        this.currentFrame = frames[index];
        this.currentFrameIndex = index;

        const [, pageHeight] = this.currentTemplate.pageSize;
        const frame = this.currentFrame;

        // Ensure numeric padding and frame properties with sensible defaults to avoid NaN
        const leftPadding = Number(frame.leftPadding ?? 0);
        const rightPadding = Number(frame.rightPadding ?? 0);
        const topPadding = Number(frame.topPadding ?? 0);
        const bottomPadding = Number(frame.bottomPadding ?? 0);

        const frameX = Number(frame.x ?? 0);
        const frameY = Number(frame.y ?? 0);
        const frameWidthVal = Number(frame.width ?? 0);
        const frameHeightVal = Number(frame.height ?? 0);

        // Calculate frame bounds in PDF coordinates (top-left origin)
        this.frameLeft = frameX + leftPadding;
        // Ensure frameWidth is non-negative
        this.frameWidth = Math.max(
            0,
            frameWidthVal - leftPadding - rightPadding,
        );

        // RML y is from bottom, PDF y is from top - use centralized transformation
        this.frameTop =
            rmlToPdfY(frameY + frameHeightVal, pageHeight) + topPadding;
        this.frameBottom = rmlToPdfY(frameY, pageHeight) - bottomPadding;

        this.currentY = this.frameTop;

        // Draw frame boundary if requested
        if (frame.showBoundary && !this.pendingPage) {
            this.drawFrameBoundary(frame);
        }
    }

    async setCurrentFrame(indexOrName, context, orchestrator) {
        const frames = this.currentTemplate.frames;

        let index = indexOrName;
        if (typeof indexOrName === "string") {
            const namedIndex = frames.findIndex((f) => f.id === indexOrName);
            index = namedIndex >= 0 ? namedIndex : 0;
        }

        if (index >= frames.length) {
            await this.startNewPage(context, orchestrator);
            return;
        }

        this._activateFrame(index);
    }

    /**
     * Draw background page graphics (first pageGraphics element)
     */
    async drawBackgroundGraphics(context, orchestrator) {
        if (!this.currentTemplate.pageGraphicsBackground) return;

        const pageHeight = this.currentTemplate.pageSize[1];
        await this.graphicsRenderer.render(
            this.currentTemplate.pageGraphicsBackground,
            pageHeight,
            context || this.options.renderContext,
            orchestrator || this,
        );
    }

    /**
     * Draw foreground page graphics (second pageGraphics element)
     */
    async drawForegroundGraphics(context, orchestrator) {
        if (!this.currentTemplate.pageGraphicsForeground) return;

        const pageHeight = this.currentTemplate.pageSize[1];
        await this.graphicsRenderer.render(
            this.currentTemplate.pageGraphicsForeground,
            pageHeight,
            context || this.options.renderContext,
            orchestrator || this,
        );
    }

    _rotationWarningKey() {
        return `rotation:${this.currentTemplate?.id || "unknown"}:${this.currentTemplate?.rotation || 0}`;
    }

    _warn(key, message) {
        if (this.warnedUnsupportedFeatures.has(key)) {
            return;
        }
        this.warnedUnsupportedFeatures.add(key);
        if (this.diagnostics?.warn) {
            this.diagnostics.warn(message);
            return;
        }
        console.warn(message);
    }
}
