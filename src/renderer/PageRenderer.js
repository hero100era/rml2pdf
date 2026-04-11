import { GraphicsRenderer } from "./GraphicsRenderer.js";
import { FlowableRendererRegistry } from "./FlowableRendererRegistry.js";
import { rmlToPdfY, POINTS_TO_MM } from "../utils/coordinates.js";
import {
    DEFAULT_BARCODE_HEIGHT,
    DEFAULT_SPACER_LENGTH,
    MIN_CONTENT_SPACE,
} from "../utils/constants.js";
import { createLogger } from "../utils/helpers.js";
import { getDiagnostics } from "../runtime/Diagnostics.js";
import bwipjs from "bwip-js";

/**
 * Manages page layout and rendering
 */
export class PageRenderer {
    constructor(pdfDoc, parsedDoc, options = {}) {
        this.doc = pdfDoc;
        this.parsedDoc = parsedDoc;
        this.options = options;
        this.dryRun = options.dryRun || false;

        // Initialize renderers
        this.graphicsRenderer = new GraphicsRenderer(pdfDoc, options);
        this.rendererRegistry = new FlowableRendererRegistry(pdfDoc, options);
        this.log = createLogger("PageRenderer", options.debug, options);
        this.diagnostics = getDiagnostics(options);

        // State
        this.currentTemplate = null;
        this.currentFrame = null;
        this.currentFrameIndex = 0;
        this.pageNumber = 0;
        this.nextTemplateName = null;
        this.isPageEmpty = true;
        this.pendingPage = false;
        // Track whether a frame change/new page was requested during a render invocation,
        // so we can ensure the page is created exactly once later in renderWithOverflow.
        this._frameChanged = false;
        this._suppressOverflowAdvance = false;
        this._suppressInlineForeground = false; // Set to true by PDFRenderer during main render
        this._annotationBoundsStack = [];
        this._warnedUnsupportedFeatures = new Set();

        // Position tracking
        this.currentY = 0;
        this.frameTop = 0;
        this.frameBottom = 0;
        this.frameLeft = 0;
        this.frameWidth = 0;

        // Context for rendering (defensive defaults for missing parsedDoc properties)
        this.context = {
            styles: parsedDoc?.styles || {},
            tableStyles: parsedDoc?.tableStyles || {},
            listStyles: parsedDoc?.listStyles || {},
            boxStyles: parsedDoc?.boxStyles || {},
            colors: parsedDoc?.colors || {},
            aliases: { ...(parsedDoc?.aliases || {}) },
            sequences: new Map(),
            basePath: options.basePath || process.cwd(),
            pageNumber: 0,
            pageCount: null,
        };

        // Bookmark stack
        this.outlineStack = [this.doc.outline];
        this.ptoStack = [];
    }

    /**
     * Start a new page
     */
    async startNewPage() {
        // Draw foreground graphics on the previous page before starting new one
        if (
            this.pageNumber > 0 &&
            !this.pendingPage &&
            !this._suppressInlineForeground
        ) {
            await this._drawForegroundGraphics();
        }

        // If we already have a pending page that is empty, don't add another one
        // and don't increment page count, JUST apply the template change if any.
        if (this.pendingPage && this.isPageEmpty && this.pageNumber > 0) {
            if (this.nextTemplateName) {
                const template =
                    this.parsedDoc.templates[this.nextTemplateName];
                if (template) {
                    this.currentTemplate = template;
                }
                this.nextTemplateName = null;
                await this.setCurrentFrame(0);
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
        this.context.pageNumber = this.pageNumber;
        this.currentFrameIndex = 0;
        this.isPageEmpty = true;
        this.pendingPage = true;

        // Set up frame state (needed for layout calcs)
        await this.setCurrentFrame(0);
    }

    /**
     * Ensure the current pending page is actually added to the PDF
     */
    async _ensurePage() {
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
                    `[PageRenderer] Warning: pageTemplate rotation=${this.currentTemplate.rotation} is not a supported right-angle rotation.`,
                );
            }
            // Ensure common test helpers that inspect `doc._pages` can find the internal buffer.
            // PDFKit internally stores pages in `_pageBuffer`; make a shallow alias so tests
            // referencing `doc._pages` behave consistently.
            if (this.doc._pageBuffer) {
                this.doc._pages = this.doc._pageBuffer;
            }
        }

        this.pendingPage = false;

        // Only attempt to draw page graphics and frame boundary if a real page exists and not in dryRun.
        if (this.doc.page && !this.dryRun) {
            // Draw background page graphics (first pageGraphics)
            await this._drawBackgroundGraphics();

            // Draw current frame boundary if needed
            if (this.currentFrame) {
                this._drawFrameBoundary(this.currentFrame);
            }
        }
    }

    _drawFrameBoundary(frame) {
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
            this._drawFrameBoundary(frame);
        }
    }

    async setCurrentFrame(indexOrName) {
        const frames = this.currentTemplate.frames;

        let index = indexOrName;
        if (typeof indexOrName === "string") {
            const namedIndex = frames.findIndex((f) => f.id === indexOrName);
            index = namedIndex >= 0 ? namedIndex : 0;
        }

        if (index >= frames.length) {
            await this.startNewPage();
            return;
        }

        this._activateFrame(index);
    }

    /**
     * Move to next frame
     */
    async nextFrame() {
        if (this.ptoStack.length > 0) {
            const pto = this.ptoStack[this.ptoStack.length - 1];
            if (pto.trailer) {
                const savedStack = this.ptoStack;
                this.ptoStack = []; // Prevent infinite loop and double reservation
                for (const el of pto.trailer) {
                    await this.renderFlowable(el);
                }
                this.ptoStack = savedStack;
            }
        }

        // Mark that a frame transition was requested during rendering.
        // This flag is used to avoid materializing the same pending page twice.
        this._frameChanged = true;
        await this.setCurrentFrame(this.currentFrameIndex + 1);

        if (this.ptoStack.length > 0) {
            const pto = this.ptoStack[this.ptoStack.length - 1];
            if (pto.header) {
                const savedStack = this.ptoStack;
                this.ptoStack = [];
                for (const el of pto.header) {
                    await this.renderFlowable(el);
                }
                this.ptoStack = savedStack;
            }
        }
    }

    /**
     * Get available height in current frame
     */
    getAvailableHeight() {
        return this.frameBottom - this.currentY - this._getReservedHeight();
    }

    _getReservedHeight() {
        if (this.ptoStack.length > 0) {
            return this.ptoStack[this.ptoStack.length - 1].trailerHeight || 0;
        }
        return 0;
    }

    async renderPTO(element) {
        // Calculate trailer height to reserve space
        const trailerHeight = await this.calculateBlockHeight(element.trailer);

        this.ptoStack.push({ ...element, trailerHeight });

        for (const child of element.children) {
            await this.renderFlowable(child);
        }

        this.ptoStack.pop();
        return 0;
    }

    async calculateBlockHeight(elements) {
        if (!elements) return 0;
        let total = 0;
        for (const el of elements) {
            const renderer = this.rendererRegistry.getRenderer(el.type);
            if (renderer) {
                total += await renderer.calculateHeight(
                    el,
                    this.frameWidth,
                    this.context,
                    this,
                );
            } else {
                total += DEFAULT_SPACER_LENGTH; // Fallback estimate
            }
        }
        return total;
    }

    /**
     * Draw background page graphics (first pageGraphics element)
     */
    async _drawBackgroundGraphics() {
        if (!this.currentTemplate.pageGraphicsBackground) return;

        const pageHeight = this.currentTemplate.pageSize[1];
        await this.graphicsRenderer.render(
            this.currentTemplate.pageGraphicsBackground,
            pageHeight,
            this.context,
            this,
        );
    }

    /**
     * Draw foreground page graphics (second pageGraphics element)
     */
    async _drawForegroundGraphics() {
        if (!this.currentTemplate.pageGraphicsForeground) return;

        const pageHeight = this.currentTemplate.pageSize[1];
        await this.graphicsRenderer.render(
            this.currentTemplate.pageGraphicsForeground,
            pageHeight,
            this.context,
            this,
        );
    }

    /**
     * Render a flowable element
     * @returns {Promise<number>} Height consumed
     */
    async renderFlowable(element) {
        if (!element) return 0;

        // Check if it's a standard flowable from the registry
        const renderer = this.rendererRegistry.getRenderer(element.type);
        if (!renderer) return 0;

        // Only use renderWithOverflow for basic flowables that consume space
        // and need frame/page break management. Containers and control types
        // handle their own flow or don't consume space.
        const basicFlowableTypes = new Set([
            "para",
            "table",
            "image",
            "list",
            "spacer",
            "hr",
            "pre",
            "illustration",
            "barCode",
            "cellGraphics",
        ]);

        if (!basicFlowableTypes.has(element.type)) {
            return renderer.render(
                element,
                this.frameLeft,
                this.currentY,
                this.frameWidth,
                this.context,
                this,
            );
        }

        const startX = this.frameLeft;
        const startY = this.currentY;
        const startWidth = this.frameWidth;
        const startPageNumber = this.pageNumber;

        const height = await this.renderWithOverflow(async () => {
                const requiredHeight = await renderer.calculateHeight(
                    element,
                    this.frameWidth,
                    this.context,
                    this,
                );
                const suppressOverflowAdvance = this._suppressOverflowAdvance;
                const availableHeight = this.getAvailableHeight();

                // Move to next frame if it doesn't fit
                if (availableHeight < requiredHeight && !this.isPageEmpty) {
                    // If renderer supports splitting, try to split
                    if (typeof renderer.split === "function") {
                        const splitResult = await renderer.split(
                            element,
                            this.frameWidth,
                            availableHeight,
                            this.context,
                            this,
                        );

                        if (
                            splitResult &&
                            splitResult.length === 2 &&
                            splitResult[0]
                        ) {
                            const [fitPart, remainingPart] = splitResult;
                            const height = await renderer.render(
                                fitPart,
                                this.frameLeft,
                                this.currentY,
                                this.frameWidth,
                                this.context,
                                this,
                            );

                            // We consumed some height, but we need to render the rest in the next frame
                            this.currentY += height;
                            this.isPageEmpty = false;

                            if (suppressOverflowAdvance) {
                                return height;
                            }

                            await this.nextFrame();
                            if (this.pendingPage) await this._ensurePage();

                            // Render the remaining part recursively
                            return await this.renderFlowable(remainingPart);
                        }
                    }

                    if (suppressOverflowAdvance) {
                        return await renderer.render(
                            element,
                            this.frameLeft,
                            this.currentY,
                            this.frameWidth,
                            this.context,
                            this,
                        );
                    }

                    // If no split or split failed, move to next frame as before
                    await this.nextFrame();
                    if (this.pendingPage) await this._ensurePage();
                }

                return await renderer.render(
                    element,
                    this.frameLeft,
                    this.currentY,
                    this.frameWidth,
                    this.context,
                    this,
                );
            });
            this._recordAnnotationBounds(
                startX,
                startY,
                startWidth,
                height,
                startPageNumber,
            );
            return height;
    }

    async renderWithOverflow(renderFn) {
        await this._ensurePage();
        const height = await renderFn();
        this.currentY += height;
        if (height > 0) {
            this.isPageEmpty = false;
        }

        // Check if we've exceeded frame (respecting reserved space)
        if (this.currentY >= this.frameBottom - this._getReservedHeight()) {
            // Only trigger a frame change if one wasn't already triggered inside renderFn
            if (!this._frameChanged && !this._suppressOverflowAdvance) {
                await this.nextFrame();
                if (this.pendingPage) await this._ensurePage();
            }
        }

        return height;
    }

    _pushAnnotationBoundsCollector() {
        this._annotationBoundsStack.push([]);
    }

    _popAnnotationBoundsCollector() {
        return this._annotationBoundsStack.pop() || [];
    }

    _recordAnnotationBounds(x, y, width, height, pageNumber = this.pageNumber) {
        if (this._annotationBoundsStack.length === 0) return;
        if (!(width > 0) || !(height > 0)) return;

        this._annotationBoundsStack[
            this._annotationBoundsStack.length - 1
        ].push({
            pageNumber,
            x,
            y,
            width,
            height,
        });
    }

    _getAnnotationBounds(rects, fallback) {
        if (!rects || rects.length === 0) {
            return fallback;
        }

        const firstPageNumber = rects[0].pageNumber;
        const samePageRects = rects.filter(
            (rect) => rect.pageNumber === firstPageNumber,
        );
        if (samePageRects.length === 0) {
            return fallback;
        }

        const minX = Math.min(...samePageRects.map((rect) => rect.x));
        const minY = Math.min(...samePageRects.map((rect) => rect.y));
        const maxX = Math.max(
            ...samePageRects.map((rect) => rect.x + rect.width),
        );
        const maxY = Math.max(
            ...samePageRects.map((rect) => rect.y + rect.height),
        );

        return {
            pageNumber: firstPageNumber,
            x: minX,
            y: minY,
            width: maxX - minX,
            height: maxY - minY,
        };
    }

    /**
     * Set total page count for placeholders
     */
    setPageCount(count) {
        this.context.pageCount = count;
    }

    _rotationWarningKey() {
        return `rotation:${this.currentTemplate?.id || "unknown"}:${this.currentTemplate?.rotation || 0}`;
    }

    _warn(key, message) {
        if (this._warnedUnsupportedFeatures.has(key)) {
            return;
        }
        this._warnedUnsupportedFeatures.add(key);
        if (this.diagnostics?.warn) {
            this.diagnostics.warn(message);
            return;
        }
        console.warn(message);
    }

    _warnUnsupportedFeature(key, message) {
        this._warn(key, message);
    }

    /**
     * Clean up resources
     */
    async cleanup() {
        if (this.rendererRegistry) {
            await this.rendererRegistry.cleanup();
        }
    }
}
