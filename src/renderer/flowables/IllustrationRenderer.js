import { parseColor } from "../../utils/colors.js";
import { GraphicsRenderer } from "../GraphicsRenderer.js";

/**
 * Render illustration flowables (graphics container)
 */
export class IllustrationRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this.graphicsRenderer = new GraphicsRenderer(pdfDoc, options);
    }

    async render(illustration, x, y, width, context, pageRenderer = null) {
        const spaceBefore = illustration.spaceBefore || 0;
        const spaceAfter = illustration.spaceAfter || 0;
        const illustrationHeight = illustration.height || 100;
        const totalHeight = spaceBefore + illustrationHeight + spaceAfter;

        if (pageRenderer && pageRenderer.dryRun) {
            return totalHeight;
        }

        const illustrationWidth = illustration.width || 100;

        let drawX = x;
        const align = (illustration.align || "left").toLowerCase();
        if (align === "center") {
            drawX = x + (width - illustrationWidth) / 2;
        } else if (align === "right") {
            drawX = x + width - illustrationWidth;
        }

        const drawY = y + spaceBefore;

        if (illustration.borderStrokeWidth) {
            this.doc.save();
            const borderColor = parseColor(illustration.borderStrokeColor || "black", context.colors);
            this.graphicsRenderer.applyStrokeColor(borderColor);
            this.doc.lineWidth(illustration.borderStrokeWidth);
            this.doc.rect(drawX, drawY, illustrationWidth, illustrationHeight).stroke();
            this.doc.restore();
        }

        if (illustration.graphics && illustration.graphics.length > 0) {
            this.doc.save();
            this.doc.translate(drawX, drawY);
            this.doc.rect(0, 0, illustrationWidth, illustrationHeight).clip();
            await this.graphicsRenderer.render(
                illustration.graphics,
                illustrationHeight,
                context,
                pageRenderer
            );
            this.doc.restore();
        }

        return spaceBefore + illustrationHeight + spaceAfter;
    }

    calculateHeight(illustration, _width, _context) {
        return (illustration.spaceBefore || 0) + (illustration.height || 100) + (illustration.spaceAfter || 0);
    }
}
