import PDFDocument from "pdfkit";
import { parseColor } from "../../utils/colors.js";
import { ColorHelper } from "../../utils/ColorHelper.js";
import { fontManager } from "../../utils/fonts.js";
import { deepMerge, replacePlaceholders, normalizeWhitespace } from "../../utils/helpers.js";
import { expressionEvaluator } from "../../utils/expressions.js";

const NAMED_UNICHARS = {
  nbsp: "\u00A0",
  ndash: "\u2013",
  mdash: "\u2014",
  emdash: "\u2014",
  alpha: "\u03B1",
  beta: "\u03B2",
  gamma: "\u03B3",
  delta: "\u03B4",
};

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
    this.colorHelper = new ColorHelper(pdfDoc);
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
      this.doc.font(fontManager.resolveFont(style.fontName || "Helvetica")).fontSize(fontSize);
    } catch (_) {
      return { trailingGap: optionsLineGap, descender: 0 };
    }

    const font = this.doc._font;
    const descender = font ? Math.abs((font.descender / 1000) * fontSize) : 0;
    const fontInternalLineGap = font
      ? font.lineHeight(fontSize, true) - font.lineHeight(fontSize, false)
      : 0;

    return {
      trailingGap: fontInternalLineGap + optionsLineGap,
      descender: descender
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
      top: style.borderTopWidth !== undefined ? style.borderTopWidth : borderWidth,
      bottom: style.borderBottomWidth !== undefined ? style.borderBottomWidth : borderWidth,
      left: style.borderLeftWidth !== undefined ? style.borderLeftWidth : borderWidth,
      right: style.borderRightWidth !== undefined ? style.borderRightWidth : borderWidth,
    };
  }

  /**
   * Check if element has any visible border or background
   * @private
   * @returns {boolean}
   */
  _hasVisibleBorderOrBackground(style, borders) {
    return style.backColor ||
      borders.borderWidth > 0 ||
      borders.top > 0 ||
      borders.bottom > 0 ||
      borders.left > 0 ||
      borders.right > 0;
  }

  /**
   * Render a paragraph
   * @returns {number} Height consumed
   */
  render(para, x, y, width, context, pageRenderer = null) {
    const effectiveWidth = this._getParagraphEffectiveWidth(width, para);
    const measurement = this._getParagraphMeasurement(para, effectiveWidth, context);
    const naturalHeight = measurement.totalHeight;
    const finalHeight = this._clampParagraphHeight(para, naturalHeight);

    if (pageRenderer && pageRenderer.dryRun) {
      return finalHeight;
    }

    const scaleFactor = this._computeParagraphScaleFactor(finalHeight, naturalHeight);
    const leftIndent = measurement.style.leftIndent || 0;
    const rightIndent = measurement.style.rightIndent || 0;
    const baseX = x + leftIndent;
    const baseY = y + (measurement.style.spaceBefore || 0);
    const contentWidth = Math.max(effectiveWidth - leftIndent - rightIndent, 0);
    const bulletOffsetX = -leftIndent;

    if (scaleFactor < 1 && naturalHeight > 0) {
      this.doc.save();
      this.doc.translate(baseX, baseY);
      this.doc.scale(scaleFactor);
      this._drawParagraphContent(0, 0, contentWidth, measurement, para, context, bulletOffsetX);
      this.doc.restore();
    } else {
      this._drawParagraphContent(baseX, baseY, contentWidth, measurement, para, context, bulletOffsetX);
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

    const measurement = this._getParagraphMeasurement(para, effectiveWidth, context);
    const height = this._clampParagraphHeight(para, measurement.totalHeight);

    paraCache.set(cacheKey, height);
    return height;
  }

  _getMeasurementDoc() {
    if (!this._measurementDoc) {
      this._measurementDoc = new PDFDocument({ autoFirstPage: true });
      fontManager.registerDocumentFonts(this._measurementDoc);
    }
    return this._measurementDoc;
  }

  _applyMeasurementFont(doc, fontName, fallback = "Helvetica") {
    const resolved = fontManager.resolveFont(fontName);
    try {
      doc.font(resolved);
    } catch (error) {
      if (!this._measurementFontWarnings.has(resolved)) {
        this._measurementFontWarnings.add(resolved);
        console.warn(
          `[ParagraphRenderer] Warning: measurement font "${resolved}" unavailable; falling back to ${fallback}.`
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
    const innerWidth = Math.max(width - (style.leftIndent || 0) - (style.rightIndent || 0), 0);
    const textWidth = Math.max(innerWidth - (borders.padding * 2) - borders.left - borders.right, 0);
    const { textHeight } = this._measureParagraphText(para, textWidth, style, context);
    const hasAnyVisibleBorder = this._hasVisibleBorderOrBackground(style, borders);
    const extraVertical = hasAnyVisibleBorder ? (borders.padding * 2) + borders.top + borders.bottom : 0;
    const drawHeight = textHeight + extraVertical;
    const totalHeight = (style.spaceBefore || 0) + drawHeight + (style.spaceAfter || 0);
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
      const lines = this._layoutLines(
        para.content,
        Math.max(textWidth, 0),
        style,
        context,
        style.firstLineIndent || 0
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
    const textHeight = measureDoc.heightOfString(plainText || " ", textOptions);
    measureDoc.restore();

    return {
      textHeight,
    };
  }

  _clampParagraphHeight(para, naturalHeight) {
    if (para.scaleDown && para.maxHeight && naturalHeight > para.maxHeight) {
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

  _drawParagraphContent(x, y, availableWidth, measurement, para, context, bulletOffsetX) {
    const { style, borders, textWidth, borderBoxHeight } = measurement;
    const hasBorderOrBackground = this._hasVisibleBorderOrBackground(style, borders);

    if (style.backColor) {
      this.drawBackground(x, y, availableWidth, borderBoxHeight, style, context);
    }

    if (hasBorderOrBackground) {
      this.drawBorder(x, y, availableWidth, measurement.drawHeight, style, context);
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
      this._drawLines(para._lines, textX, textY, textOptions, style, context);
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
        context
      );
    } else {
      const plainText = this.getPlainText(para.content, context).trim();
      this.drawSimpleText(
        plainText,
        textX,
        textY,
        textOptions,
        style,
        context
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

    const netAvailableHeight = availableHeight - spaceBefore - borders.top - borders.padding;
    const lineHeight = style.leading || style.fontSize * 1.2;

    if (netAvailableHeight < lineHeight) return null;

    const effectiveWidth = this._getParagraphEffectiveWidth(width, para);
    const usableWidth = Math.max(effectiveWidth - (style.leftIndent || 0) - (style.rightIndent || 0), 0);
    const textWidth = Math.max(
      usableWidth - (borders.padding * 2) - borders.left - borders.right,
      0
    );
    const lines = this._layoutLines(para.content, textWidth, style, context);

    if (lines.length <= 1) return null;

    let fitLinesCount = Math.floor(netAvailableHeight / lineHeight);
    if (fitLinesCount <= 0) return null;
    if (fitLinesCount >= lines.length) return null;

    // Create two paragraphs from split content
    // This is complex because we need to reconstruct the rich text segments
    // A simpler way is to just use the pre-laid out lines and render them
    // but our system expects "flowables" to be elements.

    // For now, let's implement a "partial paragraph" type or just split the content array if possible.
    // Actually, the most robust way is to pass the lines directly.

    const fitLines = lines.slice(0, fitLinesCount);
    const remainingLines = lines.slice(fitLinesCount);

    const fittingPara = {
      ...para,
      _lines: fitLines,
      spaceAfter: 0,
      // Disable bottom border for fitting part
      borderBottomWidth: 0,
    };

    const remainingPara = {
      ...para,
      _lines: remainingLines,
      spaceBefore: 0,
      bulletText: null, // Don't repeat bullet
      // Disable top border for remaining part
      borderTopWidth: 0,
    };

    return [fittingPara, remainingPara];
  }

  resolveStyle(para, context) {
    // Get base style from stylesheet
    const styleName = para.style || "Normal";
    let baseStyle = context.styles?.[styleName] || context.styles?.Normal || {};

    // Resolve parent chain
    if (baseStyle.parent && context.styles?.[baseStyle.parent]) {
      baseStyle = deepMerge(
        this.resolveStyle({ style: baseStyle.parent }, context),
        baseStyle
      );
    }

    // Default values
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

    // Merge: defaults -> base style -> inline overrides
    const style = { ...defaults, ...baseStyle };

    // Apply inline overrides
    if (para.fontName) style.fontName = para.fontName;
    if (para.fontSize) style.fontSize = para.fontSize;
    if (para.leading) style.leading = para.leading;
    if (para.alignment) style.alignment = para.alignment;
    if (para.textColor) style.textColor = para.textColor;
    if (para.backColor) style.backColor = para.backColor;
    if (para.leftIndent !== null && para.leftIndent !== undefined) style.leftIndent = para.leftIndent;
    if (para.rightIndent !== null && para.rightIndent !== undefined) style.rightIndent = para.rightIndent;
    if (para.firstLineIndent !== null && para.firstLineIndent !== undefined) style.firstLineIndent = para.firstLineIndent;
    if (para.spaceBefore !== null && para.spaceBefore !== undefined) style.spaceBefore = para.spaceBefore;
    if (para.spaceAfter !== null && para.spaceAfter !== undefined) style.spaceAfter = para.spaceAfter;
    if (para.keepWithNext !== null && para.keepWithNext !== undefined) style.keepWithNext = para.keepWithNext;
    if (para.borderWidth !== undefined) style.borderWidth = para.borderWidth;
    if (para.borderLeftWidth !== undefined) style.borderLeftWidth = para.borderLeftWidth;
    if (para.borderRightWidth !== undefined) style.borderRightWidth = para.borderRightWidth;
    if (para.borderTopWidth !== undefined) style.borderTopWidth = para.borderTopWidth;
    if (para.borderBottomWidth !== undefined) style.borderBottomWidth = para.borderBottomWidth;
    if (para.borderColor) style.borderColor = para.borderColor;
    if (para.borderPadding !== undefined) style.borderPadding = para.borderPadding;
    if (para.borderRadius !== undefined) style.borderRadius = para.borderRadius;

    return style;
  }

  getPlainText(content, context) {
    if (!content) return "";

    let text = "";
    for (const item of content) {
      switch (item.type) {
        case "text": {
          const textValue = item.text !== undefined ? item.text : (item.value !== undefined ? item.value : "");
          text += normalizeWhitespace(replacePlaceholders(textValue, context));
          break;
        }
        case "lineBreak":
          text += "\n";
          break;
        case "pageNumber":
          text += String(context.pageNumber || 1);
          break;
        case "pageCount":
          text += String(context.pageCount || 1);
          break;
        case "getName":
          text += this._resolveAliasValue(context, item.id, item.indexName, item.default);
          break;
        case "seq": {
          const seqId = item.id || "default";
          const current = (context.sequences?.get(seqId) || 0) + 1;
          context.sequences?.set(seqId, current);
          this._applySequenceChain(seqId, context);
          text += this._formatSequenceValue(seqId, current, item.template, context);
          break;
        }
        case "seqDefault":
          if (!context.sequences?.has(item.id || "default")) {
            context.sequences?.set(item.id || "default", 0);
          }
          break;
        case "seqReset":
          context.sequences?.set(item.id || "default", 0);
          break;
        case "seqFormat":
          this._setSequenceFormat(item.id || "default", item.value || "1", context);
          break;
        case "seqChain":
          this._setSequenceChain(item.order || [], context);
          break;
        default:
          if (item.content) {
            text += this.getPlainText(item.content, context);
          }
      }
    }
    return text;
  }

  hasRichFormatting(content) {
    if (!content) return false;

    for (const item of content) {
      if (item.type !== "text" && item.type !== "lineBreak") {
        if (
          item.type === "bold" ||
          item.type === "italic" ||
          item.type === "underline" ||
          item.type === "strike" ||
          item.type === "font" ||
          item.type === "span" ||
          item.type === "color" ||
          item.type === "bullet" ||
          item.type === "greek" ||
          item.type === "nobr" ||
          item.type === "onDraw" ||
          item.type === "img" ||
          item.type === "index" ||
          item.type === "link" ||
          item.type === "superscript" ||
          item.type === "subscript" ||
          item.type === "pageNumber" ||
          item.type === "pageCount" ||
          item.type === "setName" ||
          item.type === "getName" ||
          item.type === "evalString" ||
          item.type === "unichar" ||
          item.type === "seq" ||
          item.type === "seqDefault" ||
          item.type === "seqReset" ||
          item.type === "seqFormat" ||
          item.type === "seqChain"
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
        .roundedRect(
          x,
          y,
          width,
          height,
          style.borderRadius
        )
        .fill();
    } else {
      this.doc
        .rect(x, y, width, height)
        .fill();
    }

    this.doc.restore();
  }

  drawBorder(x, y, width, height, style, context) {
    const color = parseColor(style.borderColor || "black", context.colors);
    const borderWidth = style.borderWidth || 0;
    const left = style.borderLeftWidth !== undefined ? style.borderLeftWidth : borderWidth;
    const right = style.borderRightWidth !== undefined ? style.borderRightWidth : borderWidth;
    const top = style.borderTopWidth !== undefined ? style.borderTopWidth : borderWidth;
    const bottom = style.borderBottomWidth !== undefined ? style.borderBottomWidth : borderWidth;

    this.doc.save();
    this.applyStrokeColor(color);

    if (style.borderRadius && (left === right && left === top && left === bottom && left > 0)) {
      this.doc.lineWidth(left);
      this.doc
        .roundedRect(
          x,
          y,
          width,
          height,
          style.borderRadius
        )
        .stroke();
    } else {
      // Draw individual sides
      if (top > 0) {
        this.doc.lineWidth(top).moveTo(x, y).lineTo(x + width, y).stroke();
      }
      if (bottom > 0) {
        this.doc.lineWidth(bottom).moveTo(x, y + height).lineTo(x + width, y + height).stroke();
      }
      if (left > 0) {
        this.doc.lineWidth(left).moveTo(x, y).lineTo(x, y + height).stroke();
      }
      if (right > 0) {
        this.doc.lineWidth(right).moveTo(x + width, y).lineTo(x + width, y + height).stroke();
      }
    }

    this.doc.restore();
  }

  drawBullet(para, x, y, style, context) {
    const bulletFont = style.bulletFontName || style.fontName;
    const bulletSize = style.bulletFontSize || style.fontSize;
    const bulletColor = parseColor(
      para.bulletColor || style.bulletColor || style.textColor,
      context.colors
    );
    const bulletIndent = style.bulletIndent || 0;

    this.doc.save();
    this.doc.font(fontManager.resolveFont(bulletFont)).fontSize(bulletSize);
    this.doc.fillColor(bulletColor);
    this.doc.text(para.bulletText, x + bulletIndent, y, {
      lineBreak: false,
    });
    this.doc.restore();
  }

  drawSimpleText(text, x, y, options, style, context) {
    const color = parseColor(style.textColor || "black", context.colors);

    this.doc.save();
    this.doc.font(fontManager.resolveFont(style.fontName)).fontSize(style.fontSize);
    this.applyFillColor(color);
    const processedText = normalizeWhitespace(replacePlaceholders(text, context));
    this.doc.text(processedText, x, y, options);
    this.doc.restore();
  }

  drawRichText(content, x, y, options, baseStyle, context) {
    const lines = this._layoutLines(content, options.width, baseStyle, context, options.indent);
    this._drawLines(lines, x, y, options, baseStyle, context);
  }

  /**
   * Layout rich text into lines (shared between render and calculateHeight)
   * @private
   */
  _layoutLines(content, maxWidth, baseStyle, context, firstLineIndent = 0) {
    const segments = this.flattenContent(
      content,
      {
        fontName: baseStyle.fontName,
        fontSize: baseStyle.fontSize,
        color: baseStyle.textColor || "black",
        backColor: null,
        bold: false,
        italic: false,
        underline: false,
        underlineColor: null,
        underlineOffset: null,
        underlineWidth: null,
        strike: false,
        link: null,
        rise: 0,
      },
      context
    );

    const lines = [];
    let currentLine = {
      width: 0,
      maxAscent: 0,
      segments: [],
      isFirstLine: true,
    };

    for (const segment of segments) {
      if (segment.type === "lineBreak") {
        this._finalizeLine(currentLine);
        lines.push(currentLine);
        currentLine = {
          width: 0,
          maxAscent: 0,
          segments: [],
          isFirstLine: false,
        };
        continue;
      }

      if (!segment.text) continue;

      const fontName = fontManager.resolveFont(
        segment.fontName,
        segment.bold,
        segment.italic
      );
      this.doc.font(fontName).fontSize(segment.fontSize);
      const font = this.doc._font;
      const ascent = font
        ? ((font.ascender || font.ascent || 800) / 1000) * segment.fontSize
        : segment.fontSize * 0.8;

      const words = segment.noBreak ? [segment.text] : segment.text.split(/(\s+)/);

      for (const word of words) {
        if (!word) continue;

        const wordWidth = this.doc.widthOfString(word);
        const lineIndent = currentLine.isFirstLine ? firstLineIndent : 0;
        const effectiveMaxWidth = maxWidth - lineIndent;

        // Skip leading whitespace on new lines
        if (currentLine.width === 0 && /^\s+$/.test(word)) {
          continue;
        }

        // Check for line wrap
        if (currentLine.width + wordWidth > effectiveMaxWidth && currentLine.width > 0) {
          this._finalizeLine(currentLine);
          lines.push(currentLine);
          currentLine = {
            width: 0,
            maxAscent: 0,
            segments: [],
            isFirstLine: false,
          };
        }

        currentLine.maxAscent = Math.max(currentLine.maxAscent, ascent);

        // Add word to current line
        let lastSegment = currentLine.segments[currentLine.segments.length - 1];
        if (lastSegment && this._isSameStyle(lastSegment, segment)) {
          lastSegment.text += word;
          lastSegment.width += wordWidth;
        } else {
          currentLine.segments.push({
            ...segment,
            text: word,
            width: wordWidth,
            ascent: ascent,
          });
        }
        currentLine.width += wordWidth;
      }
    }

    this._finalizeLine(currentLine);
    lines.push(currentLine);

    return lines;
  }

  _finalizeLine(line) {
    const lastSeg = line.segments[line.segments.length - 1];
    if (lastSeg && /^\s+$/.test(lastSeg.text)) {
      line.width -= lastSeg.width;
      line.segments.pop();
    }
  }

  _isSameStyle(s1, s2) {
    return (
      s1.fontName === s2.fontName &&
      s1.fontSize === s2.fontSize &&
      s1.color === s2.color &&
      s1.backColor === s2.backColor &&
      s1.bold === s2.bold &&
      s1.italic === s2.italic &&
      s1.underline === s2.underline &&
      s1.underlineColor === s2.underlineColor &&
      s1.underlineOffset === s2.underlineOffset &&
      s1.underlineWidth === s2.underlineWidth &&
      s1.strike === s2.strike &&
      s1.link === s2.link &&
      s1.rise === s2.rise &&
      s1.noBreak === s2.noBreak
    );
  }

  /**
   * Draw pre-laid out lines
   * @private
   */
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
        const fontName = fontManager.resolveFont(
          segment.fontName,
          segment.bold,
          segment.italic
        );
        this.doc.font(fontName).fontSize(segment.fontSize);
        const color = parseColor(segment.color, context.colors);

        const baselineY = currentY + line.maxAscent;
        const textY = baselineY - segment.ascent + (segment.rise || 0);
        if (segment.backColor) {
          const backgroundColor = parseColor(segment.backColor, context.colors);
          this.doc.save();
          this.applyFillColor(backgroundColor);
          this.doc.rect(segX, textY, segment.width, segment.fontSize).fill();
          this.doc.restore();
        }
        this.applyFillColor(color);
        this.doc.text(segment.text, segX, textY, { lineBreak: false });

        if (segment.underline) {
          const underlineY = baselineY + (segment.underlineOffset ?? 2);
          this.doc.save();
          this.applyStrokeColor(
            parseColor(segment.underlineColor || segment.color, context.colors)
          );
          this.doc.lineWidth(segment.underlineWidth || 0.5);
          this.doc.moveTo(segX, underlineY).lineTo(segX + segment.width, underlineY).stroke();
          this.doc.restore();
        }

        if (segment.strike) {
          const strikeY = baselineY - segment.fontSize * 0.3;
          this.doc.save();
          this.applyStrokeColor(color);
          this.doc.lineWidth(0.5);
          this.doc.moveTo(segX, strikeY).lineTo(segX + segment.width, strikeY).stroke();
          this.doc.restore();
        }

        if (segment.link) {
          this.doc.link(segX, textY, segment.width, segment.fontSize, segment.link);
        }

        segX += segment.width;
      }
      currentY += lineHeight;
    }

    this.doc.restore();
  }

  flattenContent(content, inheritedStyle, context) {
    if (!content) return [];
    const segments = [];

    for (const item of content) {
      switch (item.type) {
        case "text": {
          const textValue = item.text !== undefined ? item.text : (item.value !== undefined ? item.value : "");
          segments.push({
            type: "text",
            text: normalizeWhitespace(replacePlaceholders(textValue, context)),
            ...inheritedStyle,
          });
          break;
        }

        case "bold":
          segments.push(
            ...this.flattenContent(item.content || [], { ...inheritedStyle, bold: true }, context)
          );
          break;

        case "italic":
          segments.push(
            ...this.flattenContent(item.content || [], { ...inheritedStyle, italic: true }, context)
          );
          break;

        case "underline":
          segments.push(
            ...this.flattenContent(
              item.content || [],
              {
                ...inheritedStyle,
                underline: true,
                underlineColor: item.color || inheritedStyle.underlineColor,
                underlineOffset:
                  item.offset !== undefined && item.offset !== null
                    ? item.offset
                    : inheritedStyle.underlineOffset,
                underlineWidth:
                  item.width !== undefined && item.width !== null
                    ? item.width
                    : inheritedStyle.underlineWidth,
              },
              context
            )
          );
          break;

        case "strike":
          segments.push(
            ...this.flattenContent(item.content || [], { ...inheritedStyle, strike: true }, context)
          );
          break;

        case "font":
          segments.push(
            ...this.flattenContent(
              item.content || [],
              {
                ...inheritedStyle,
                fontName: item.fontName || item.face || item.name || inheritedStyle.fontName,
                fontSize: item.fontSize || item.size || inheritedStyle.fontSize,
                color: item.color || inheritedStyle.color,
                backColor: item.backColor || inheritedStyle.backColor,
              },
              context
            )
          );
          break;

        case "color":
          segments.push(
            ...this.flattenContent(
              item.content || [],
              {
                ...inheritedStyle,
                color: item.value || inheritedStyle.color,
              },
              context
            )
          );
          break;

        case "greek":
          segments.push(
            ...this.flattenContent(
              item.content || [],
              {
                ...inheritedStyle,
                fontName: "Symbol",
              },
              context
            )
          );
          break;

        case "nobr":
          segments.push(
            ...this.flattenContent(
              item.content || [],
              {
                ...inheritedStyle,
                noBreak: true,
              },
              context
            )
          );
          break;

        case "onDraw": {
          const warningKey = `onDraw:${item.name || ""}:${item.label || ""}`;
          if (!this._warnedUnsupportedInline.has(warningKey)) {
            this._warnedUnsupportedInline.add(warningKey);
            console.warn(
              `[ParagraphRenderer] Warning: inline onDraw(name=${item.name || ""}, label=${item.label || ""}) is parsed but not implemented.`
            );
          }
          break;
        }

        case "bullet":
          this._warnUnsupportedInline(
            `bullet:${item.bulletFontName || ""}:${item.bulletFontSize || ""}:${item.bulletColor || ""}`,
            `[ParagraphRenderer] Warning: inline bullet is parsed but not implemented.`
          );
          break;

        case "img":
          this._warnUnsupportedInline(
            `img:${item.src || ""}:${item.width || ""}:${item.height || ""}`,
            `[ParagraphRenderer] Warning: inline img(src=${item.src || ""}) is parsed but not implemented.`
          );
          break;

        case "index":
          this._warnUnsupportedInline(
            `index:${item.name || ""}:${item.format || ""}:${item.offset || ""}`,
            `[ParagraphRenderer] Warning: inline index(name=${item.name || ""}) is parsed but not implemented.`
          );
          break;

        case "span":
          segments.push(
            ...this.flattenContent(
              item.content || [],
              {
                ...inheritedStyle,
                fontName: item.fontName || item.face || inheritedStyle.fontName,
                fontSize: item.fontSize || item.size || inheritedStyle.fontSize,
                color: item.color || inheritedStyle.color,
                backColor: item.backColor || inheritedStyle.background || inheritedStyle.backColor,
              },
              context
            )
          );
          break;

        case "superscript":
          segments.push(
            ...this.flattenContent(
              item.content || [],
              {
                ...inheritedStyle,
                fontSize:
                  item.size !== undefined && item.size !== null
                    ? item.size
                    : inheritedStyle.fontSize * 0.7,
                rise:
                  item.rise !== undefined && item.rise !== null
                    ? -item.rise
                    : -inheritedStyle.fontSize * 0.3,
              },
              context
            )
          );
          break;

        case "subscript":
          segments.push(
            ...this.flattenContent(
              item.content || [],
              {
                ...inheritedStyle,
                fontSize:
                  item.size !== undefined && item.size !== null
                    ? item.size
                    : inheritedStyle.fontSize * 0.7,
                rise:
                  item.rise !== undefined && item.rise !== null
                    ? item.rise
                    : inheritedStyle.fontSize * 0.2,
              },
              context
            )
          );
          break;

        case "link":
          segments.push(
            ...this.flattenContent(
              item.content || [],
              {
                ...inheritedStyle,
                color: item.color || inheritedStyle.color || "blue",
                fontName: item.fontName || inheritedStyle.fontName,
                fontSize: item.fontSize || inheritedStyle.fontSize,
                backColor: item.backColor || inheritedStyle.backColor,
                underline:
                  item.underline !== undefined && item.underline !== null
                    ? !["no", "0", "false", "none"].includes(String(item.underline).toLowerCase())
                    : true,
                link: item.url,
              },
              context
            )
          );
          break;

        case "lineBreak":
          segments.push({ type: "lineBreak" });
          break;

        case "pageNumber":
          segments.push({
            type: "text",
            text: String(context.pageNumber || 1),
            ...inheritedStyle,
          });
          break;

        case "pageCount":
          segments.push({
            type: "text",
            text: String(context.pageCount || 1),
            ...inheritedStyle,
          });
          break;

        case "getName":
          segments.push({
            type: "text",
            text: this._resolveAliasValue(context, item.id, item.indexName, item.default),
            ...inheritedStyle,
          });
          break;

        case "evalString": {
          const expression = this.flattenContent(
            item.content || [],
            inheritedStyle,
            context
          )
            .filter((segment) => segment.type === "text")
            .map((segment) => segment.text)
            .join("");
          const evaluated = expressionEvaluator.evaluate(expression, {
            ...context.aliases,
            pageNumber: context.pageNumber || 1,
            pageCount: context.pageCount || 1,
          });
          segments.push({
            type: "text",
            text:
              evaluated === undefined ||
              evaluated === null ||
              (typeof evaluated === "number" && Number.isNaN(evaluated)) ||
              evaluated === ""
                ? (item.default ?? "")
                : String(evaluated),
            ...inheritedStyle,
          });
          break;
        }

        case "unichar": {
          const char = this._resolveUnichar(item);
          if (char) {
            segments.push({
              type: "text",
              text: char,
              ...inheritedStyle,
            });
          }
          break;
        }

        case "seq": {
          const seqId = item.id || "default";
          const current = (context.sequences?.get(seqId) || 0) + 1;
          context.sequences?.set(seqId, current);
          this._applySequenceChain(seqId, context);
          segments.push({
            type: "text",
            text: this._formatSequenceValue(seqId, current, item.template, context),
            ...inheritedStyle,
          });
          break;
        }

        case "seqDefault": {
          const seqId = item.id || "default";
          if (!context.sequences?.has(seqId)) {
            context.sequences?.set(seqId, 0);
          }
          break;
        }

        case "seqReset":
          context.sequences?.set(item.id || "default", 0);
          break;

        case "seqFormat":
          this._setSequenceFormat(item.id || "default", item.value || "1", context);
          break;

        case "seqChain":
          this._setSequenceChain(item.order || [], context);
          break;

        case "setName":
          if (context.aliases) {
            const resolvedValue =
              item.value !== undefined && item.value !== null
                ? item.value
                : this.flattenContent(item.content || [], inheritedStyle, context)
                  .filter((segment) => segment.type === "text")
                  .map((segment) => segment.text)
                  .join("");
            context.aliases[item.id] = resolvedValue;
          }
          break;

        default:
          if (item.content) {
            segments.push(...this.flattenContent(item.content, inheritedStyle, context));
          }
      }
    }

    // Trim leading and trailing whitespace from segments
    if (segments.length > 0) {
      // Trim start of first text segment
      for (let i = 0; i < segments.length; i++) {
        if (segments[i].type === "text") {
          segments[i].text = segments[i].text.trimStart();
          if (segments[i].text) break;
        } else if (segments[i].type !== "lineBreak") {
          break;
        }
      }
      // Trim end of last text segment
      for (let i = segments.length - 1; i >= 0; i--) {
        if (segments[i].type === "text") {
          segments[i].text = segments[i].text.trimEnd();
          if (segments[i].text) break;
        } else if (segments[i].type !== "lineBreak") {
          break;
        }
      }
    }

    return segments.filter((s) => s.type !== "text" || s.text.length > 0);
  }

  _resolveUnichar(item) {
    if (item.code) {
      const normalizedCode = String(item.code).trim();
      let codePoint = null;

      if (/^&#x[0-9a-f]+;?$/i.test(normalizedCode)) {
        codePoint = parseInt(normalizedCode.replace(/^&#x/i, "").replace(/;$/, ""), 16);
      } else if (/^&#\d+;?$/.test(normalizedCode)) {
        codePoint = parseInt(normalizedCode.replace(/^&#/, "").replace(/;$/, ""), 10);
      } else if (/^0x[0-9a-f]+$/i.test(normalizedCode)) {
        codePoint = parseInt(normalizedCode, 16);
      } else if (/^[0-9a-f]+$/i.test(normalizedCode) && /[a-f]/i.test(normalizedCode)) {
        codePoint = parseInt(normalizedCode, 16);
      } else if (/^\d+$/.test(normalizedCode)) {
        codePoint = parseInt(normalizedCode, 10);
      }

      if (Number.isInteger(codePoint) && codePoint >= 0) {
        try {
          return String.fromCodePoint(codePoint);
        } catch (_) {
          return "";
        }
      }
    }

    return item.name ? (NAMED_UNICHARS[item.name] || "") : "";
  }

  _warnUnsupportedInline(key, message) {
    if (this._warnedUnsupportedInline.has(key)) {
      return;
    }
    this._warnedUnsupportedInline.add(key);
    console.warn(message);
  }

  _resolveAliasValue(context, id, indexName = null, defaultValue = "") {
    const baseValue = context.aliases?.[id];

    if (!indexName) {
      return baseValue ?? defaultValue ?? "";
    }

    const indexValue = context.aliases?.[indexName];
    const indexKey =
      indexValue !== undefined && indexValue !== null ? String(indexValue) : "";

    if (
      baseValue &&
      typeof baseValue === "object" &&
      !Array.isArray(baseValue)
    ) {
      return baseValue[indexKey] ?? defaultValue ?? "";
    }

    return defaultValue ?? "";
  }

  _sequenceFormats(context) {
    if (!context.sequenceFormats) {
      context.sequenceFormats = new Map();
    }
    return context.sequenceFormats;
  }

  _sequenceChains(context) {
    if (!context.sequenceChains) {
      context.sequenceChains = new Map();
    }
    return context.sequenceChains;
  }

  _setSequenceFormat(seqId, format, context) {
    this._sequenceFormats(context).set(seqId, format || "1");
  }

  _setSequenceChain(order, context) {
    if (!Array.isArray(order) || order.length === 0) return;
    const chains = this._sequenceChains(context);
    for (let i = 0; i < order.length - 1; i++) {
      const current = order[i];
      const next = order[i + 1];
      if (!chains.has(current)) {
        chains.set(current, []);
      }
      chains.get(current).push(next);
    }
  }

  _applySequenceChain(seqId, context, visited = new Set()) {
    if (visited.has(seqId)) return;
    visited.add(seqId);

    const dependents = this._sequenceChains(context).get(seqId) || [];
    for (const dependentId of dependents) {
      context.sequences?.set(dependentId, 0);
      this._applySequenceChain(dependentId, context, visited);
    }
  }

  _formatSequenceValue(seqId, value, template, context) {
    const format = this._sequenceFormats(context).get(seqId) || "1";
    const formatted = this._formatSequenceNumber(value, format);
    return template?.replace("%(seq)s", formatted) || formatted;
  }

  _formatSequenceNumber(value, format) {
    switch (format) {
      case "i":
        return this._toRoman(value).toLowerCase();
      case "I":
        return this._toRoman(value);
      case "a":
        return this._toAlpha(value).toLowerCase();
      case "A":
        return this._toAlpha(value);
      case "1":
      default:
        return String(value);
    }
  }

  _toRoman(value) {
    const number = Number(value);
    if (!Number.isInteger(number) || number <= 0) {
      return String(value);
    }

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

    let remainder = number;
    let result = "";
    for (const [amount, symbol] of numerals) {
      while (remainder >= amount) {
        result += symbol;
        remainder -= amount;
      }
    }
    return result;
  }

  _toAlpha(value) {
    const number = Number(value);
    if (!Number.isInteger(number) || number <= 0) {
      return String(value);
    }

    let current = number;
    let result = "";
    while (current > 0) {
      current -= 1;
      result = String.fromCharCode(65 + (current % 26)) + result;
      current = Math.floor(current / 26);
    }
    return result;
  }
}
