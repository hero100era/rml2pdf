import PDFDocument from "pdfkit";
import { parseColor } from "../../utils/colors.js";
import { ColorHelper } from "../../utils/ColorHelper.js";
import { getDiagnostics } from "../../runtime/Diagnostics.js";

/**
 * Render preformatted text flowables
 */
export class PreRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this.colorHelper = new ColorHelper(pdfDoc);
        this._measurementDoc = null;
        this._measurementFontWarnings = new Set();
        this.renderContext = options.renderContext;
        this.fontRegistry = this.renderContext?.fontRegistry;
        this.diagnostics = getDiagnostics(options);
    }

    applyFillColor(color) {
        this.colorHelper.applyFillColor(color);
    }

    applyStrokeColor(color) {
        this.colorHelper.applyStrokeColor(color);
    }

    render(pre, x, y, width, context, pageRenderer = null) {
        const effectiveWidth = this._getPreEffectiveWidth(width, pre);
        const measurement = this._getPreMeasurement(
            pre,
            effectiveWidth,
            context,
        );
        const naturalHeight = measurement.totalHeight;
        const finalHeight = this._clampPreHeight(pre, naturalHeight);

        if (pageRenderer && pageRenderer.dryRun) {
            return finalHeight;
        }

        const scaleFactor = this._computePreScaleFactor(
            finalHeight,
            naturalHeight,
        );
        const style = measurement.style;
        const leftIndent = style.leftIndent || 0;
        const rightIndent = style.rightIndent || 0;
        const baseX = x + leftIndent;
        const baseY = y + (style.spaceBefore || 0);
        const contentWidth = Math.max(
            effectiveWidth - leftIndent - rightIndent,
            0,
        );

        if (scaleFactor < 1 && naturalHeight > 0) {
            this.doc.save();
            this.doc.translate(baseX, baseY);
            this.doc.scale(scaleFactor);
            this._drawPreContent(0, 0, contentWidth, measurement, context);
            this.doc.restore();
        } else {
            this._drawPreContent(
                baseX,
                baseY,
                contentWidth,
                measurement,
                context,
            );
        }

        return finalHeight;
    }

    calculateHeight(pre, width, context) {
        const effectiveWidth = this._getPreEffectiveWidth(width, pre);
        const measurement = this._getPreMeasurement(
            pre,
            effectiveWidth,
            context,
        );
        return this._clampPreHeight(pre, measurement.totalHeight);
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
                if (this.diagnostics?.warn) {
                    this.diagnostics.warn(
                        `[PreRenderer] Warning: measurement font "${resolved}" unavailable; falling back to ${fallback}.`,
                    );
                } else {
                    console.warn(
                        `[PreRenderer] Warning: measurement font "${resolved}" unavailable; falling back to ${fallback}.`,
                    );
                }
            }
            doc.font(fallback);
        }
    }

    _getPreEffectiveWidth(width, pre) {
        if (pre.maxWidth && pre.maxWidth < width) {
            return pre.maxWidth;
        }
        return width;
    }

    _getPreMeasurement(pre, width, context) {
        const style = this.resolveStyle(pre, context);
        const borderWidth = style.borderWidth || 0;
        const borderTopWidth =
            style.borderTopWidth !== undefined
                ? style.borderTopWidth
                : borderWidth;
        const borderBottomWidth =
            style.borderBottomWidth !== undefined
                ? style.borderBottomWidth
                : borderWidth;
        const borderLeftWidth =
            style.borderLeftWidth !== undefined
                ? style.borderLeftWidth
                : borderWidth;
        const borderRightWidth =
            style.borderRightWidth !== undefined
                ? style.borderRightWidth
                : borderWidth;
        const padding = style.borderPadding || 0;

        const linesData = this._measurePreLines(
            pre,
            Math.max(
                Math.max(
                    width - (style.leftIndent || 0) - (style.rightIndent || 0),
                    0,
                ) -
                    padding * 2 -
                    borderLeftWidth -
                    borderRightWidth,
                0,
            ),
            style,
        );

        const hasAnyVisibleBorder =
            style.backColor ||
            borderWidth > 0 ||
            borderTopWidth > 0 ||
            borderBottomWidth > 0 ||
            borderLeftWidth > 0 ||
            borderRightWidth > 0;
        const extraVertical = hasAnyVisibleBorder
            ? padding * 2 + borderTopWidth + borderBottomWidth
            : 0;
        const drawHeight = linesData.totalTextHeight + extraVertical;
        const totalHeight =
            (style.spaceBefore || 0) + drawHeight + (style.spaceAfter || 0);

        const measurement = {
            style,
            borders: {
                padding,
                top: borderTopWidth,
                bottom: borderBottomWidth,
                left: borderLeftWidth,
                right: borderRightWidth,
            },
            lines: linesData.lines,
            lineHeights: linesData.lineHeights,
            textWidth: Math.max(linesData.textWidth, 0),
            totalTextHeight: linesData.totalTextHeight,
            drawHeight,
            totalHeight,
        };

        return measurement;
    }

    _measurePreLines(pre, textWidth, style) {
        const fontName = pre.fontName || style.fontName || "Courier";
        const fontSize = pre.fontSize || style.fontSize || 9;
        const leading = style.leading || fontSize * 1.2;

        let text = (pre.text || "").replace(/\r/g, "");
        if (pre.dedent) {
            text = this.dedentText(text);
        }

        const lines = text.split("\n");
        const lineHeights = [];
        let totalTextHeight = 0;

        const measureDoc = this._getMeasurementDoc();
        measureDoc.save();
        this._applyMeasurementFont(measureDoc, fontName);
        measureDoc.fontSize(fontSize);

        for (const line of lines) {
            const h = measureDoc.heightOfString(line, {
                width: Math.max(textWidth, 0),
                lineBreak: false,
            });
            const actualH = Math.max(leading, h);
            lineHeights.push(actualH);
            totalTextHeight += actualH;
        }

        measureDoc.restore();

        return {
            lines,
            lineHeights,
            totalTextHeight,
            textWidth,
        };
    }

    _clampPreHeight(pre, naturalHeight) {
        if (pre.scaleDown && pre.maxHeight && naturalHeight > pre.maxHeight) {
            return pre.maxHeight;
        }
        return naturalHeight;
    }

    _computePreScaleFactor(finalHeight, naturalHeight) {
        if (naturalHeight <= 0 || finalHeight >= naturalHeight) {
            return 1;
        }
        return Math.max(0.01, Math.min(1, finalHeight / naturalHeight));
    }

    _drawPreContent(x, y, availableWidth, measurement, context) {
        const { style, borders, lines, lineHeights, textWidth, drawHeight } =
            measurement;
        const padding = borders.padding;
        const rectHeight = drawHeight;
        const boxWidth = availableWidth;

        if (style.backColor) {
            this.doc.save();
            const backColor = parseColor(style.backColor, context?.colors);
            this.applyFillColor(backColor);
            if (style.borderRadius) {
                this.doc
                    .roundedRect(x, y, boxWidth, rectHeight, style.borderRadius)
                    .fill();
            } else {
                this.doc.rect(x, y, boxWidth, rectHeight).fill();
            }
            this.doc.restore();
        }

        const hasAnyBorder =
            style.borderWidth ||
            borders.top > 0 ||
            borders.bottom > 0 ||
            borders.left > 0 ||
            borders.right > 0;
        if (hasAnyBorder) {
            this.doc.save();
            const borderColor = parseColor(
                style.borderColor || "black",
                context?.colors,
            );
            this.applyStrokeColor(borderColor);
            this.doc.lineWidth(
                style.borderWidth ||
                    borders.top ||
                    borders.bottom ||
                    borders.left ||
                    borders.right,
            );
            this.doc.rect(x, y, boxWidth, rectHeight).stroke();
            this.doc.restore();
        }

        const textColor = parseColor(
            style.textColor || "black",
            context?.colors,
        );
        this.applyFillColor(textColor);

        const textX = x + borders.left + padding;
        let textY = y + borders.top + padding;

        this.doc.save();
        this.doc
            .font(
                this.fontRegistry?.resolveFont(style.fontName || "Courier") ||
                    style.fontName ||
                    "Courier",
            )
            .fontSize(style.fontSize || 9);
        const entryCount = Math.min(lines.length, lineHeights.length);
        for (let i = 0; i < entryCount; i++) {
            this.doc.text(lines[i], textX, textY, {
                width: textWidth,
                lineBreak: true,
            });
            textY += lineHeights[i];
        }
        this.doc.restore();
    }

    resolveStyle(pre, context) {
        const baseStyle =
            context.styles?.[pre.style] || context.styles?.Code || {};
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
