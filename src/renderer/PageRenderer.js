import { PageState } from "./PageState.js";
import { FlowableRendererRegistry } from "./FlowableRendererRegistry.js";
import { DEFAULT_SPACER_LENGTH } from "../utils/constants.js";
import { createLogger } from "../utils/helpers.js";
import { getDiagnostics } from "../runtime/Diagnostics.js";
import { BASIC_FLOWABLE_TYPES } from "../utils/flowable-manifest.js";

/**
 * Orchestrates flowable layout and rendering, delegating page state to PageState.
 */
export class PageRenderer {
    constructor(pdfDoc, parsedDoc, options = {}) {
        this.doc = pdfDoc;
        this.parsedDoc = parsedDoc;
        this.options = options;
        this.dryRun = options.dryRun || false;

        // Initialize state manager
        this.state = new PageState(pdfDoc, parsedDoc, options);

        // Initialize renderers
        this.rendererRegistry = new FlowableRendererRegistry(pdfDoc, options);
        this.log = createLogger("PageRenderer", options.debug, options);
        this.diagnostics = getDiagnostics(options);

        // Orchestration state
        this._suppressOverflowAdvance = false;
        this._annotationBoundsStack = [];
        this._warnedUnsupportedFeatures = new Set();

        // Context for rendering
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

    // Property delegations to state
    get pageNumber() { return this.state.pageNumber; }
    set pageNumber(v) { this.state.pageNumber = v; }
    get currentY() { return this.state.currentY; }
    set currentY(v) { this.state.currentY = v; }
    get frameTop() { return this.state.frameTop; }
    set frameTop(v) { this.state.frameTop = v; }
    get frameBottom() { return this.state.frameBottom; }
    set frameBottom(v) { this.state.frameBottom = v; }
    get frameLeft() { return this.state.frameLeft; }
    set frameLeft(v) { this.state.frameLeft = v; }
    get frameWidth() { return this.state.frameWidth; }
    set frameWidth(v) { this.state.frameWidth = v; }
    get currentTemplate() { return this.state.currentTemplate; }
    set currentTemplate(v) { this.state.currentTemplate = v; }
    get currentFrame() { return this.state.currentFrame; }
    set currentFrame(v) { this.state.currentFrame = v; }
    get currentFrameIndex() { return this.state.currentFrameIndex; }
    set currentFrameIndex(v) { this.state.currentFrameIndex = v; }
    get nextTemplateName() { return this.state.nextTemplateName; }
    set nextTemplateName(v) { this.state.nextTemplateName = v; }
    get isPageEmpty() { return this.state.isPageEmpty; }
    set isPageEmpty(v) { this.state.isPageEmpty = v; }
    get pendingPage() { return this.state.pendingPage; }
    set pendingPage(v) { this.state.pendingPage = v; }

    get _frameChanged() { return this.state.frameChanged; }
    set _frameChanged(v) { this.state.frameChanged = v; }
    get _suppressInlineForeground() { return this.state.suppressInlineForeground; }
    set _suppressInlineForeground(v) { this.state.suppressInlineForeground = v; }

    /**
     * Start a new page
     */
    async startNewPage() {
        await this.state.startNewPage(this.context, this);
    }

    /**
     * Ensure the current pending page is actually added to the PDF
     */
    async _ensurePage() {
        await this.state.ensurePage(this.context, this);
    }

    _drawFrameBoundary(frame) {
        this.state.drawFrameBoundary(frame);
    }

    async setCurrentFrame(indexOrName) {
        await this.state.setCurrentFrame(indexOrName, this.context, this);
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
     * Draw background page graphics
     */
    async _drawBackgroundGraphics() {
        await this.state.drawBackgroundGraphics(this.context, this);
    }

    /**
     * Draw foreground page graphics
     */
    async _drawForegroundGraphics() {
        await this.state.drawForegroundGraphics(this.context, this);
    }

    /**
     * Render a flowable element
     */
    async renderFlowable(element) {
        if (!element) return 0;

        const renderer = this.rendererRegistry.getRenderer(element.type);
        if (!renderer) return 0;

        if (!BASIC_FLOWABLE_TYPES.has(element.type)) {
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

            if (availableHeight < requiredHeight && !this.isPageEmpty) {
                if (typeof renderer.split === "function") {
                    const splitResult = await renderer.split(
                        element,
                        this.frameWidth,
                        availableHeight,
                        this.context,
                        this,
                    );

                    if (splitResult && splitResult.length === 2 && splitResult[0]) {
                        const [fitPart, remainingPart] = splitResult;
                        const height = await renderer.render(
                            fitPart,
                            this.frameLeft,
                            this.currentY,
                            this.frameWidth,
                            this.context,
                            this,
                        );

                        this.currentY += height;
                        this.isPageEmpty = false;

                        if (suppressOverflowAdvance) {
                            return height;
                        }

                        await this.nextFrame();
                        if (this.pendingPage) await this._ensurePage();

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

        if (this.currentY >= this.frameBottom - this._getReservedHeight()) {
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

    setPageCount(count) {
        this.context.pageCount = count;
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

    async cleanup() {
        if (this.rendererRegistry) {
            await this.rendererRegistry.cleanup();
        }
    }
}
