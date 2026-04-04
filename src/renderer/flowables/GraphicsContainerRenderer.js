import { GraphicsRenderer } from "../GraphicsRenderer.js";

/**
 * Shared helpers for flowables that host nested graphics.
 */
export class GraphicsContainerRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this.graphicsRenderer = new GraphicsRenderer(pdfDoc, options);
    }

    getTotalHeight(flowable, defaultHeight = 1) {
        const height = flowable.height || defaultHeight;
        const spaceBefore = flowable.spaceBefore || 0;
        const spaceAfter = flowable.spaceAfter || 0;

        return {
            height,
            spaceBefore,
            spaceAfter,
            totalHeight: spaceBefore + height + spaceAfter,
        };
    }

    getAlignedX(x, width, itemWidth, align = "left") {
        const normalized = String(align || "left").toLowerCase();
        if (normalized === "center") {
            return x + (width - itemWidth) / 2;
        }
        if (normalized === "right") {
            return x + width - itemWidth;
        }
        return x;
    }

    getPageHeight(pageRenderer, fallbackHeight) {
        return (
            pageRenderer?.currentTemplate?.pageSize?.[1] ||
            this.doc.page?.height ||
            fallbackHeight
        );
    }

    async renderTranslatedGraphics(
        graphics,
        drawX,
        drawY,
        width,
        height,
        context,
        pageRenderer,
    ) {
        if (!graphics || graphics.length === 0) {
            return;
        }

        this.doc.save();
        this.doc.translate(drawX, drawY);
        this.doc.rect(0, 0, width, height).clip();
        await this.graphicsRenderer.render(
            graphics,
            height,
            context,
            pageRenderer,
        );
        this.doc.restore();
    }

    toAbsoluteGraphics(graphics, drawX, drawY, height, pageHeight) {
        return (graphics || []).map((graphic) => {
            const absoluteGraphic = {
                ...graphic,
                x: drawX + (graphic.x || 0),
                relative: false,
            };

            if (graphic.y !== undefined) {
                absoluteGraphic.y = pageHeight - (drawY + height - graphic.y);
            }

            return absoluteGraphic;
        });
    }
}
