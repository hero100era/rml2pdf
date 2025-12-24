import { parseColor } from "../../utils/colors.js";
import { fontManager } from "../../utils/fonts.js";
import { parseWidth } from "../../utils/units.js";
import { GraphicsRenderer } from "../GraphicsRenderer.js";

/**
 * Render miscellaneous flowables (spacer, hr, pre, illustration, etc.)
 */
export class MiscRenderer {
  constructor(pdfDoc, options = {}) {
    this.doc = pdfDoc;
    this.options = options;
    this.graphicsRenderer = new GraphicsRenderer(pdfDoc, options);
  }

  /**
   * Render a spacer
   */
  renderSpacer(spacer) {
    return spacer.length || 12;
  }

  /**
   * Render a horizontal rule
   */
  renderHR(hr, x, y, width, context) {
    let currentY = y + (hr.spaceBefore || 6);

    // Calculate line width
    let lineWidth;
    if (typeof hr.width === "string" && hr.width.endsWith("%")) {
      lineWidth = (parseFloat(hr.width) / 100) * width;
    } else {
      lineWidth = parseWidth(hr.width, width) || width;
    }

    // Calculate X position
    let lineX = x;
    const align = (hr.align || "center").toLowerCase();
    if (align === "center") {
      lineX = x + (width - lineWidth) / 2;
    } else if (align === "right") {
      lineX = x + width - lineWidth;
    }

    // Draw line
    this.doc.save();
    this.doc.strokeColor(parseColor(hr.color || "black", context.colors));
    this.doc.lineWidth(hr.thickness || 1);

    if (hr.dash) {
      const parts = String(hr.dash)
        .split(/[\s,]+/)
        .map(parseFloat)
        .filter((n) => !isNaN(n));
      if (parts.length > 0) {
        this.doc.dash(parts[0], { space: parts[1] || parts[0] });
      }
    }

    const lineY = currentY + (hr.thickness || 1) / 2;
    this.doc
      .moveTo(lineX, lineY)
      .lineTo(lineX + lineWidth, lineY)
      .stroke();
    this.doc.restore();

    return (hr.spaceBefore || 6) + (hr.thickness || 1) + (hr.spaceAfter || 6);
  }

  /**
   * Calculate height consumed by preformatted text
   */
  calculatePreHeight(pre, width, context) {
    // Ensure a page exists in the PDF document before calling pdfkit methods.
    // Tests construct PDFDocument with autoFirstPage:false which means pdfkit's
    // internal `page` may be null until addPage() is called. Height measurements
    // (like heightOfString) and font operations expect a current page.
    if (!this.doc.page && typeof this.doc.addPage === "function") {
      this.doc.addPage();
    }

    const style = context.styles?.[pre.style] || context.styles?.Code || {};
    const fontName = pre.fontName || style.fontName || "Courier";
    const fontSize = pre.fontSize || style.fontSize || 9;
    const leading = style.leading || fontSize * 1.2;
    const spaceBefore = style.spaceBefore || 0;
    const spaceAfter = style.spaceAfter || 0;
    const padding = style.borderPadding || 0;

    // Determine border widths (support individual side widths)
    const borderWidth = style.borderWidth || 0;
    const borderTopWidth =
      style.borderTopWidth !== undefined ? style.borderTopWidth : borderWidth;
    const borderBottomWidth =
      style.borderBottomWidth !== undefined
        ? style.borderBottomWidth
        : borderWidth;
    const borderLeftWidth =
      style.borderLeftWidth !== undefined ? style.borderLeftWidth : borderWidth;
    const borderRightWidth =
      style.borderRightWidth !== undefined
        ? style.borderRightWidth
        : borderWidth;

    let text = (pre.text || "").replace(/\r/g, "");
    if (pre.dedent) {
      text = this.dedentText(text);
    }

    const lines = text.split("\n");
    let totalTextHeight = 0;

    this.doc.save();
    this.doc.font(fontManager.resolveFont(fontName)).fontSize(fontSize);

    // Subtract indents, padding and border widths from available text width
    const textWidth =
      width -
      (style.leftIndent || 0) -
      (style.rightIndent || 0) -
      padding * 2 -
      borderLeftWidth -
      borderRightWidth;

    for (const line of lines) {
      const h = this.doc.heightOfString(line, {
        width: textWidth,
        lineBreak: true,
      });
      totalTextHeight += Math.max(leading, h);
    }

    this.doc.restore();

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
    return spaceBefore + totalTextHeight + extraVertical + spaceAfter;
  }

  /**
   * Calculate height for a horizontal rule
   */
  calculateHRHeight(hr) {
    return (hr.spaceBefore || 6) + (hr.thickness || 1) + (hr.spaceAfter || 6);
  }

  /**
   * Calculate height for an illustration
   */
  calculateIllustrationHeight(illustration) {
    return (
      (illustration.spaceBefore || 0) +
      (illustration.height || 100) +
      (illustration.spaceAfter || 0)
    );
  }

  /**
   * Render preformatted text
   */
  renderPre(pre, x, y, width, context) {
    // Ensure a page exists before performing any drawing/text operations.
    // If the PDFDocument was created with autoFirstPage:false, pdfkit's
    // internal page object will be null and methods such as font/text/rect
    // will fail with `this.page` being null.
    if (!this.doc.page && typeof this.doc.addPage === "function") {
      this.doc.addPage();
    }

    const style = context.styles?.[pre.style] || context.styles?.Code || {};

    const fontName = pre.fontName || style.fontName || "Courier";
    const fontSize = pre.fontSize || style.fontSize || 9;
    const leading = style.leading || fontSize * 1.2;
    const spaceBefore = style.spaceBefore || 0;
    const padding = style.borderPadding || 0;

    // Determine border widths (support individual sides)
    const borderWidth = style.borderWidth || 0;
    const borderTopWidth =
      style.borderTopWidth !== undefined ? style.borderTopWidth : borderWidth;
    const borderBottomWidth =
      style.borderBottomWidth !== undefined
        ? style.borderBottomWidth
        : borderWidth;
    const borderLeftWidth =
      style.borderLeftWidth !== undefined ? style.borderLeftWidth : borderWidth;
    const borderRightWidth =
      style.borderRightWidth !== undefined
        ? style.borderRightWidth
        : borderWidth;

    let text = (pre.text || "").replace(/\r/g, "");

    // Dedent if requested
    if (pre.dedent) {
      text = this.dedentText(text);
    }

    const lines = text.split("\n");

    this.doc.save();
    this.doc.font(fontManager.resolveFont(fontName)).fontSize(fontSize);

    // Available text width should exclude indents, padding and border side widths
    const textWidth =
      width -
      (style.leftIndent || 0) -
      (style.rightIndent || 0) -
      padding * 2 -
      borderLeftWidth -
      borderRightWidth;

    // Calculate total text height considering wrapping
    let totalTextHeight = 0;
    const lineHeights = [];
    for (const line of lines) {
      const h = this.doc.heightOfString(line, {
        width: textWidth,
        lineBreak: false,
      });
      const actualH = Math.max(leading, h);
      lineHeights.push(actualH);
      totalTextHeight += actualH;
    }

    // Compute box geometry for background/border (use indents and border widths)
    const boxX = x + (style.leftIndent || 0);
    const rectTop = y + spaceBefore;
    const boxWidth = width - (style.leftIndent || 0) - (style.rightIndent || 0);
    const rectHeight =
      totalTextHeight + padding * 2 + borderTopWidth + borderBottomWidth;

    // Draw background (respecting borderRadius if present)
    if (style.backColor) {
      this.doc.save();
      this.doc.fillColor(parseColor(style.backColor, context.colors));
      if (style.borderRadius) {
        this.doc
          .roundedRect(boxX, rectTop, boxWidth, rectHeight, style.borderRadius)
          .fill();
      } else {
        this.doc.rect(boxX, rectTop, boxWidth, rectHeight).fill();
      }
      this.doc.restore();
    }

    // Draw border (respect individual side widths if provided)
    if (
      style.borderWidth ||
      borderTopWidth > 0 ||
      borderBottomWidth > 0 ||
      borderLeftWidth > 0 ||
      borderRightWidth > 0
    ) {
      this.doc.save();
      this.doc.strokeColor(
        parseColor(style.borderColor || "black", context.colors),
      );
      // Use the most specific non-zero border width available as stroke width
      this.doc.lineWidth(
        style.borderWidth ||
        borderTopWidth ||
        borderBottomWidth ||
        borderLeftWidth ||
        borderRightWidth,
      );
      this.doc.rect(boxX, rectTop, boxWidth, rectHeight).stroke();
      this.doc.restore();
    }

    // Draw text inside the box (respect border top and left widths)
    this.doc.fillColor(parseColor(style.textColor || "black", context.colors));

    let textY = rectTop + borderTopWidth + padding;
    const textX = boxX + borderLeftWidth + padding;

    for (let i = 0; i < lines.length; i++) {
      this.doc.text(lines[i], textX, textY, {
        width: textWidth,
        lineBreak: true,
      });
      textY += lineHeights[i];
    }

    this.doc.restore();

    return this.calculatePreHeight(pre, width, context);
  }

  /**
   * Render illustration (graphics container)
   */
  async renderIllustration(illustration, x, y, width, context, pageRenderer = null) {
    const spaceBefore = illustration.spaceBefore || 0;
    const spaceAfter = illustration.spaceAfter || 0;
    const illustrationWidth = illustration.width || 100;
    const illustrationHeight = illustration.height || 100;

    // Calculate x position based on alignment
    let drawX = x;
    const align = (illustration.align || "left").toLowerCase();
    if (align === "center") {
      drawX = x + (width - illustrationWidth) / 2;
    } else if (align === "right") {
      drawX = x + width - illustrationWidth;
    }

    const drawY = y + spaceBefore;

    // Draw border if specified
    if (illustration.borderStrokeWidth) {
      this.doc.save();
      this.doc.strokeColor(
        parseColor(illustration.borderStrokeColor || "black", context.colors),
      );
      this.doc.lineWidth(illustration.borderStrokeWidth);
      this.doc
        .rect(drawX, drawY, illustrationWidth, illustrationHeight)
        .stroke();
      this.doc.restore();
    }

    // Create a coordinate system for the illustration
    // Illustration uses bottom-left origin within its bounds
    if (illustration.graphics && illustration.graphics.length > 0) {
      this.doc.save();
      // Translate to origin of illustration
      this.doc.translate(drawX, drawY);

      // Add clipping rectangle to constrain graphics within illustration bounds
      this.doc.rect(0, 0, illustrationWidth, illustrationHeight).clip();

      // Render graphics with adjusted page height (illustration height)
      await this.graphicsRenderer.render(
        illustration.graphics,
        illustrationHeight,
        context,
        pageRenderer,
      );

      this.doc.restore();
    }

    return spaceBefore + illustrationHeight + spaceAfter;
  }

  dedentText(text) {
    const lines = text.split("\n");

    // Find minimum indentation (ignoring empty lines)
    let minIndent = Infinity;
    for (const line of lines) {
      if (line.trim()) {
        const indent = line.match(/^(\s*)/)[1].length;
        minIndent = Math.min(minIndent, indent);
      }
    }

    if (minIndent === Infinity || minIndent === 0) {
      return text;
    }

    // Remove minimum indentation from all lines
    return lines.map((line) => line.slice(minIndent)).join("\n");
  }
}
