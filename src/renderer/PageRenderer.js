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
        const startX = this.frameLeft;
        const startY = this.currentY;
        const startWidth = this.frameWidth;
        const startPageNumber = this.pageNumber;

        // Check if it's a standard flowable from the registry
        const renderer = this.rendererRegistry.getRenderer(element.type);
        if (renderer) {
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

        // Special handling for non-registry/container flowables
        switch (element.type) {
            case "pageBreak":
                await this.startNewPage();
                return 0;

            case "frameBreak":
                if (element.name) {
                    await this.setCurrentFrame(element.name);
                } else {
                    await this.nextFrame();
                }
                return 0;

            case "setNextFrame":
                if (element.name) {
                    const frames = this.currentTemplate.frames;
                    const idx = frames.findIndex((f) => f.id === element.name);
                    if (idx >= 0) {
                        this.currentFrameIndex = idx - 1;
                    }
                }
                return 0;

            case "setNextTemplate":
                this.nextTemplateName = element.name;
                if (this.isPageEmpty || this.pendingPage) {
                    const template =
                        this.parsedDoc.templates[this.nextTemplateName];
                    if (template) {
                        this.currentTemplate = template;
                        await this.setCurrentFrame(0);
                        if (!this.pendingPage) {
                            await this._ensurePage();
                        }
                    }
                    this.nextTemplateName = null;
                }
                return 0;

            case "condPageBreak":
                if (this.getAvailableHeight() < element.height) {
                    await this.startNewPage();
                }
                return 0;

            case "keepTogether":
                return this.renderKeepTogether(element);

            case "pto":
                return this.renderPTO(element);

            case "keepInFrame":
                return this.renderKeepInFrame(element);

            case "indent":
                return this.renderIndent(element);

            case "fixedSize":
                return this.renderFixedSize(element);

            case "imageAndFlowables":
                return this.renderImageAndFlowables(element);

            case "namedString":
                if (element.discard) {
                    this._warnUnsupportedFeature(
                        `namedString:discard:${element.id || ""}`,
                        "[PageRenderer] Warning: namedString discard=\"1\" is parsed but does not have distinct behavior in this renderer.",
                    );
                }
                this._setAliasValue(
                    element.id,
                    this._resolveNamedStringValue(element),
                    element.indexName,
                    {
                        newOnly: element.newOnly,
                    },
                );
                return 0;

            case "alias":
                this._setAliasValue(element.id, element.value);
                return 0;

            case "name":
                this._setAliasValue(element.id, element.value);
                return 0;

            case "setName":
                this._setAliasValue(element.id, element.value);
                return 0;

            case "seqReset":
                this.context.sequences.set(element.id || "default", 0);
                return 0;

            case "bookmark":
            case "outlineAdd":
                return this._renderBookmark(element);

            case "barCode":
                return this._renderBarcode(element);

            case "bookmarkPage":
                if (element.name) {
                    await this._ensurePage();
                    const fit = (element.fit || "XYZ").toUpperCase();
                    if (fit === "FIT") {
                        this.doc.addNamedDestination(element.name, "Fit");
                    } else if (fit === "FITH") {
                        this.doc.addNamedDestination(
                            element.name,
                            "FitH",
                            element.top ?? this.currentY,
                        );
                    } else if (fit === "FITV") {
                        this.doc.addNamedDestination(
                            element.name,
                            "FitV",
                            element.left ?? this.frameLeft,
                        );
                    } else if (fit === "FITR") {
                        this.doc.addNamedDestination(
                            element.name,
                            "FitR",
                            element.left ?? this.frameLeft,
                            element.bottom ?? this.currentY,
                            element.right ?? this.frameLeft + this.frameWidth,
                            element.top ?? this.currentY,
                        );
                    } else {
                        this.doc.addNamedDestination(
                            element.name,
                            "XYZ",
                            element.left ?? this.frameLeft,
                            element.top ?? this.currentY,
                            element.zoom ?? null,
                        );
                    }
                }
                return 0;

            case "showIndex":
                this._warnUnsupportedFeature(
                    `showIndex:${element.name || ""}:${element.style || ""}:${element.tableStyle || ""}`,
                    `[PageRenderer] Warning: showIndex(name=${element.name || ""}) is parsed but not implemented.`,
                );
                return 0;

            case "link":
                return this.renderLink(element);

            case "topPadder":
                for (const child of element.children) {
                    await this.renderFlowable(child);
                }
                return 0;

            default:
                return 0;
        }
    }

    async _renderBookmark(element) {
        if (element.name) {
            await this._ensurePage();
            this.doc.addNamedDestination(
                element.name,
                "XYZ",
                element.x ?? this.frameLeft,
                element.y ?? this.currentY,
                null,
            );
        }

        const level = element.level || 0;
        while (this.outlineStack.length > level + 1) {
            this.outlineStack.pop();
        }
        const parent = this.outlineStack[this.outlineStack.length - 1];
        const newItem = parent.addItem(element.title, {
            expanded: !element.closed,
        });
        this.outlineStack.push(newItem);
        return 0;
    }

    async _renderBarcode(element) {
        return this.renderWithOverflow(async () => {
            const renderHeight =
                element.height || element.barHeight || DEFAULT_BARCODE_HEIGHT;
            if (
                this.getAvailableHeight() < renderHeight &&
                this.currentY > this.frameTop + 1
            ) {
                await this.nextFrame();
            }
            const heightInMm =
                (element.barHeight || DEFAULT_BARCODE_HEIGHT) * POINTS_TO_MM;
            let png = await bwipjs.toBuffer({
                bcid: element.symbol,
                text: element.code,
                scale: element.scale || 1,
                height: heightInMm,
                includetext: element.text,
                textxalign: element.align,
                rotate: element.rotate ? "R" + element.rotate : "N",
            });
            // Normalize to a Buffer if bwip-js returns a Uint8Array in this environment.
            if (typeof Buffer !== "undefined" && !Buffer.isBuffer(png)) {
                try {
                    png = Buffer.from(png);
                } catch {
                    // If conversion fails, let pdfkit produce its own error — we attempted best-effort normalization.
                }
            }
            this.doc.image(
                png,
                this.frameLeft + (element.x || 0),
                this.currentY + (element.y || 0),
                {
                    width: element.width,
                    height: renderHeight,
                    align: element.align,
                },
            );
            return renderHeight;
        });
    }

    /**
     * Render with overflow handling
     */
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

    async renderKeepTogether(element) {
        // Estimate total height using registry renderers
        let totalHeight = 0;
        for (const child of element.children) {
            const renderer = this.rendererRegistry.getRenderer(child.type);
            if (renderer) {
                totalHeight += await renderer.calculateHeight(
                    child,
                    this.frameWidth,
                    this.context,
                    this,
                );
            } else {
                totalHeight += MIN_CONTENT_SPACE; // Default estimate for unknown
            }
        }

        // Check if we need new page/frame
        if (
            this.getAvailableHeight() < totalHeight &&
            this.currentY > this.frameTop + MIN_CONTENT_SPACE
        ) {
            await this.nextFrame();
        }

        // Render children
        for (const child of element.children) {
            await this.renderFlowable(child);
        }

        return 0; // Height already tracked by children
    }

    _containsForbiddenFlowables(element, forbiddenTypes) {
        if (!element?.children) return null;
        for (const child of element.children) {
            if (forbiddenTypes.has(child.type)) {
                return child.type;
            }
            const nested =
                this._containsForbiddenFlowables(child, forbiddenTypes) ||
                this._containsForbiddenFlowables(
                    { children: child.header || [] },
                    forbiddenTypes,
                ) ||
                this._containsForbiddenFlowables(
                    { children: child.trailer || [] },
                    forbiddenTypes,
                );
            if (nested) return nested;
        }
        return null;
    }

    _assertSupportedContainerContent(element, containerType) {
        const forbiddenTypes = new Set([
            "frameBreak",
            "pageBreak",
            "setNextFrame",
            "setNextTemplate",
            "condPageBreak",
        ]);
        const offendingType = this._containsForbiddenFlowables(
            element,
            forbiddenTypes,
        );
        if (offendingType) {
            throw new Error(
                `${containerType} does not support nested ${offendingType} flowables`,
            );
        }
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

    _cloneFlowableWithSpacing(flowable, spacing = {}) {
        return {
            ...flowable,
            ...(spacing.spaceBefore !== undefined
                ? { spaceBefore: spacing.spaceBefore }
                : {}),
            ...(spacing.spaceAfter !== undefined
                ? { spaceAfter: spacing.spaceAfter }
                : {}),
        };
    }

    _getFlowableSpacing(flowable) {
        if (!flowable) {
            return { spaceBefore: 0, spaceAfter: 0 };
        }

        if (flowable.type === "para") {
            const paragraphRenderer = this.rendererRegistry.getRenderer("para");
            const style = paragraphRenderer?.resolveStyle
                ? paragraphRenderer.resolveStyle(flowable, this.context)
                : {};
            return {
                spaceBefore: style.spaceBefore || 0,
                spaceAfter: style.spaceAfter || 0,
            };
        }

        if (flowable.type === "pre") {
            const preRenderer = this.rendererRegistry.getRenderer("pre");
            const style = preRenderer?.resolveStyle
                ? preRenderer.resolveStyle(flowable, this.context)
                : this.context.styles?.[flowable.style] ||
                this.context.styles?.Code ||
                {};
            return {
                spaceBefore: style.spaceBefore || 0,
                spaceAfter: style.spaceAfter || 0,
            };
        }

        return {
            spaceBefore: flowable.spaceBefore || 0,
            spaceAfter: flowable.spaceAfter || 0,
        };
    }

    _mergeAdjacentFlowableSpacing(children) {
        if (!children || children.length === 0) return [];

        const mergedChildren = [];
        let previousSpaceAfter = 0;

        for (const child of children) {
            const { spaceBefore, spaceAfter } = this._getFlowableSpacing(child);
            const adjustedSpaceBefore =
                mergedChildren.length === 0
                    ? spaceBefore
                    : Math.max(0, spaceBefore - previousSpaceAfter);

            mergedChildren.push(
                this._cloneFlowableWithSpacing(child, {
                    spaceBefore: adjustedSpaceBefore,
                }),
            );
            previousSpaceAfter = spaceAfter;
        }

        return mergedChildren;
    }

    async _calculateFlowablesHeight(children, width) {
        let totalHeight = 0;
        for (const child of children) {
            const renderer = this.rendererRegistry.getRenderer(child.type);
            if (renderer) {
                totalHeight += await renderer.calculateHeight(
                    child,
                    width,
                    this.context,
                    this,
                );
            } else {
                totalHeight += MIN_CONTENT_SPACE;
            }
        }
        return totalHeight;
    }

    async _renderChildrenTruncated(children, maxHeight) {
        const savedSuppressOverflow = this._suppressOverflowAdvance;
        const startY = this.currentY;
        this._suppressOverflowAdvance = true;

        try {
            for (const child of children) {
                if (this.currentY - startY >= maxHeight) {
                    break;
                }
                await this.renderFlowable(child);
            }
        } finally {
            this._suppressOverflowAdvance = savedSuppressOverflow;
        }

        this.currentY = Math.min(this.currentY, startY + maxHeight);
    }

    async _renderChildrenScaled(children, scaleFactor, maxHeight) {
        const savedSuppressOverflow = this._suppressOverflowAdvance;
        const savedFrameLeft = this.frameLeft;
        const savedFrameWidth = this.frameWidth;
        const savedFrameTop = this.frameTop;
        const savedFrameBottom = this.frameBottom;
        const savedCurrentY = this.currentY;

        this._suppressOverflowAdvance = true;

        if (!this.dryRun) {
            this.doc.save();
            this.doc.translate(savedFrameLeft, savedCurrentY);
            this.doc.scale(scaleFactor);
        }

        try {
            this.frameLeft = 0;
            this.currentY = 0;
            this.frameTop = 0;
            this.frameBottom = maxHeight / scaleFactor;

            for (const child of children) {
                await this.renderFlowable(child);
            }

            const renderedHeight = this.currentY * scaleFactor;
            this.currentY = savedCurrentY + Math.min(renderedHeight, maxHeight);
        } finally {
            this.frameLeft = savedFrameLeft;
            this.frameWidth = savedFrameWidth;
            this.frameTop = savedFrameTop;
            this.frameBottom = savedFrameBottom;
            this._suppressOverflowAdvance = savedSuppressOverflow;

            if (!this.dryRun) {
                this.doc.restore();
            }
        }
    }

    /**
     * Render keep in frame block
     */
    async renderKeepInFrame(element) {
        this._assertSupportedContainerContent(element, "keepInFrame");
        await this._ensurePage();

        if (element.frame !== undefined && element.frame !== null) {
            const frameTarget =
                typeof element.frame === "string" && /^\d+$/.test(element.frame)
                    ? parseInt(element.frame, 10)
                    : element.frame;
            await this.setCurrentFrame(frameTarget);
            await this._ensurePage();
        }

        const savedFrameWidth = this.frameWidth;
        const savedFrameBottom = this.frameBottom;
        const mode = (element.mode || "shrink").toLowerCase();
        const children = element.mergeSpace
            ? this._mergeAdjacentFlowableSpacing(element.children)
            : element.children;

        if (element.maxWidth) {
            this.frameWidth = Math.min(this.frameWidth, element.maxWidth);
        }

        const effectiveMaxHeight =
            element.maxHeight || this.frameBottom - this.currentY;
        const estimatedHeight = await this._calculateFlowablesHeight(
            children,
            this.frameWidth,
        );

        if (estimatedHeight > effectiveMaxHeight) {
            if (mode === "error") {
                throw new Error(
                    `keepInFrame overflow: content height ${estimatedHeight.toFixed(2)} exceeds maxHeight ${effectiveMaxHeight.toFixed(2)}`,
                );
            }
        }

        if (element.maxHeight && mode !== "overflow") {
            this.frameBottom = Math.min(
                this.frameBottom,
                this.currentY + element.maxHeight,
            );
        }

        if (mode === "truncate" && element.maxHeight) {
            if (!this.dryRun) {
                this.doc.save();
                this.doc
                    .rect(
                        this.frameLeft,
                        this.currentY,
                        this.frameWidth,
                        element.maxHeight,
                    )
                    .clip();
            }
            try {
                await this._renderChildrenTruncated(
                    children,
                    element.maxHeight,
                );
            } finally {
                if (!this.dryRun) {
                    this.doc.restore();
                }
            }
        } else if (
            mode === "shrink" &&
            element.maxHeight &&
            estimatedHeight > effectiveMaxHeight
        ) {
            const scaleFactor = Math.max(
                0.01,
                effectiveMaxHeight / estimatedHeight,
            );
            await this._renderChildrenScaled(
                children,
                scaleFactor,
                element.maxHeight,
            );
        } else {
            for (const child of children) {
                await this.renderFlowable(child);
            }
        }

        this.frameWidth = savedFrameWidth;
        this.frameBottom = savedFrameBottom;

        return 0;
    }

    /**
     * Render indented content
     */
    async renderIndent(element) {
        const savedFrameLeft = this.frameLeft;
        const savedFrameWidth = this.frameWidth;

        this.frameLeft += element.left || 0;
        this.frameWidth -= (element.left || 0) + (element.right || 0);

        for (const child of element.children) {
            await this.renderFlowable(child);
        }

        this.frameLeft = savedFrameLeft;
        this.frameWidth = savedFrameWidth;

        return 0;
    }

    async renderFixedSize(element) {
        const startY = this.currentY;
        const savedFrameWidth = this.frameWidth;
        const savedFrameBottom = this.frameBottom;
        const savedSuppressOverflow = this._suppressOverflowAdvance;
        await this._ensurePage();

        if (element.width) {
            this.frameWidth = Math.min(this.frameWidth, element.width);
        }
        if (element.height) {
            this.frameBottom = Math.min(
                this.frameBottom,
                startY + element.height,
            );
        }

        this._suppressOverflowAdvance = true;

        if (element.height && !this.dryRun) {
            this.doc.save();
            this.doc
                .rect(this.frameLeft, startY, this.frameWidth, element.height)
                .clip();
        }

        try {
            for (const child of element.children) {
                await this.renderFlowable(child);
            }
        } finally {
            if (element.height && !this.dryRun) {
                this.doc.restore();
            }
            this._suppressOverflowAdvance = savedSuppressOverflow;
        }

        this.frameWidth = savedFrameWidth;
        this.frameBottom = savedFrameBottom;

        if (element.height) {
            this.currentY = Math.max(this.currentY, startY + element.height);
        }

        return 0;
    }

    async renderImageAndFlowables(element) {
        this._assertSupportedContainerContent(element, "imageAndFlowables");

        const startY = this.currentY;
        const imageRenderer = this.rendererRegistry.getRenderer("image");
        if (!imageRenderer || !element.imageName) {
            this.log("imageAndFlowables missing image renderer or imageName");
            return 0;
        }

        const imageFlowable = {
            type: "image",
            file: element.imageName,
            width: element.imageWidth,
            height: element.imageHeight,
            align: element.imageSide === "right" ? "right" : "left",
            spaceBefore: 0,
            spaceAfter: 0,
            preserveAspectRatio: true,
        };

        const imageHeight = imageRenderer.calculateHeight(
            imageFlowable,
            this.frameWidth,
            this.context,
            this,
        );
        await imageRenderer.render(
            imageFlowable,
            this.frameLeft,
            startY,
            this.frameWidth,
            this.context,
            this,
        );

        const fallbackImageWidth =
            element.imageWidth || Math.min(this.frameWidth * 0.35, 144);
        const imageWidth = imageFlowable.width || fallbackImageWidth;
        const horizontalPadding =
            (element.imagePadding?.left || 0) +
            (element.imagePadding?.right || 0);
        const verticalPadding =
            (element.imagePadding?.top || 0) +
            (element.imagePadding?.bottom || 0);
        const savedFrameLeft = this.frameLeft;
        const savedFrameWidth = this.frameWidth;
        const savedFrameBottom = this.frameBottom;

        if (element.imageSide === "right") {
            this.frameWidth = Math.max(
                MIN_CONTENT_SPACE,
                this.frameWidth - imageWidth - horizontalPadding,
            );
        } else {
            this.frameLeft += imageWidth + horizontalPadding;
            this.frameWidth = Math.max(
                MIN_CONTENT_SPACE,
                this.frameWidth - imageWidth - horizontalPadding,
            );
        }
        this.frameBottom = Math.min(
            this.frameBottom,
            startY + imageHeight + verticalPadding,
        );

        for (const child of element.children) {
            await this.renderFlowable(child);
        }

        const wrappedContentEndY = this.currentY;
        this.frameLeft = savedFrameLeft;
        this.frameWidth = savedFrameWidth;
        this.frameBottom = savedFrameBottom;
        this.currentY = Math.max(
            wrappedContentEndY,
            startY + imageHeight + verticalPadding,
        );

        return 0;
    }

    /**
     * Render link wrapper (wraps children in a clickable link)
     */
    async renderLink(element) {
        const startY = this.currentY;
        const startX = this.frameLeft;
        const startWidth = this.frameWidth;
        const startPageNumber = this.pageNumber;
        await this._ensurePage();
        this._pushAnnotationBoundsCollector();

        try {
            for (const child of element.children) {
                await this.renderFlowable(child);
            }
        } finally {
            const rects = this._popAnnotationBoundsCollector();
            const fallbackBounds = {
                pageNumber: startPageNumber,
                x: startX,
                y: startY,
                width: startWidth,
                height: Math.max(this.currentY - startY, DEFAULT_SPACER_LENGTH),
            };
            const annotationBounds = this._getAnnotationBounds(
                rects,
                fallbackBounds,
            );

            if (element.boxStrokeWidth || element.boxStrokeColor) {
                this.doc.save();
                if (element.boxStrokeColor) {
                    this.doc.strokeColor(element.boxStrokeColor);
                }
                this.doc.lineWidth(element.boxStrokeWidth || 1);
                if (element.boxStrokeDashArray) {
                    const parts = String(element.boxStrokeDashArray)
                        .split(/[\s,]+/)
                        .map(parseFloat)
                        .filter((n) => !isNaN(n));
                    if (parts.length > 0) {
                        this.doc.dash(parts[0], {
                            space: parts[1] || parts[0],
                        });
                    }
                }
                this.doc
                    .rect(
                        annotationBounds.x,
                        annotationBounds.y,
                        annotationBounds.width,
                        annotationBounds.height,
                    )
                    .stroke();
                this.doc.restore();
            }

            if (element.url) {
                this.doc.link(
                    annotationBounds.x,
                    annotationBounds.y,
                    annotationBounds.width,
                    annotationBounds.height,
                    element.url,
                );
            } else if (element.destination) {
                this.doc.goTo(
                    annotationBounds.x,
                    annotationBounds.y,
                    annotationBounds.width,
                    annotationBounds.height,
                    element.destination,
                );
            }

            if (
                rects.some(
                    (rect) => rect.pageNumber !== annotationBounds.pageNumber,
                )
            ) {
                this.log(
                    "link wrapper content crossed a page boundary; annotation bounds were limited to the first page.",
                );
            }
        }

        return 0;
    }

    /**
     * Set total page count for placeholders
     */
    setPageCount(count) {
        this.context.pageCount = count;
    }

    _setAliasValue(id, value, indexName = null, options = {}) {
        if (!id) return;
        const { newOnly = false } = options;

        if (!indexName) {
            if (newOnly && this.context.aliases[id] !== undefined) {
                return;
            }
            this.context.aliases[id] = value;
            return;
        }

        const indexValue = this.context.aliases[indexName];
        const indexKey =
            indexValue !== undefined && indexValue !== null
                ? String(indexValue)
                : "";

        if (
            !this.context.aliases[id] ||
            typeof this.context.aliases[id] !== "object" ||
            Array.isArray(this.context.aliases[id])
        ) {
            this.context.aliases[id] = {};
        }

        if (newOnly && this.context.aliases[id][indexKey] !== undefined) {
            return;
        }
        this.context.aliases[id][indexKey] = value;
    }

    _resolveNamedStringValue(element) {
        if (!element?.content || element.content.length === 0) {
            return element?.value || "";
        }

        const paragraphRenderer = this.rendererRegistry.getRenderer("para");
        if (!paragraphRenderer?.getPlainText) {
            return element.value || "";
        }

        return paragraphRenderer.getPlainText(element.content, this.context);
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
