import { MIN_CONTENT_SPACE } from "../../utils/constants.js";

/**
 * Renderer for container flowables that group or layout other flowables
 */
export class ContainerRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
    }

    async calculateHeight(element, width, context, pageRenderer) {
        if (!pageRenderer) return 0;

        switch (element.type) {
            case "keepTogether":
                let totalHeight = 0;
                for (const child of element.children) {
                    const renderer =
                        pageRenderer.rendererRegistry.getRenderer(child.type);
                    if (renderer) {
                        totalHeight += await renderer.calculateHeight(
                            child,
                            width,
                            context,
                            pageRenderer,
                        );
                    } else {
                        totalHeight += MIN_CONTENT_SPACE;
                    }
                }
                return totalHeight;

            case "indent":
            case "topPadder":
            case "keepInFrame":
                return 0; // These don't have a fixed height or are zero-height actions

            case "fixedSize":
                return element.height || 0;

            case "imageAndFlowables":
                return 0; // Complexity is handled in render

            default:
                return 0;
        }
    }

    async render(element, x, y, width, context, pageRenderer) {
        if (!pageRenderer) return 0;

        switch (element.type) {
            case "keepTogether":
                return this._renderKeepTogether(
                    element,
                    x,
                    y,
                    width,
                    context,
                    pageRenderer,
                );

            case "keepInFrame":
                return this._renderKeepInFrame(
                    element,
                    x,
                    y,
                    width,
                    context,
                    pageRenderer,
                );

            case "indent":
                return this._renderIndent(
                    element,
                    x,
                    y,
                    width,
                    context,
                    pageRenderer,
                );

            case "fixedSize":
                return this._renderFixedSize(
                    element,
                    x,
                    y,
                    width,
                    context,
                    pageRenderer,
                );

            case "imageAndFlowables":
                return this._renderImageAndFlowables(
                    element,
                    x,
                    y,
                    width,
                    context,
                    pageRenderer,
                );

            case "topPadder":
                for (const child of element.children) {
                    await pageRenderer.renderFlowable(child);
                }
                return 0;

            default:
                return 0;
        }
    }

    async _renderKeepTogether(element, x, y, width, context, pageRenderer) {
        // Estimate total height
        const totalHeight = await this.calculateHeight(
            element,
            width,
            context,
            pageRenderer,
        );

        // Check if we need new page/frame
        if (
            pageRenderer.getAvailableHeight() < totalHeight &&
            pageRenderer.currentY > pageRenderer.frameTop + MIN_CONTENT_SPACE
        ) {
            await pageRenderer.nextFrame();
        }

        // Render children
        for (const child of element.children) {
            await pageRenderer.renderFlowable(child);
        }

        return 0;
    }

    async _renderKeepInFrame(element, x, y, width, context, pageRenderer) {
        this._assertSupportedContainerContent(element, "keepInFrame");
        await pageRenderer._ensurePage();

        if (element.frame !== undefined && element.frame !== null) {
            const frameTarget =
                typeof element.frame === "string" && /^\d+$/.test(element.frame)
                    ? parseInt(element.frame, 10)
                    : element.frame;
            await pageRenderer.setCurrentFrame(frameTarget);
            await pageRenderer._ensurePage();
        }

        const savedFrameWidth = pageRenderer.frameWidth;
        const savedFrameBottom = pageRenderer.frameBottom;
        const mode = (element.mode || "shrink").toLowerCase();
        const children = element.mergeSpace
            ? this._mergeAdjacentFlowableSpacing(
                  element.children,
                  context,
                  pageRenderer,
              )
            : element.children;

        if (element.maxWidth) {
            pageRenderer.frameWidth = Math.min(
                pageRenderer.frameWidth,
                element.maxWidth,
            );
        }

        const effectiveMaxHeight =
            element.maxHeight ||
            pageRenderer.frameBottom - pageRenderer.currentY;
        const estimatedHeight = await this._calculateFlowablesHeight(
            children,
            pageRenderer.frameWidth,
            context,
            pageRenderer,
        );

        if (estimatedHeight > effectiveMaxHeight) {
            if (mode === "error") {
                throw new Error(
                    `keepInFrame overflow: content height ${estimatedHeight.toFixed(2)} exceeds maxHeight ${effectiveMaxHeight.toFixed(2)}`,
                );
            }
        }

        if (element.maxHeight && mode !== "overflow") {
            pageRenderer.frameBottom = Math.min(
                pageRenderer.frameBottom,
                pageRenderer.currentY + element.maxHeight,
            );
        }

        if (mode === "truncate" && element.maxHeight) {
            if (!pageRenderer.dryRun) {
                this.doc.save();
                this.doc
                    .rect(
                        pageRenderer.frameLeft,
                        pageRenderer.currentY,
                        pageRenderer.frameWidth,
                        element.maxHeight,
                    )
                    .clip();
            }
            try {
                await this._renderChildrenTruncated(
                    children,
                    element.maxHeight,
                    pageRenderer,
                );
            } finally {
                if (!pageRenderer.dryRun) {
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
                pageRenderer,
            );
        } else {
            for (const child of children) {
                await pageRenderer.renderFlowable(child);
            }
        }

        pageRenderer.frameWidth = savedFrameWidth;
        pageRenderer.frameBottom = savedFrameBottom;

        return 0;
    }

    async _renderIndent(element, x, y, width, context, pageRenderer) {
        const savedFrameLeft = pageRenderer.frameLeft;
        const savedFrameWidth = pageRenderer.frameWidth;

        pageRenderer.frameLeft += element.left || 0;
        pageRenderer.frameWidth -= (element.left || 0) + (element.right || 0);

        for (const child of element.children) {
            await pageRenderer.renderFlowable(child);
        }

        pageRenderer.frameLeft = savedFrameLeft;
        pageRenderer.frameWidth = savedFrameWidth;

        return 0;
    }

    async _renderFixedSize(element, x, y, width, context, pageRenderer) {
        const startY = pageRenderer.currentY;
        const savedFrameWidth = pageRenderer.frameWidth;
        const savedFrameBottom = pageRenderer.frameBottom;
        const savedSuppressOverflow = pageRenderer._suppressOverflowAdvance;
        await pageRenderer._ensurePage();

        if (element.width) {
            pageRenderer.frameWidth = Math.min(
                pageRenderer.frameWidth,
                element.width,
            );
        }
        if (element.height) {
            pageRenderer.frameBottom = Math.min(
                pageRenderer.frameBottom,
                startY + element.height,
            );
        }

        pageRenderer._suppressOverflowAdvance = true;

        if (element.height && !pageRenderer.dryRun) {
            this.doc.save();
            this.doc
                .rect(
                    pageRenderer.frameLeft,
                    startY,
                    pageRenderer.frameWidth,
                    element.height,
                )
                .clip();
        }

        try {
            for (const child of element.children) {
                await pageRenderer.renderFlowable(child);
            }
        } finally {
            if (element.height && !pageRenderer.dryRun) {
                this.doc.restore();
            }
            pageRenderer._suppressOverflowAdvance = savedSuppressOverflow;
        }

        pageRenderer.frameWidth = savedFrameWidth;
        pageRenderer.frameBottom = savedFrameBottom;

        if (element.height) {
            pageRenderer.currentY = Math.max(
                pageRenderer.currentY,
                startY + element.height,
            );
        }

        return 0;
    }

    async _renderImageAndFlowables(
        element,
        x,
        y,
        width,
        context,
        pageRenderer,
    ) {
        this._assertSupportedContainerContent(element, "imageAndFlowables");

        const startY = pageRenderer.currentY;
        const imageRenderer =
            pageRenderer.rendererRegistry.getRenderer("image");
        if (!imageRenderer || !element.imageName) {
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
            pageRenderer.frameWidth,
            context,
            pageRenderer,
        );
        await imageRenderer.render(
            imageFlowable,
            pageRenderer.frameLeft,
            startY,
            pageRenderer.frameWidth,
            context,
            pageRenderer,
        );

        const fallbackImageWidth =
            element.imageWidth || Math.min(pageRenderer.frameWidth * 0.35, 144);
        const imageWidth = imageFlowable.width || fallbackImageWidth;
        const horizontalPadding =
            (element.imagePadding?.left || 0) +
            (element.imagePadding?.right || 0);
        const verticalPadding =
            (element.imagePadding?.top || 0) +
            (element.imagePadding?.bottom || 0);
        const savedFrameLeft = pageRenderer.frameLeft;
        const savedFrameWidth = pageRenderer.frameWidth;
        const savedFrameBottom = pageRenderer.frameBottom;

        if (element.imageSide === "right") {
            pageRenderer.frameWidth = Math.max(
                MIN_CONTENT_SPACE,
                pageRenderer.frameWidth - imageWidth - horizontalPadding,
            );
        } else {
            pageRenderer.frameLeft += imageWidth + horizontalPadding;
            pageRenderer.frameWidth = Math.max(
                MIN_CONTENT_SPACE,
                pageRenderer.frameWidth - imageWidth - horizontalPadding,
            );
        }
        pageRenderer.frameBottom = Math.min(
            pageRenderer.frameBottom,
            startY + imageHeight + verticalPadding,
        );

        for (const child of element.children) {
            await pageRenderer.renderFlowable(child);
        }

        const wrappedContentEndY = pageRenderer.currentY;
        pageRenderer.frameLeft = savedFrameLeft;
        pageRenderer.frameWidth = savedFrameWidth;
        pageRenderer.frameBottom = savedFrameBottom;
        pageRenderer.currentY = Math.max(
            wrappedContentEndY,
            startY + imageHeight + verticalPadding,
        );

        return 0;
    }

    // Helper methods moved from PageRenderer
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

    async _calculateFlowablesHeight(children, width, context, pageRenderer) {
        let totalHeight = 0;
        for (const child of children) {
            const renderer =
                pageRenderer.rendererRegistry.getRenderer(child.type);
            if (renderer) {
                totalHeight += await renderer.calculateHeight(
                    child,
                    width,
                    context,
                    pageRenderer,
                );
            } else {
                totalHeight += MIN_CONTENT_SPACE;
            }
        }
        return totalHeight;
    }

    _getFlowableSpacing(flowable, context, pageRenderer) {
        if (!flowable) {
            return { spaceBefore: 0, spaceAfter: 0 };
        }

        const renderer = pageRenderer.rendererRegistry.getRenderer(
            flowable.type,
        );
        if (renderer && typeof renderer.resolveStyle === "function") {
            const style = renderer.resolveStyle(flowable, context);
            return {
                spaceBefore: style.spaceBefore || 0,
                spaceAfter: style.spaceAfter || 0,
            };
        }

        // Fallback for types without resolveStyle or renderer
        const style = context.styles?.[flowable.style] || {};
        return {
            spaceBefore: flowable.spaceBefore || style.spaceBefore || 0,
            spaceAfter: flowable.spaceAfter || style.spaceAfter || 0,
        };
    }

    _mergeAdjacentFlowableSpacing(children, context, pageRenderer) {
        if (!children || children.length === 0) return [];

        const mergedChildren = [];
        let previousSpaceAfter = 0;

        for (const child of children) {
            const { spaceBefore, spaceAfter } = this._getFlowableSpacing(
                child,
                context,
                pageRenderer,
            );
            const adjustedSpaceBefore =
                mergedChildren.length === 0
                    ? spaceBefore
                    : Math.max(0, spaceBefore - previousSpaceAfter);

            mergedChildren.push({
                ...child,
                spaceBefore: adjustedSpaceBefore,
            });
            previousSpaceAfter = spaceAfter;
        }

        return mergedChildren;
    }

    async _renderChildrenTruncated(children, maxHeight, pageRenderer) {
        const savedSuppressOverflow = pageRenderer._suppressOverflowAdvance;
        const startY = pageRenderer.currentY;
        pageRenderer._suppressOverflowAdvance = true;

        try {
            for (const child of children) {
                if (pageRenderer.currentY - startY >= maxHeight) {
                    break;
                }
                await pageRenderer.renderFlowable(child);
            }
        } finally {
            pageRenderer._suppressOverflowAdvance = savedSuppressOverflow;
        }

        pageRenderer.currentY = Math.min(pageRenderer.currentY, startY + maxHeight);
    }

    async _renderChildrenScaled(children, scaleFactor, maxHeight, pageRenderer) {
        const savedSuppressOverflow = pageRenderer._suppressOverflowAdvance;
        const savedFrameLeft = pageRenderer.frameLeft;
        const savedFrameWidth = pageRenderer.frameWidth;
        const savedFrameTop = pageRenderer.frameTop;
        const savedFrameBottom = pageRenderer.frameBottom;
        const savedCurrentY = pageRenderer.currentY;

        pageRenderer._suppressOverflowAdvance = true;

        if (!pageRenderer.dryRun) {
            this.doc.save();
            this.doc.translate(savedFrameLeft, savedCurrentY);
            this.doc.scale(scaleFactor);
        }

        try {
            pageRenderer.frameLeft = 0;
            pageRenderer.currentY = 0;
            pageRenderer.frameTop = 0;
            pageRenderer.frameBottom = maxHeight / scaleFactor;

            for (const child of children) {
                await pageRenderer.renderFlowable(child);
            }

            const renderedHeight = pageRenderer.currentY * scaleFactor;
            pageRenderer.currentY = savedCurrentY + Math.min(renderedHeight, maxHeight);
        } finally {
            pageRenderer.frameLeft = savedFrameLeft;
            pageRenderer.frameWidth = savedFrameWidth;
            pageRenderer.frameTop = savedFrameTop;
            pageRenderer.frameBottom = savedFrameBottom;
            pageRenderer._suppressOverflowAdvance = savedSuppressOverflow;

            if (!pageRenderer.dryRun) {
                this.doc.restore();
            }
        }
    }
}
