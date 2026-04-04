import { GraphicsContainerRenderer } from "./GraphicsContainerRenderer.js";

/**
 * Render graphics that are positioned relative to a table cell origin.
 */
export class CellGraphicsRenderer extends GraphicsContainerRenderer {
    constructor(pdfDoc, options = {}) {
        super(pdfDoc, options);
    }

    async render(flowable, x, y, _width, context, pageRenderer = null) {
        const {
            height: graphicsHeight,
            spaceBefore,
            totalHeight,
        } = this.getTotalHeight(flowable, 1);

        if (pageRenderer && pageRenderer.dryRun) {
            return totalHeight;
        }

        const pageHeight = this.getPageHeight(pageRenderer, graphicsHeight);
        const drawX = x;
        const drawY = y + spaceBefore;
        const absoluteGraphics = this.toAbsoluteGraphics(
            flowable.graphics,
            drawX,
            drawY,
            graphicsHeight,
            pageHeight,
        );

        await this.graphicsRenderer.render(
            absoluteGraphics,
            pageHeight,
            context,
            pageRenderer,
        );

        return totalHeight;
    }

    calculateHeight(flowable, _width, _context) {
        return (
            (flowable.spaceBefore || 0) +
            (flowable.height || 1) +
            (flowable.spaceAfter || 0)
        );
    }
}
