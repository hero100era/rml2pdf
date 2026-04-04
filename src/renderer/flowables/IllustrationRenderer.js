import { parseColor } from "../../utils/colors.js";
import { GraphicsContainerRenderer } from "./GraphicsContainerRenderer.js";

/**
 * Render illustration flowables (graphics container)
 */
export class IllustrationRenderer extends GraphicsContainerRenderer {
    constructor(pdfDoc, options = {}) {
        super(pdfDoc, options);
    }

    async render(illustration, x, y, width, context, pageRenderer = null) {
        const {
            height: illustrationHeight,
            spaceBefore,
            spaceAfter,
            totalHeight,
        } = this.getTotalHeight(illustration, 100);

        if (pageRenderer && pageRenderer.dryRun) {
            return totalHeight;
        }

        const illustrationWidth = illustration.width || 100;
        const drawX = this.getAlignedX(
            x,
            width,
            illustrationWidth,
            illustration.align,
        );
        const drawY = y + spaceBefore;

        if (illustration.borderStrokeWidth) {
            this.doc.save();
            const borderColor = parseColor(
                illustration.borderStrokeColor || "black",
                context.colors,
            );
            this.graphicsRenderer.applyStrokeColor(borderColor);
            this.doc.lineWidth(illustration.borderStrokeWidth);
            this.doc
                .rect(drawX, drawY, illustrationWidth, illustrationHeight)
                .stroke();
            this.doc.restore();
        }

        await this.renderTranslatedGraphics(
            illustration.graphics,
            drawX,
            drawY,
            illustrationWidth,
            illustrationHeight,
            context,
            pageRenderer,
        );

        return spaceBefore + illustrationHeight + spaceAfter;
    }

    calculateHeight(illustration, _width, _context) {
        return (
            (illustration.spaceBefore || 0) +
            (illustration.height || 100) +
            (illustration.spaceAfter || 0)
        );
    }
}
