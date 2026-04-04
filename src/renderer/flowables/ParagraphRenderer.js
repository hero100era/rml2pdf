import PDFDocument from "pdfkit";
import { parseColor } from "../../utils/colors.js";
import { ColorHelper } from "../../utils/ColorHelper.js";
import {
    deepMerge,
    replacePlaceholders,
    normalizeWhitespace,
} from "../../utils/helpers.js";
import { TextLayouter } from "../utils/TextLayouter.js";
import { getDiagnostics } from "../../runtime/Diagnostics.js";

/**
 * Render paragraph flowables with rich text support
 */
export class ParagraphRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this._heightCache = new WeakMap();
        this._measurementCache = new WeakMap();
        this._measurementDoc = null;
        this._measurementFontWarnings = new Set();
        this._warnedUnsupportedInline = new Set();
        this.renderContext = options.renderContext;
        this.fontRegistry = this.renderContext?.fontRegistry;
        this.diagnostics = getDiagnostics(options);
        this.colorHelper = new ColorHelper(pdfDoc);
        this.textLayouter = new TextLayouter(pdfDoc, options);
    }

    applyFillColor(color) {
        this.colorHelper.applyFillColor(color);
    }

    applyStrokeColor(color) {
        this.colorHelper.applyStrokeColor(color);
    }

    /**
     * Get trailing metrics (gap and descender) for visual height calculation
     * @private
     */
    _getTrailingMetrics(style) {
        const fontSize = style.fontSize || 10;
        const leading = style.leading || fontSize * 1.2;
        const optionsLineGap = Math.max(0, leading - fontSize);

        try {
            this.doc
                .font(
                    this.fontRegistry?.resolveFont(
                        style.fontName || "Helvetica",
                    ) ||
                        style.fontName ||
                        "Helvetica",
                )
                .fontSize(fontSize);
        } catch {
            return { trailingGap: optionsLineGap, descender: 0 };
        }

        const font = this.doc._font;
        const descender = font
            ? Math.abs((font.descender / 1000) * fontSize)
            : 0;
        const fontInternalLineGap = font
            ? font.lineHeight(fontSize, true) - font.lineHeight(fontSize, false)
            : 0;

        return {
            trailingGap: fontInternalLineGap + optionsLineGap,
            descender: descender,
        };
    }

    /**
     * Calculate border dimensions from style
     * @private
     * @returns {Object} Border dimensions {padding, borderWidth, top, bottom, left, right}
     */
    _getBorderDimensions(style) {
        const padding = style.borderPadding || 0;
        const borderWidth = style.borderWidth || 0;
        return {
            padding,
            borderWidth,
            top:
                style.borderTopWidth !== undefined
                    ? style.borderTopWidth
                    : borderWidth,
            bottom:
                style.borderBottomWidth !== undefined
                    ? style.borderBottomWidth
                    : borderWidth,
            left:
                style.borderLeftWidth !== undefined
                    ? style.borderLeftWidth
                    : borderWidth,
            right:
                style.borderRightWidth !== undefined
                    ? style.borderRightWidth
                    : borderWidth,
        };
    }

    /**
     * Check if element has any visible border or background
     * @private
     * @returns {boolean}
     */
    _hasVisibleBorderOrBackground(style, borders) {
        return (
            style.backColor ||
            borders.borderWidth > 0 ||
            borders.top > 0 ||
            borders.bottom > 0 ||
            borders.left > 0 ||
            borders.right > 0
        );
    }

    /**
     * Render a paragraph
     * @returns {number} Height consumed
     */
    render(para, x, y, width, context, pageRenderer = null) {
        const effectiveWidth = this._getParagraphEffectiveWidth(width, para);
        const measurement = this._getParagraphMeasurement(
            para,
            effectiveWidth,
            context,
        );
        const naturalHeight = measurement.totalHeight;
        const finalHeight = this._clampParagraphHeight(para, naturalHeight);

        if (pageRenderer && pageRenderer.dryRun) {
            return finalHeight;
        }

        const scaleFactor = this._computeParagraphScaleFactor(
            finalHeight,
            naturalHeight,
        );
        const leftIndent = measurement.style.leftIndent || 0;
        const rightIndent = measurement.style.rightIndent || 0;
        const baseX = x + leftIndent;
        const baseY = y + (measurement.style.spaceBefore || 0);
        const contentWidth = Math.max(
            effectiveWidth - leftIndent - rightIndent,
            0,
        );
        const bulletOffsetX = -leftIndent;

        if (scaleFactor < 1 && naturalHeight > 0) {
            this.doc.save();
            this.doc.translate(baseX, baseY);
            this.doc.scale(scaleFactor);
            this._drawParagraphContent(
                0,
                0,
                contentWidth,
                measurement,
                para,
                context,
                bulletOffsetX,
            );
            this.doc.restore();
        } else {
            this._drawParagraphContent(
                baseX,
                baseY,
                contentWidth,
                measurement,
                para,
                context,
                bulletOffsetX,
            );
        }

        return finalHeight;
    }

    /**
     * Calculate height consumed by a paragraph
     */
    calculateHeight(para, width, context) {
        const effectiveWidth = this._getParagraphEffectiveWidth(width, para);
        const cacheKey = effectiveWidth;

        if (!this._heightCache.has(para)) {
            this._heightCache.set(para, new Map());
        }

        const paraCache = this._heightCache.get(para);
        if (paraCache.has(cacheKey)) {
            return paraCache.get(cacheKey);
        }

        const measurement = this._getParagraphMeasurement(
            para,
            effectiveWidth,
            context,
        );
        const height = this._clampParagraphHeight(
            para,
            measurement.totalHeight,
        );

        paraCache.set(cacheKey, height);
        return height;
    }

    _getMeasurementDoc() {
        if (!this._measurementDoc) {
            this._measurementDoc = new PDFDocument({ autoFirstPage: true });
            this.fontRegistry?.registerDocumentFonts(
                this._measurementDoc,
                this.diagnostics,
            );
        }
        return this._measurementDoc;
    }

    _applyMeasurementFont(doc, fontName, fallback = "Helvetica") {
        const resolved =
            this.fontRegistry?.resolveFont(fontName) || fontName || fallback;
        try {
            doc.font(resolved);
        } catch {
            if (!this._measurementFontWarnings.has(resolved)) {
                this._measurementFontWarnings.add(resolved);
                this._warn(
                    `measurement-font:${resolved}:${fallback}`,
                    `[ParagraphRenderer] Warning: measurement font "${resolved}" unavailable; falling back to ${fallback}.`,
                );
            }
            doc.font(fallback);
        }
    }

    _getParagraphEffectiveWidth(width, para) {
        if (para.maxWidth && para.maxWidth < width) {
            return para.maxWidth;
        }
        return width;
    }

    _getParagraphMeasurement(para, width, context) {
        const cacheKey = width;
        if (!this._measurementCache.has(para)) {
            this._measurementCache.set(para, new Map());
        }

        const cache = this._measurementCache.get(para);
        if (cache.has(cacheKey)) {
            return cache.get(cacheKey);
        }

        const style = this.resolveStyle(para, context);
        const borders = this._getBorderDimensions(style);
        const innerWidth = Math.max(
            width - (style.leftIndent || 0) - (style.rightIndent || 0),
            0,
        );
        const textWidth = Math.max(
            innerWidth - borders.padding * 2 - borders.left - borders.right,
            0,
        );
        const { textHeight } = this._measureParagraphText(
            para,
            textWidth,
            style,
            context,
        );
        const hasAnyVisibleBorder = this._hasVisibleBorderOrBackground(
            style,
            borders,
        );
        const extraVertical = hasAnyVisibleBorder
            ? borders.padding * 2 + borders.top + borders.bottom
            : 0;
        const drawHeight = textHeight + extraVertical;
        const totalHeight =
            (style.spaceBefore || 0) + drawHeight + (style.spaceAfter || 0);
        const metrics = this._getTrailingMetrics(style);
        const visualHeight = Math.max(drawHeight - metrics.trailingGap, 0);
        const borderBoxHeight = style.backColor ? visualHeight : drawHeight;

        const measurement = {
            style,
            borders,
            textWidth,
            drawHeight,
            totalHeight,
            borderBoxHeight,
            metrics,
        };

        cache.set(cacheKey, measurement);
        return measurement;
    }

    _measureParagraphText(para, textWidth, style, context) {
        const lineHeight = style.leading || style.fontSize * 1.2;

        if (para._lines) {
            return {
                textHeight: para._lines.length * lineHeight,
            };
        }

        if (this.hasRichFormatting(para.content)) {
            const lines = this.textLayouter.layoutLines(
                para.content,
                Math.max(textWidth, 0),
                style,
                context,
                style.firstLineIndent || 0,
            );
            return {
                textHeight: lines.length * lineHeight,
            };
        }

        const plainText = this.getPlainText(para.content, context).trim();
        const textOptions = {
            width: Math.max(textWidth, 0),
            align: style.alignment || "left",
            lineGap: lineHeight - style.fontSize,
            indent: style.firstLineIndent || 0,
        };

        const measureDoc = this._getMeasurementDoc();
        measureDoc.save();
        this._applyMeasurementFont(measureDoc, style.fontName || "Helvetica");
        measureDoc.fontSize(style.fontSize);
        const textHeight = measureDoc.heightOfString(
            plainText || " ",
            textOptions,
        );
        measureDoc.restore();

        return {
            textHeight,
        };
    }

    _clampParagraphHeight(para, naturalHeight) {
        if (
            para.scaleDown &&
            para.maxHeight &&
            naturalHeight > para.maxHeight
        ) {
            return para.maxHeight;
        }
        return naturalHeight;
    }

    _computeParagraphScaleFactor(finalHeight, naturalHeight) {
        if (naturalHeight <= 0 || finalHeight >= naturalHeight) {
            return 1;
        }
        return Math.max(0.01, Math.min(1, finalHeight / naturalHeight));
    }

    _drawParagraphContent(
        x,
        y,
        availableWidth,
        measurement,
        para,
        context,
        bulletOffsetX,
    ) {
        const { style, borders, textWidth, borderBoxHeight } = measurement;
        const hasBorderOrBackground = this._hasVisibleBorderOrBackground(
            style,
            borders,
        );

        if (style.backColor) {
            this.drawBackground(
                x,
                y,
                availableWidth,
                borderBoxHeight,
                style,
                context,
            );
        }

        if (hasBorderOrBackground) {
            this.drawBorder(
                x,
                y,
                availableWidth,
                measurement.drawHeight,
                style,
                context,
            );
        }

        if (para.bulletText) {
            this.drawBullet(para, x + bulletOffsetX, y, style, context);
        }

        const lineHeight = style.leading || style.fontSize * 1.2;
        const textOptions = {
            width: textWidth,
            align: style.alignment || "left",
            lineGap: lineHeight - style.fontSize,
            indent: style.firstLineIndent || 0,
        };

        const textX = x + borders.padding + borders.left;
        const textY = y + borders.padding + borders.top;

        if (para._lines) {
            this._drawLines(
                para._lines,
                textX,
                textY,
                textOptions,
                style,
                context,
            );
            return;
        }

        const hasFormatting = this.hasRichFormatting(para.content);
        if (hasFormatting) {
            this.drawRichText(
                para.content,
                textX,
                textY,
                textOptions,
                style,
                context,
            );
        } else {
            const plainText = this.getPlainText(para.content, context).trim();
            this.drawSimpleText(
                plainText,
                textX,
                textY,
                textOptions,
                style,
                context,
            );
        }
    }

    /**
     * Split paragraph into two parts
     * @returns {Promise<[Object, Object]>} [fittingPart, remainingPart]
     */
    async split(para, width, availableHeight, context) {
        const style = this.resolveStyle(para, context);
        const spaceBefore = style.spaceBefore || 0;
        const borders = this._getBorderDimensions(style);

        const netAvailableHeight =
            availableHeight - spaceBefore - borders.top - borders.padding;
        const lineHeight = style.leading || style.fontSize * 1.2;

        if (netAvailableHeight < lineHeight) return null;

        const effectiveWidth = this._getParagraphEffectiveWidth(width, para);
        const usableWidth = Math.max(
            effectiveWidth - (style.leftIndent || 0) - (style.rightIndent || 0),
            0,
        );
        const textWidth = Math.max(
            usableWidth - borders.padding * 2 - borders.left - borders.right,
            0,
        );
        const lines = this.textLayouter.layoutLines(
            para.content,
            textWidth,
            style,
            context,
        );

        if (lines.length <= 1) return null;

        let fitLinesCount = Math.floor(netAvailableHeight / lineHeight);
        if (fitLinesCount <= 0) return null;
        if (fitLinesCount >= lines.length) return null;

        const fitLines = lines.slice(0, fitLinesCount);
        const remainingLines = lines.slice(fitLinesCount);

        const fittingPara = {
            ...para,
            _lines: fitLines,
            spaceAfter: 0,
            borderBottomWidth: 0,
        };

        const remainingPara = {
            ...para,
            _lines: remainingLines,
            spaceBefore: 0,
            bulletText: null,
            borderTopWidth: 0,
        };

        return [fittingPara, remainingPara];
    }

    resolveStyle(para, context) {
        const styleName = para.style || "Normal";
        let baseStyle =
            context.styles?.[styleName] || context.styles?.Normal || {};

        if (baseStyle.parent && context.styles?.[baseStyle.parent]) {
            baseStyle = deepMerge(
                this.resolveStyle({ style: baseStyle.parent }, context),
                baseStyle,
            );
        }

        const defaults = {
            fontName: "Helvetica",
            fontSize: 10,
            leading: 12,
            alignment: "left",
            textColor: "black",
            leftIndent: 0,
            rightIndent: 0,
            firstLineIndent: 0,
            spaceBefore: 0,
            spaceAfter: 0,
            borderWidth: 0,
            borderPadding: 0,
        };

        const style = { ...defaults, ...baseStyle };

        if (para.fontName) style.fontName = para.fontName;
        if (para.fontSize) style.fontSize = para.fontSize;
        if (para.leading) style.leading = para.leading;
        if (para.alignment) style.alignment = para.alignment;
        if (para.textColor) style.textColor = para.textColor;
        if (para.backColor) style.backColor = para.backColor;
        if (para.leftIndent !== null && para.leftIndent !== undefined)
            style.leftIndent = para.leftIndent;
        if (para.rightIndent !== null && para.rightIndent !== undefined)
            style.rightIndent = para.rightIndent;
        if (para.firstLineIndent !== null && para.firstLineIndent !== undefined)
            style.firstLineIndent = para.firstLineIndent;
        if (para.spaceBefore !== null && para.spaceBefore !== undefined)
            style.spaceBefore = para.spaceBefore;
        if (para.spaceAfter !== null && para.spaceAfter !== undefined)
            style.spaceAfter = para.spaceAfter;
        if (para.keepWithNext !== null && para.keepWithNext !== undefined)
            style.keepWithNext = para.keepWithNext;
        if (para.borderWidth !== undefined)
            style.borderWidth = para.borderWidth;
        if (para.borderLeftWidth !== undefined)
            style.borderLeftWidth = para.borderLeftWidth;
        if (para.borderRightWidth !== undefined)
            style.borderRightWidth = para.borderRightWidth;
        if (para.borderTopWidth !== undefined)
            style.borderTopWidth = para.borderTopWidth;
        if (para.borderBottomWidth !== undefined)
            style.borderBottomWidth = para.borderBottomWidth;
        if (para.borderColor) style.borderColor = para.borderColor;
        if (para.borderPadding !== undefined)
            style.borderPadding = para.borderPadding;
        if (para.borderRadius !== undefined)
            style.borderRadius = para.borderRadius;

        return style;
    }

    getPlainText(content, context) {
        if (!content) return "";

        const segments = this.textLayouter.flattenContent(content, {}, context);
        let text = "";
        for (const segment of segments) {
            if (segment.type === "lineBreak") {
                text += "\n";
            } else if (segment.text) {
                text += segment.text;
            }
        }
        return text;
    }

    hasRichFormatting(content) {
        if (!content) return false;

        for (const item of content) {
            if (item.type !== "text" && item.type !== "lineBreak") {
                if (
                    [
                        "bold",
                        "italic",
                        "underline",
                        "strike",
                        "font",
                        "span",
                        "color",
                        "bullet",
                        "greek",
                        "nobr",
                        "onDraw",
                        "img",
                        "index",
                        "link",
                        "superscript",
                        "subscript",
                        "pageNumber",
                        "pageCount",
                        "setName",
                        "getName",
                        "evalString",
                        "unichar",
                        "seq",
                        "seqDefault",
                        "seqReset",
                        "seqFormat",
                        "seqChain",
                    ].includes(item.type)
                ) {
                    return true;
                }
                if (item.content && this.hasRichFormatting(item.content)) {
                    return true;
                }
            }
        }
        return false;
    }

    drawBackground(x, y, width, height, style, context) {
        const color = parseColor(style.backColor, context.colors);

        this.doc.save();
        this.applyFillColor(color);

        if (style.borderRadius) {
            this.doc
                .roundedRect(x, y, width, height, style.borderRadius)
                .fill();
        } else {
            this.doc.rect(x, y, width, height).fill();
        }

        this.doc.restore();
    }

    drawBorder(x, y, width, height, style, context) {
        const color = parseColor(style.borderColor || "black", context.colors);
        const borderWidth = style.borderWidth || 0;
        const left =
            style.borderLeftWidth !== undefined
                ? style.borderLeftWidth
                : borderWidth;
        const right =
            style.borderRightWidth !== undefined
                ? style.borderRightWidth
                : borderWidth;
        const top =
            style.borderTopWidth !== undefined
                ? style.borderTopWidth
                : borderWidth;
        const bottom =
            style.borderBottomWidth !== undefined
                ? style.borderBottomWidth
                : borderWidth;

        this.doc.save();
        this.applyStrokeColor(color);

        if (
            style.borderRadius &&
            left === right &&
            left === top &&
            left === bottom &&
            left > 0
        ) {
            this.doc.lineWidth(left);
            this.doc
                .roundedRect(x, y, width, height, style.borderRadius)
                .stroke();
        } else {
            if (top > 0)
                this.doc
                    .lineWidth(top)
                    .moveTo(x, y)
                    .lineTo(x + width, y)
                    .stroke();
            if (bottom > 0)
                this.doc
                    .lineWidth(bottom)
                    .moveTo(x, y + height)
                    .lineTo(x + width, y + height)
                    .stroke();
            if (left > 0)
                this.doc
                    .lineWidth(left)
                    .moveTo(x, y)
                    .lineTo(x, y + height)
                    .stroke();
            if (right > 0)
                this.doc
                    .lineWidth(right)
                    .moveTo(x + width, y)
                    .lineTo(x + width, y + height)
                    .stroke();
        }

        this.doc.restore();
    }

    drawBullet(para, x, y, style, context) {
        const bulletFont = style.bulletFontName || style.fontName;
        const bulletSize = style.bulletFontSize || style.fontSize;
        const bulletColor = parseColor(
            para.bulletColor || style.bulletColor || style.textColor,
            context.colors,
        );
        const bulletIndent = style.bulletIndent || 0;

        this.doc.save();
        this.doc
            .font(this.fontRegistry?.resolveFont(bulletFont) || bulletFont)
            .fontSize(bulletSize);
        this.doc.fillColor(bulletColor);
        this.doc.text(para.bulletText, x + bulletIndent, y, {
            lineBreak: false,
        });
        this.doc.restore();
    }

    drawSimpleText(text, x, y, options, style, context) {
        const color = parseColor(style.textColor || "black", context.colors);

        this.doc.save();
        this.doc
            .font(
                this.fontRegistry?.resolveFont(style.fontName) ||
                    style.fontName,
            )
            .fontSize(style.fontSize);
        this.applyFillColor(color);
        const processedText = normalizeWhitespace(
            replacePlaceholders(text, context),
        );
        this.doc.text(processedText, x, y, options);
        this.doc.restore();
    }

    drawRichText(content, x, y, options, baseStyle, context) {
        const lines = this.textLayouter.layoutLines(
            content,
            options.width,
            baseStyle,
            context,
            options.indent,
        );
        this._drawLines(lines, x, y, options, baseStyle, context);
    }

    _drawLines(lines, x, y, options, baseStyle, context) {
        const lineHeight = baseStyle.leading || baseStyle.fontSize * 1.2;
        const maxWidth = options.width;
        const alignment = (options.align || "left").toLowerCase();

        this.doc.save();
        let currentY = y;

        for (const line of lines) {
            const lineIndent = line.isFirstLine ? options.indent || 0 : 0;
            let lineX = x + lineIndent;

            if (alignment === "center") {
                lineX += (maxWidth - lineIndent - line.width) / 2;
            } else if (alignment === "right") {
                lineX += maxWidth - lineIndent - line.width;
            }

            let segX = lineX;
            for (const segment of line.segments) {
                const fontName =
                    this.fontRegistry?.resolveFont(
                        segment.fontName,
                        segment.bold,
                        segment.italic,
                    ) || segment.fontName;
                this.doc.font(fontName).fontSize(segment.fontSize);
                const color = parseColor(segment.color, context.colors);

                const baselineY = currentY + line.maxAscent;
                const textY = baselineY - segment.ascent + (segment.rise || 0);

                if (segment.backColor) {
                    const backgroundColor = parseColor(
                        segment.backColor,
                        context.colors,
                    );
                    this.doc.save();
                    this.applyFillColor(backgroundColor);
                    this.doc
                        .rect(segX, textY, segment.width, segment.fontSize)
                        .fill();
                    this.doc.restore();
                }

                this.applyFillColor(color);
                this.doc.text(segment.text, segX, textY, { lineBreak: false });

                if (segment.underline) {
                    const underlineY =
                        baselineY + (segment.underlineOffset ?? 2);
                    this.doc.save();
                    this.applyStrokeColor(
                        parseColor(
                            segment.underlineColor || segment.color,
                            context.colors,
                        ),
                    );
                    this.doc.lineWidth(segment.underlineWidth || 0.5);
                    this.doc
                        .moveTo(segX, underlineY)
                        .lineTo(segX + segment.width, underlineY)
                        .stroke();
                    this.doc.restore();
                }

                if (segment.strike) {
                    const strikeY = baselineY - segment.fontSize * 0.3;
                    this.doc.save();
                    this.applyStrokeColor(color);
                    this.doc.lineWidth(0.5);
                    this.doc
                        .moveTo(segX, strikeY)
                        .lineTo(segX + segment.width, strikeY)
                        .stroke();
                    this.doc.restore();
                }

                if (segment.link) {
                    this.doc.link(
                        segX,
                        textY,
                        segment.width,
                        segment.fontSize,
                        segment.link,
                    );
                }

                segX += segment.width;
            }
            currentY += lineHeight;
        }

        this.doc.restore();
    }

    _warnUnsupportedInline(key, message) {
        this._warn(key, message);
    }

    _warn(key, message) {
        if (this._warnedUnsupportedInline.has(key)) return;
        this._warnedUnsupportedInline.add(key);
        if (this.diagnostics?.warn) {
            this.diagnostics.warn(message);
            return;
        }
        console.warn(message);
    }

    /**
     * Clean up resources
     */
    async cleanup() {
        if (this._measurementDoc) {
            try {
                this._measurementDoc.end();
            } catch {
                // Ignore errors during cleanup
            }
            this._measurementDoc = null;
        }
    }
}
