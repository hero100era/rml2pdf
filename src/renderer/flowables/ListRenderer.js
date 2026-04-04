import { parseColor } from "../../utils/colors.js";
import { ColorHelper } from "../../utils/ColorHelper.js";
import { ParagraphRenderer } from "./ParagraphRenderer.js";
import {
    DEFAULT_LIST_LEFT_INDENT,
    DEFAULT_SPACER_LENGTH,
    DEFAULT_LINE_HEIGHT_FACTOR,
} from "../../utils/constants.js";

/**
 * Render list flowables (ul, ol)
 */
export class ListRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this.renderContext = options.renderContext;
        this.fontRegistry = this.renderContext?.fontRegistry;
        this.paragraphRenderer = new ParagraphRenderer(pdfDoc, options);
        this.colorHelper = new ColorHelper(pdfDoc);
        this.rendererRegistry = null;
    }

    _getRendererRegistry(pageRenderer) {
        if (this.rendererRegistry) return this.rendererRegistry;
        if (pageRenderer && pageRenderer.rendererRegistry) {
            this.rendererRegistry = pageRenderer.rendererRegistry;
            return this.rendererRegistry;
        }
        return null;
    }

    applyFillColor(color) {
        this.colorHelper.applyFillColor(color);
    }

    _toAlpha(value, upper = false) {
        let n = Number.parseInt(value, 10);
        if (!Number.isFinite(n) || n < 1) n = 1;

        let result = "";
        while (n > 0) {
            n -= 1;
            result = String.fromCharCode(97 + (n % 26)) + result;
            n = Math.floor(n / 26);
        }

        return upper ? result.toUpperCase() : result;
    }

    _toRoman(value, upper = false) {
        let n = Number.parseInt(value, 10);
        if (!Number.isFinite(n) || n < 1) n = 1;

        const numerals = [
            [1000, "M"],
            [900, "CM"],
            [500, "D"],
            [400, "CD"],
            [100, "C"],
            [90, "XC"],
            [50, "L"],
            [40, "XL"],
            [10, "X"],
            [9, "IX"],
            [5, "V"],
            [4, "IV"],
            [1, "I"],
        ];

        let result = "";
        for (const [amount, symbol] of numerals) {
            while (n >= amount) {
                result += symbol;
                n -= amount;
            }
        }

        return upper ? result : result.toLowerCase();
    }

    _resolveBulletValue(list, item, index) {
        if (
            item.value !== undefined &&
            item.value !== null &&
            item.value !== ""
        ) {
            return item.value;
        }
        return list.start + index;
    }

    _resolveBulletText(list, item, index) {
        const bulletType = item.bulletType || list.bulletType || "bullet";
        const value = this._resolveBulletValue(list, item, index);

        switch (bulletType) {
            case "ordered":
            case "1":
                return `${value}.`;
            case "A":
                return `${this._toAlpha(value, true)}.`;
            case "a":
                return `${this._toAlpha(value, false)}.`;
            case "I":
                return `${this._toRoman(value, true)}.`;
            case "i":
                return `${this._toRoman(value, false)}.`;
            case "circle":
                return "○";
            case "square":
                return "■";
            case "dash":
                return "–";
            case "disc":
            case "bullet":
                return "•";
            default:
                return typeof bulletType === "string" && bulletType.trim()
                    ? bulletType
                    : "•";
        }
    }

    async render(list, x, y, width, context, pageRenderer = null) {
        const totalHeight = this.calculateHeight(
            list,
            width,
            context,
            pageRenderer,
        );
        if (pageRenderer && pageRenderer.dryRun) {
            return totalHeight;
        }

        let currentY = y + (list.spaceBefore || 0);
        const leftIndent = list.leftIndent || DEFAULT_LIST_LEFT_INDENT;
        const registry = this._getRendererRegistry(pageRenderer);

        for (let i = 0; i < list.items.length; i++) {
            const item = list.items[i];
            const bullet = this._resolveBulletText(list, item, i);
            const bulletFontName =
                item.bulletFontName || list.bulletFontName || "Helvetica";
            const bulletFontSize =
                item.bulletFontSize || list.bulletFontSize || 10;

            // Draw bullet
            const bulletColor = parseColor(
                item.bulletColor || list.bulletColor || "black",
                context.colors,
            );
            this.doc.save();
            this.doc
                .font(
                    this.fontRegistry?.resolveFont(bulletFontName) ||
                        bulletFontName,
                )
                .fontSize(bulletFontSize);
            this.applyFillColor(bulletColor);
            this.doc.text(bullet, x, currentY, {
                width: leftIndent - 4,
                align: "right",
                lineBreak: false,
            });
            this.doc.restore();

            // Draw item content
            const contentX = x + leftIndent;
            const contentWidth = width - leftIndent;
            let itemHeight = 0;

            for (const flowable of item.content) {
                const renderer =
                    flowable.type === "para"
                        ? this.paragraphRenderer
                        : registry?.getRenderer(flowable.type);
                if (renderer) {
                    const height = await renderer.render(
                        flowable,
                        contentX,
                        currentY + itemHeight,
                        contentWidth,
                        context,
                        pageRenderer,
                    );
                    itemHeight += height;
                } else if (flowable.type === "spacer") {
                    itemHeight += flowable.length || DEFAULT_SPACER_LENGTH;
                }
            }

            // Minimum height
            if (itemHeight < bulletFontSize * DEFAULT_LINE_HEIGHT_FACTOR) {
                itemHeight = bulletFontSize * DEFAULT_LINE_HEIGHT_FACTOR;
            }

            currentY += itemHeight;
        }

        return totalHeight;
    }

    /**
     * Calculate height consumed by a list
     */
    calculateHeight(list, width, context, pageRenderer = null) {
        let totalHeight = (list.spaceBefore || 0) + (list.spaceAfter || 0);
        const leftIndent = list.leftIndent || DEFAULT_LIST_LEFT_INDENT;
        const registry = this._getRendererRegistry(pageRenderer);

        for (let i = 0; i < list.items.length; i++) {
            const item = list.items[i];
            const contentWidth = width - leftIndent;
            let itemHeight = 0;
            const bulletFontSize =
                item.bulletFontSize || list.bulletFontSize || 10;

            for (const flowable of item.content) {
                const renderer =
                    flowable.type === "para"
                        ? this.paragraphRenderer
                        : registry?.getRenderer(flowable.type);
                if (renderer) {
                    itemHeight += renderer.calculateHeight(
                        flowable,
                        contentWidth,
                        context,
                        pageRenderer,
                    );
                } else if (flowable.type === "spacer") {
                    itemHeight += flowable.length || DEFAULT_SPACER_LENGTH;
                }
            }

            // Minimum height
            if (itemHeight < bulletFontSize * DEFAULT_LINE_HEIGHT_FACTOR) {
                itemHeight = bulletFontSize * DEFAULT_LINE_HEIGHT_FACTOR;
            }

            totalHeight += itemHeight;
        }

        return totalHeight;
    }
}
