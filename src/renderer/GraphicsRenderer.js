import { parseColor } from "../utils/colors.js";
import { ColorHelper } from "../utils/ColorHelper.js";
import { fontManager } from "../utils/fonts.js";
import { replacePlaceholders, createLogger } from "../utils/helpers.js";
import { createYTransformer, transformRect, POINTS_TO_MM } from "../utils/coordinates.js";
import { DEFAULT_BARCODE_HEIGHT } from "../utils/constants.js";
import { toPoints } from "../utils/units.js";
import bwipjs from "bwip-js";
import fs from "fs";
import path from "path";

/**
 * Render page graphics (headers, footers, decorations)
 */

export class GraphicsRenderer {
  constructor(doc, options = {}) {
    this.doc = doc;
    this.options = options;
    this.pageRenderer = null;
    this.log = createLogger("GraphicsRenderer", this.options.debug);
    this.colorHelper = new ColorHelper(doc);
    this.state = {
      fillColor: "black",
      strokeColor: "black",
      font: "Helvetica",
      fontSize: 12,
      lineWidth: 1,
    };
  }

  applyFillColor(color) {
    this.colorHelper.applyFillColor(color);
  }

  applyStrokeColor(color) {
    this.colorHelper.applyStrokeColor(color);
  }

  /**
   * Get font ascent for proper baseline positioning
   * @param {string} fontName - Font name
   * @param {number} fontSize - Font size in points
   * @returns {number} Ascent in points
   * @private
   */
  _getFontAscent(fontName, fontSize) {
    try {
      const resolvedFont = fontManager.resolveFont(fontName);
      this.doc.font(resolvedFont).fontSize(fontSize);
      const font = this.doc._font;
      if (font && font.ascender !== undefined) {
        return (font.ascender / 1000) * fontSize;
      }
    } catch (_) {
      // Fall through to default
    }
    // Default: most fonts have ascent around 80% of fontSize
    return fontSize * 0.8;
  }

  /**
   * Calculate text baseline Y position using proper font metrics
   * @param {number} pdfY - PDF Y coordinate (from top)
   * @param {string} fontName - Font name
   * @param {number} fontSize - Font size in points
   * @returns {number} Baseline Y position for PDFKit text() call
   * @private
   */
  _getTextBaselineY(pdfY, fontName, fontSize) {
    const ascent = this._getFontAscent(fontName, fontSize);
    return pdfY - ascent;
  }

  async render(graphics, pageHeight, context = {}, pageRenderer = null) {
    // Store pageRenderer for place element support
    const previousPageRenderer = this.pageRenderer;
    this.pageRenderer = pageRenderer;

    for (const g of graphics) {
      await this.renderGraphic(g, pageHeight, context);
    }

    // Restore previous pageRenderer
    this.pageRenderer = previousPageRenderer;
  }

  async renderGraphic(g, pageHeight, context) {
    const doc = this.doc;

    // Transform Y coordinate (RML uses bottom-left origin)
    const ty = createYTransformer(pageHeight);

    switch (g.type) {
      case "saveState":
        doc.save();
        break;

      case "restoreState":
        doc.restore();
        break;

      case "fill":
        this.state.fillColor = this.resolveColor(g.color, context.colors);
        this.applyFillColor(this.state.fillColor);
        break;

      case "stroke":
        this.state.strokeColor = this.resolveColor(g.color, context.colors);
        this.applyStrokeColor(this.state.strokeColor);
        break;

      case "setFont":
        this.state.font = g.name;
        this.state.fontSize = g.size;
        doc.font(fontManager.resolveFont(g.name)).fontSize(g.size);
        break;

      case "drawString":
      case "drawAlignedString":
        doc.save();
        doc.font(fontManager.resolveFont(this.state.font)).fontSize(this.state.fontSize);
        this.applyFillColor(this.state.fillColor);
        const text = replacePlaceholders(g.text, context);
        let xPos = g.x;
        const align = (g.align || "left").toLowerCase();
        if (align === "center") {
          xPos -= doc.widthOfString(text) / 2;
        } else if (align === "right") {
          xPos -= doc.widthOfString(text);
        }
        // Use proper font ascent for baseline positioning
        const textY = this._getTextBaselineY(ty(g.y), this.state.font, this.state.fontSize);
        doc.text(text, xPos, textY, { lineBreak: false });
        doc.restore();
        break;

      case "drawCenteredString":
        doc.save();
        doc.font(fontManager.resolveFont(this.state.font)).fontSize(this.state.fontSize);
        this.applyFillColor(this.state.fillColor);
        const cText = replacePlaceholders(g.text, context);
        const cWidth = doc.widthOfString(cText);
        const cTextY = this._getTextBaselineY(ty(g.y), this.state.font, this.state.fontSize);
        doc.text(cText, g.x - cWidth / 2, cTextY, { lineBreak: false });
        doc.restore();
        break;

      case "drawRightString":
        doc.save();
        doc.font(fontManager.resolveFont(this.state.font)).fontSize(this.state.fontSize);
        this.applyFillColor(this.state.fillColor);
        const rText = replacePlaceholders(g.text, context);
        const rWidth = doc.widthOfString(rText);
        const rTextY = this._getTextBaselineY(ty(g.y), this.state.font, this.state.fontSize);
        doc.text(rText, g.x - rWidth, rTextY, { lineBreak: false });
        doc.restore();
        break;

      case "rect":
        doc.save();
        const rectY = ty(g.y + g.height);
        if (g.round) {
          doc.roundedRect(g.x, rectY, g.width, g.height, g.round);
        } else {
          doc.rect(g.x, rectY, g.width, g.height);
        }
        if (g.fill && g.stroke) {
          doc.fillAndStroke(this.state.fillColor, this.state.strokeColor);
        } else if (g.fill) {
          doc.fill(this.state.fillColor);
        } else if (g.stroke) {
          doc.stroke(this.state.strokeColor);
        }
        doc.restore();
        break;

      case "circle":
        doc.save();
        doc.circle(g.x, ty(g.y), g.radius);
        if (g.fill && g.stroke) {
          doc.fillAndStroke(this.state.fillColor, this.state.strokeColor);
        } else if (g.fill) {
          doc.fill(this.state.fillColor);
        } else {
          doc.stroke(this.state.strokeColor);
        }
        doc.restore();
        break;

      case "ellipse":
        doc.save();
        const eX = g.x + g.width / 2;
        const eY = ty(g.y + g.height / 2);
        doc.ellipse(eX, eY, g.width / 2, g.height / 2);
        if (g.fill && g.stroke) {
          doc.fillAndStroke(this.state.fillColor, this.state.strokeColor);
        } else if (g.fill) {
          doc.fill(this.state.fillColor);
        } else {
          doc.stroke(this.state.strokeColor);
        }
        doc.restore();
        break;

      case "line":
        doc.save();
        this.applyStrokeColor(this.state.strokeColor);
        doc.lineWidth(this.state.lineWidth);
        doc.moveTo(g.x1, ty(g.y1)).lineTo(g.x2, ty(g.y2)).stroke();
        doc.restore();
        break;

      case "lines":
        // Render multiple line segments
        if (g.segments && g.segments.length > 0) {
          doc.save();
          this.applyStrokeColor(this.state.strokeColor);
          doc.lineWidth(this.state.lineWidth);
          for (const seg of g.segments) {
            doc.moveTo(seg.x1, ty(seg.y1)).lineTo(seg.x2, ty(seg.y2));
          }
          doc.stroke();
          doc.restore();
        }
        break;

      case "curves":
        // Render bezier curves
        if (g.curves && g.curves.length > 0) {
          doc.save();
          this.applyStrokeColor(this.state.strokeColor);
          doc.lineWidth(this.state.lineWidth);
          for (const curve of g.curves) {
            doc.moveTo(curve.x1, ty(curve.y1));
            doc.bezierCurveTo(
              curve.x2,
              ty(curve.y2),
              curve.x3,
              ty(curve.y3),
              curve.x4,
              ty(curve.y4)
            );
          }
          doc.stroke();
          doc.restore();
        }
        break;

      case "grid":
        // Render a grid from xs and ys coordinates
        if (g.xs && g.ys && g.xs.length >= 2 && g.ys.length >= 2) {
          doc.save();
          this.applyStrokeColor(this.state.strokeColor);
          doc.lineWidth(this.state.lineWidth);

          const minX = Math.min(...g.xs);
          const maxX = Math.max(...g.xs);
          const minY = Math.min(...g.ys);
          const maxY = Math.max(...g.ys);

          // Draw vertical lines
          for (const x of g.xs) {
            doc.moveTo(x, ty(minY)).lineTo(x, ty(maxY));
          }
          // Draw horizontal lines
          for (const y of g.ys) {
            doc.moveTo(minX, ty(y)).lineTo(maxX, ty(y));
          }
          doc.stroke();
          doc.restore();
        }
        break;

      case "lineMode":
        if (g.width !== null && g.width !== undefined) {
          this.state.lineWidth = g.width;
          doc.lineWidth(this.state.lineWidth);
        }
        if (g.cap) doc.lineCap(g.cap);
        if (g.join) doc.lineJoin(g.join);
        if (g.miterLimit) doc.miterLimit(g.miterLimit);
        if (g.dash) {
          const parts = String(g.dash)
            .split(/[\s,]+/)
            .map(parseFloat)
            .filter((n) => !isNaN(n));
          if (parts.length > 0) {
            doc.dash(parts[0], { space: parts[1] || parts[0] });
          }
        } else if (g.dash === "" || g.dash === "0") {
          doc.undash();
        }
        break;

      case "dash":
        if (g.array && g.array.length > 0) {
          doc.dash(g.array, { phase: g.phase || 0 });
        }
        break;

      case "image":
        this.renderImage(g, pageHeight, context);
        break;

      case "path":
        this.renderPath(g, pageHeight);
        break;

      case "translate":
        doc.translate(g.dx, -g.dy);
        break;

      case "rotate":
        if (g.x !== null && g.y !== null) {
          doc.translate(g.x, ty(g.y));
          doc.rotate(-g.degrees);
          doc.translate(-g.x, -ty(g.y));
        } else {
          doc.rotate(-g.degrees);
        }
        break;

      case "scale":
        doc.scale(g.sx, g.sy);
        break;

      case "place":
        // Place flowables at absolute coordinates (no story flow)
        if (g.flowables && g.flowables.length > 0) {
          doc.save();

          // Calculate absolute position (RML y is from bottom)
          const absX = g.x;
          const absY = ty(g.y);
          const placeWidth = g.width || 100;

          let currentPlaceY = absY;
          for (const flowable of g.flowables) {
            const height =
              (await this._renderFlowableAtPosition(
                flowable,
                absX,
                currentPlaceY,
                placeWidth,
                context
              )) || 0;
            currentPlaceY += height;
          }

          doc.restore();
        }
        break;

      case "checkBox":
        await this.renderCheckBox(g, pageHeight, context);
        break;

      case "textBox":
        await this.renderTextBox(g, pageHeight, context);
        break;

      case "letterBoxes":
        await this.renderLetterBoxes(g, pageHeight, context);
        break;
    }
  }

  async renderCheckBox(g, pageHeight, context) {
    const doc = this.doc;
    const ty = createYTransformer(pageHeight);
    const style = this._getBoxStyle(g.boxStyle, context);

    const size = g.size || g.boxWidth || g.boxHeight || style.fontSize || 10;
    const x = g.x;
    const y = ty(g.y + size);

    doc.save();

    // Box
    const strokeWidth = g.lineWidth ? toPoints(g.lineWidth) : (style.strokeWidth || 1);
    doc.lineWidth(strokeWidth);
    
    const strokeColor = g.boxStrokeColor || style.strokeColor || this.state.strokeColor;
    this.applyStrokeColor(strokeColor);

    const fillColor = g.boxFillColor || style.backColor;
    if (fillColor) {
      this.applyFillColor(fillColor);
      doc.rect(x, y, size, size).fillAndStroke();
    } else {
      doc.rect(x, y, size, size).stroke();
    }

    // Check
    if (g.checked) {
      const checkColor = g.checkColor || style.textColor || "black";
      this.applyStrokeColor(checkColor);
      const padding = size * 0.2;
      doc
        .moveTo(x + padding, y + padding)
        .lineTo(x + size - padding, y + size - padding)
        .stroke();
      doc
        .moveTo(x + size - padding, y + padding)
        .lineTo(x + padding, y + size - padding)
        .stroke();
    }

    // Label
    if (g.label) {
      const labelFont = style.fontName || this.state.font;
      const labelSize = style.fontSize || this.state.fontSize;
      const labelColor = style.textColor || this.state.fillColor;
      doc.font(fontManager.resolveFont(labelFont)).fontSize(labelSize);
      this.applyFillColor(labelColor);
      const textY = this._getTextBaselineY(y + size / 2 + labelSize / 2, labelFont, labelSize);
      doc.text(g.label, x + size + 4, textY, { lineBreak: false });
    }

    doc.restore();
  }

  async renderTextBox(g, pageHeight, context) {
    const doc = this.doc;
    const ty = createYTransformer(pageHeight);
    const style = this._getBoxStyle(g.boxStyle, context);

    const width = g.width || g.boxWidth || 100;
    const height = g.height || g.boxHeight || style.leading || style.fontSize * 1.2 || 12;
    const x = g.x;
    const y = ty(g.y + height); // Top of the box in PDF coordinates

    doc.save();

    // Box
    const strokeWidth = g.lineWidth ? toPoints(g.lineWidth) : (style.strokeWidth || 1);
    doc.lineWidth(strokeWidth);
    
    const strokeColor = g.boxStrokeColor || style.strokeColor || this.state.strokeColor;
    this.applyStrokeColor(strokeColor);

    const fillColor = g.boxFillColor || style.backColor;
    if (fillColor) {
      this.applyFillColor(fillColor);
      doc.rect(x, y, width, height).fillAndStroke();
    } else {
      doc.rect(x, y, width, height).stroke();
    }

    // Label
    if (g.label) {
      const labelFont = style.fontName || this.state.font;
      const labelSize = (style.fontSize || this.state.fontSize) * 0.8; // Labels are usually smaller
      const labelColor = style.textColor || this.state.fillColor;
      doc.font(fontManager.resolveFont(labelFont)).fontSize(labelSize);
      this.applyFillColor(labelColor);
      // Label is 2pt above the box
      const labelY = this._getTextBaselineY(y - 2, labelFont, labelSize);
      doc.text(g.label, x, labelY, { lineBreak: false });
    }

    // Text
    if (g.text) {
      const text = g.text.trim();
      let fontName = style.fontName || this.state.font;
      let fontSize = style.fontSize || this.state.fontSize;
      const textColor = style.textColor || this.state.fillColor;

      doc.font(fontManager.resolveFont(fontName)).fontSize(fontSize);
      this.applyFillColor(textColor);

      const align = style.alignment || "left";
      const textOptions = {
        width: width - 4,
        align: align,
      };

      if (g.shrinkToFit && width > 0) {
        // Horizontal shrink
        while (doc.widthOfString(text.split("\n")[0]) > width - 4 && fontSize > 4) {
          fontSize -= 0.5;
          doc.fontSize(fontSize);
        }
        // Vertical shrink if still too tall after horizontal adjustment
        while (doc.heightOfString(text, textOptions) > height - 2 && fontSize > 4) {
          fontSize -= 0.5;
          doc.fontSize(fontSize);
        }
      }

      const textHeight = doc.heightOfString(text, textOptions);
      const textY = y + (height - textHeight) / 2;

      doc.text(text, x + 2, textY, textOptions);
    }

    doc.restore();
  }

  async renderLetterBoxes(g, pageHeight, context) {
    const doc = this.doc;
    const ty = createYTransformer(pageHeight);
    const style = this._getBoxStyle(g.boxStyle, context);

    const count = g.count || 1;
    const height = g.height || g.boxHeight || 15;
    const boxWidth = g.width ? (g.width / count) : (g.boxWidth ? toPoints(g.boxWidth) : 12);
    const width = g.width || (boxWidth * count);
    const x = g.x;
    const y = ty(g.y + height);

    doc.save();

    // Outer Box
    const strokeWidth = g.lineWidth ? toPoints(g.lineWidth) : (style.strokeWidth || 1);
    doc.lineWidth(strokeWidth);
    
    const strokeColor = g.boxStrokeColor || style.strokeColor || this.state.strokeColor;
    this.applyStrokeColor(strokeColor);

    const fillColor = g.boxFillColor || style.backColor;
    if (fillColor) {
      this.applyFillColor(fillColor);
      doc.rect(x, y, width, height).fillAndStroke();
    } else {
      doc.rect(x, y, width, height).stroke();
    }

    // Dividers
    const combHeight = g.combHeight !== null ? g.combHeight * height : height;
    for (let i = 1; i < count; i++) {
      const dx = x + i * boxWidth;
      doc.moveTo(dx, y + height).lineTo(dx, y + height - combHeight).stroke();
    }

    // Label
    if (g.label) {
      const labelFont = style.fontName || this.state.font;
      const labelSize = (style.fontSize || this.state.fontSize) * 0.8;
      const labelColor = style.textColor || this.state.fillColor;
      doc.font(fontManager.resolveFont(labelFont)).fontSize(labelSize);
      this.applyFillColor(labelColor);
      const labelY = this._getTextBaselineY(y - 2, labelFont, labelSize);
      doc.text(g.label, x, labelY, { lineBreak: false });
    }

    // Text
    if (g.text) {
      const text = g.text.trim();
      const fontName = style.fontName || "Courier"; // Default to monospace for letterboxes
      const fontSize = style.fontSize || height * 0.8;
      const textColor = style.textColor || "black";

      doc.font(fontManager.resolveFont(fontName)).fontSize(fontSize);
      this.applyFillColor(textColor);

      for (let i = 0; i < Math.min(text.length, count); i++) {
        const char = text[i];
        const charWidth = doc.widthOfString(char);
        const charX = x + i * boxWidth + (boxWidth - charWidth) / 2;
        const charY = this._getTextBaselineY(y + height / 2 + fontSize / 2, fontName, fontSize);
        doc.text(char, charX, charY, { lineBreak: false });
      }
    }

    doc.restore();
  }

  _getBoxStyle(boxStyleName, context) {
    const defaultStyle = {
      fontName: "Helvetica",
      fontSize: 10,
      textColor: "black",
      strokeColor: "black",
      strokeWidth: 1,
    };

    if (!boxStyleName || !context.boxStyles || !context.boxStyles[boxStyleName]) {
      return defaultStyle;
    }

    let style = context.boxStyles[boxStyleName];
    if (style.parent && context.boxStyles[style.parent]) {
      style = { ...context.boxStyles[style.parent], ...style };
    }

    return { ...defaultStyle, ...style };
  }

  renderImage(g, pageHeight, context) {
    try {
      let imagePath = g.file;
      if (!path.isAbsolute(imagePath) && !imagePath.startsWith("data:")) {
        imagePath = path.join(context.basePath || process.cwd(), imagePath);
      }

      if (!fs.existsSync(imagePath) && !imagePath.startsWith("data:")) {
        this.log(`Image not found: ${imagePath}`);
        return;
      }

      // Use centralized coordinate transformation
      const imgY = transformRect(g.x, g.y, g.width || 0, g.height || 0, pageHeight).y;
      const options = {};
      if (g.width) options.width = g.width;
      if (g.height) options.height = g.height;

      this.doc.image(imagePath, g.x, imgY, options);
    } catch (e) {
      this.log(`Error rendering image ${g.file}:`, e);
    }
  }

  renderPath(g, pageHeight) {
    if (!g.d) return;

    const doc = this.doc;
    const ty = createYTransformer(pageHeight);

    doc.save();

    // Parse SVG-like path data
    const commands = g.d.match(/[MLHVCSQTAZ][^MLHVCSQTAZ]*/gi) || [];
    let currentX = 0,
      currentY = 0;
    let startX = 0,
      startY = 0;

    for (const cmd of commands) {
      const type = cmd[0];
      const isRelative = type === type.toLowerCase();
      const params = cmd
        .slice(1)
        .trim()
        .split(/[\s,]+/)
        .map(parseFloat)
        .filter((n) => !isNaN(n));
      const upperType = type.toUpperCase();

      switch (upperType) {
        case "M":
          currentX = isRelative ? currentX + params[0] : params[0];
          currentY = isRelative ? currentY + params[1] : params[1];
          startX = currentX;
          startY = currentY;
          doc.moveTo(currentX, ty(currentY));
          break;
        case "L":
          currentX = isRelative ? currentX + params[0] : params[0];
          currentY = isRelative ? currentY + params[1] : params[1];
          doc.lineTo(currentX, ty(currentY));
          break;
        case "H":
          currentX = isRelative ? currentX + params[0] : params[0];
          doc.lineTo(currentX, ty(currentY));
          break;
        case "V":
          currentY = isRelative ? currentY + params[0] : params[0];
          doc.lineTo(currentX, ty(currentY));
          break;
        case "Z":
          doc.closePath();
          currentX = startX;
          currentY = startY;
          break;
        case "C":
          if (params.length >= 6) {
            const cp1x = isRelative ? currentX + params[0] : params[0];
            const cp1y = isRelative ? currentY + params[1] : params[1];
            const cp2x = isRelative ? currentX + params[2] : params[2];
            const cp2y = isRelative ? currentY + params[3] : params[3];
            currentX = isRelative ? currentX + params[4] : params[4];
            currentY = isRelative ? currentY + params[5] : params[5];
            doc.bezierCurveTo(cp1x, ty(cp1y), cp2x, ty(cp2y), currentX, ty(currentY));
          }
          break;
        case "Q":
          if (params.length >= 4) {
            const cpx = isRelative ? currentX + params[0] : params[0];
            const cpy = isRelative ? currentY + params[1] : params[1];
            currentX = isRelative ? currentX + params[2] : params[2];
            currentY = isRelative ? currentY + params[3] : params[3];
            doc.quadraticCurveTo(cpx, ty(cpy), currentX, ty(currentY));
          }
          break;
      }
    }

    if (g.fill && g.stroke) {
      doc.fillAndStroke(this.state.fillColor, this.state.strokeColor);
    } else if (g.fill) {
      doc.fill(this.state.fillColor);
    } else {
      doc.stroke(this.state.strokeColor);
    }

    doc.restore();
  }

  resolveColor(colorSpec, colorDict = {}) {
    return parseColor(colorSpec, colorDict);
  }

  /**
   * Render a flowable at absolute position (for place elements)
   * This bypasses the normal story flow logic
   */
  async _renderFlowableAtPosition(flowable, x, y, width, context) {
    const doc = this.doc;

    switch (flowable.type) {
      case "para":
        if (this.pageRenderer) {
          const paraRenderer = this.pageRenderer.rendererRegistry.getRenderer("para");
          if (paraRenderer) {
            return paraRenderer.render(flowable, x, y, width, context);
          }
        }
        break;

      case "table":
        if (this.pageRenderer) {
          const tableRenderer = this.pageRenderer.rendererRegistry.getRenderer("table");
          if (tableRenderer) {
            return tableRenderer.render(flowable, x, y, width, context);
          }
        }
        break;

      case "spacer":
        if (this.pageRenderer) {
          const miscRenderer = this.pageRenderer.rendererRegistry;
          if (miscRenderer) {
            return miscRenderer.getRenderer("spacer")?.render(flowable);
          }
        }
        break;

      case "hr":
        if (this.pageRenderer) {
          const miscRenderer = this.pageRenderer.rendererRegistry.getRenderer("hr");
          if (miscRenderer) {
            return miscRenderer.render(flowable, x, y, width, context);
          }
        }
        break;

      case "pre":
        if (this.pageRenderer) {
          const miscRenderer = this.pageRenderer.rendererRegistry.getRenderer("pre");
          if (miscRenderer) {
            return miscRenderer.render(flowable, x, y, width, context);
          }
        }
        break;

      case "illustration":
        if (this.pageRenderer) {
          const miscRenderer = this.pageRenderer.rendererRegistry.getRenderer("illustration");
          if (miscRenderer) {
            return await miscRenderer.render(flowable, x, y, width, context, this.pageRenderer);
          }
        }
        break;

      case "barCode":
        // Render barcode directly at position
        const renderHeight = flowable.height || flowable.barHeight || DEFAULT_BARCODE_HEIGHT;
        const heightInMm = (flowable.barHeight || DEFAULT_BARCODE_HEIGHT) * POINTS_TO_MM;

        try {
          let png = await bwipjs.toBuffer({
            bcid: flowable.symbol || flowable.type || "code128",
            text: flowable.code,
            scale: flowable.scale || 1,
            height: heightInMm,
            includetext: flowable.text,
            textxalign: flowable.align,
            rotate: flowable.rotate ? "R" + flowable.rotate : "N",
          });

          // Normalize to Buffer if needed
          if (typeof Buffer !== "undefined" && !Buffer.isBuffer(png)) {
            try {
              png = Buffer.from(png);
            } catch {
              // Ignore conversion errors
            }
          }

          doc.image(png, x + (flowable.x || 0), y + (flowable.y || 0), {
            width: flowable.width,
            height: renderHeight,
            align: flowable.align,
          });

          return renderHeight;
        } catch (error) {
          this.log("Error rendering barcode in place element:", error);
        }
        break;

      case "image":
        // Render image directly at position
        if (this.pageRenderer && flowable.file) {
          const imageRenderer = this.pageRenderer.rendererRegistry.getRenderer("image");
          if (imageRenderer) {
            return imageRenderer.render(flowable, x + (flowable.x || 0), y + (flowable.y || 0), width, context);
          }
        }
        break;

      // Add other flowable types as needed
      default:
        this.log(`Flowable type "${flowable.type}" not supported in place element`);
    }
    return 0;
  }
}
