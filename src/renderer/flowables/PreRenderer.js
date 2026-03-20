import { parseColor } from "../../utils/colors.js";
import { ColorHelper } from "../../utils/ColorHelper.js";
import { fontManager } from "../../utils/fonts.js";

/**
 * Render preformatted text flowables
 */
export class PreRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this.colorHelper = new ColorHelper(pdfDoc);
    }

    applyFillColor(color) {
        this.colorHelper.applyFillColor(color);
    }

    applyStrokeColor(color) {
        this.colorHelper.applyStrokeColor(color);
    }

    render(pre, x, y, width, context, pageRenderer = null) {
        const height = this.calculateHeight(pre, width, context);
        if (pageRenderer && pageRenderer.dryRun) {
            return height;
        }

        const style = this.resolveStyle(pre, context);
        const fontName = pre.fontName || style.fontName || "Courier";
        const fontSize = pre.fontSize || style.fontSize || 9;
        const leading = style.leading || fontSize * 1.2;
        const spaceBefore = style.spaceBefore || 0;
        const padding = style.borderPadding || 0;

        const borderWidth = style.borderWidth || 0;
        const borderTopWidth = style.borderTopWidth !== undefined ? style.borderTopWidth : borderWidth;
        const borderBottomWidth = style.borderBottomWidth !== undefined ? style.borderBottomWidth : borderWidth;
        const borderLeftWidth = style.borderLeftWidth !== undefined ? style.borderLeftWidth : borderWidth;
        const borderRightWidth = style.borderRightWidth !== undefined ? style.borderRightWidth : borderWidth;

        let text = (pre.text || "").replace(/\r/g, "");
        if (pre.dedent) {
            text = this.dedentText(text);
        }

        const lines = text.split("\n");

        this.doc.save();
        this.doc.font(fontManager.resolveFont(fontName)).fontSize(fontSize);

        const textWidth = width - (style.leftIndent || 0) - (style.rightIndent || 0) - (padding * 2) - borderLeftWidth - borderRightWidth;

        let totalTextHeight = 0;
        const lineHeights = [];
        for (const line of lines) {
            const h = this.doc.heightOfString(line, { width: textWidth, lineBreak: false });
            const actualH = Math.max(leading, h);
            lineHeights.push(actualH);
            totalTextHeight += actualH;
        }

        const boxX = x + (style.leftIndent || 0);
        const rectTop = y + spaceBefore;
        const boxWidth = width - (style.leftIndent || 0) - (style.rightIndent || 0);
        const rectHeight = totalTextHeight + (padding * 2) + borderTopWidth + borderBottomWidth;

        if (style.backColor) {
            this.doc.save();
            const backColor = parseColor(style.backColor, context.colors);
            this.applyFillColor(backColor);
            if (style.borderRadius) {
                this.doc.roundedRect(boxX, rectTop, boxWidth, rectHeight, style.borderRadius).fill();
            } else {
                this.doc.rect(boxX, rectTop, boxWidth, rectHeight).fill();
            }
            this.doc.restore();
        }

        if (style.borderWidth || borderTopWidth > 0 || borderBottomWidth > 0 || borderLeftWidth > 0 || borderRightWidth > 0) {
            this.doc.save();
            const borderColor = parseColor(style.borderColor || "black", context.colors);
            this.applyStrokeColor(borderColor);
            this.doc.lineWidth(style.borderWidth || borderTopWidth || borderBottomWidth || borderLeftWidth || borderRightWidth);
            this.doc.rect(boxX, rectTop, boxWidth, rectHeight).stroke();
            this.doc.restore();
        }

        const textColor = parseColor(style.textColor || "black", context.colors);
        this.applyFillColor(textColor);

        let textY = rectTop + borderTopWidth + padding;
        const textX = boxX + borderLeftWidth + padding;

        for (let i = 0; i < lines.length; i++) {
            this.doc.text(lines[i], textX, textY, { width: textWidth, lineBreak: true });
            textY += lineHeights[i];
        }

        this.doc.restore();

        return this.calculateHeight(pre, width, context);
    }

    calculateHeight(pre, width, context) {
        const style = this.resolveStyle(pre, context);
        const fontName = pre.fontName || style.fontName || "Courier";
        const fontSize = pre.fontSize || style.fontSize || 9;
        const leading = style.leading || fontSize * 1.2;
        const spaceBefore = style.spaceBefore || 0;
        const spaceAfter = style.spaceAfter || 0;
        const padding = style.borderPadding || 0;

        const borderWidth = style.borderWidth || 0;
        const borderTopWidth = style.borderTopWidth !== undefined ? style.borderTopWidth : borderWidth;
        const borderBottomWidth = style.borderBottomWidth !== undefined ? style.borderBottomWidth : borderWidth;
        const borderLeftWidth = style.borderLeftWidth !== undefined ? style.borderLeftWidth : borderWidth;
        const borderRightWidth = style.borderRightWidth !== undefined ? style.borderRightWidth : borderWidth;

        let text = (pre.text || "").replace(/\r/g, "");
        if (pre.dedent) {
            text = this.dedentText(text);
        }

        const lines = text.split("\n");
        let totalTextHeight = 0;

        this.doc.save();
        this.doc.font(fontManager.resolveFont(fontName)).fontSize(fontSize);

        const textWidth = width - (style.leftIndent || 0) - (style.rightIndent || 0) - (padding * 2) - borderLeftWidth - borderRightWidth;

        for (const line of lines) {
            const h = this.doc.heightOfString(line, { width: textWidth, lineBreak: true });
            totalTextHeight += Math.max(leading, h);
        }

        this.doc.restore();

        const hasAnyVisibleBorder = style.backColor || borderWidth > 0 || borderTopWidth > 0 || borderBottomWidth > 0 || borderLeftWidth > 0 || borderRightWidth > 0;
        const extraVertical = hasAnyVisibleBorder ? (padding * 2) + borderTopWidth + borderBottomWidth : 0;
        return spaceBefore + totalTextHeight + extraVertical + spaceAfter;
    }

    resolveStyle(pre, context) {
        const baseStyle = context.styles?.[pre.style] || context.styles?.Code || {};
        return {
            ...baseStyle,
            fontName: pre.fontName || baseStyle.fontName,
            fontSize: pre.fontSize || baseStyle.fontSize,
            spaceBefore: pre.spaceBefore ?? baseStyle.spaceBefore ?? 0,
            spaceAfter: pre.spaceAfter ?? baseStyle.spaceAfter ?? 0,
        };
    }

    dedentText(text) {
        const lines = text.split("\n");
        let minIndent = Infinity;
        for (const line of lines) {
            if (line.trim()) {
                const indent = line.match(/^(\s*)/)[1].length;
                minIndent = Math.min(minIndent, indent);
            }
        }
        if (minIndent === Infinity || minIndent === 0) return text;
        return lines.map((line) => line.slice(minIndent)).join("\n");
    }
}
