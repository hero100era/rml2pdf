import { parseColor } from "../../utils/colors.js";
import { ColorHelper } from "../../utils/ColorHelper.js";
import { fontManager } from "../../utils/fonts.js";
import { ParagraphRenderer } from "./ParagraphRenderer.js";
import { DEFAULT_LIST_LEFT_INDENT, DEFAULT_SPACER_LENGTH, DEFAULT_LINE_HEIGHT_FACTOR } from "../../utils/constants.js";

/**
 * Render list flowables (ul, ol)
 */
export class ListRenderer {
  constructor(pdfDoc, options = {}) {
    this.doc = pdfDoc;
    this.options = options;
    this.paragraphRenderer = new ParagraphRenderer(pdfDoc, options);
    this.colorHelper = new ColorHelper(pdfDoc);
  }

  applyFillColor(color) {
    this.colorHelper.applyFillColor(color);
  }

  render(list, x, y, width, context, pageRenderer = null) {
    const totalHeight = this.calculateHeight(list, width, context);
    if (pageRenderer && pageRenderer.dryRun) {
      return totalHeight;
    }

    let currentY = y + (list.spaceBefore || 0);
    const leftIndent = list.leftIndent || DEFAULT_LIST_LEFT_INDENT;
    const bulletFontName = list.bulletFontName || "Helvetica";
    const bulletFontSize = list.bulletFontSize || 10;

    for (let i = 0; i < list.items.length; i++) {
      const item = list.items[i];

      // Determine bullet
      let bullet;
      if (list.bulletType === "ordered") {
        const num = item.value || list.start + i;
        bullet = `${num}.`;
      } else {
        switch (list.bulletType) {
          case "circle":
            bullet = "○";
            break;
          case "square":
            bullet = "■";
            break;
          case "dash":
            bullet = "–";
            break;
          case "bullet":
          default:
            bullet = "•";
        }
      }

      // Draw bullet
      const bulletColor = parseColor(item.bulletColor || "black", context.colors);
      this.doc.save();
      this.doc.font(fontManager.resolveFont(bulletFontName)).fontSize(bulletFontSize);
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
        if (flowable.type === "para") {
          const height = this.paragraphRenderer.render(
            flowable,
            contentX,
            currentY + itemHeight,
            contentWidth,
            context,
            pageRenderer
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
  calculateHeight(list, width, context) {
    let totalHeight = (list.spaceBefore || 0) + (list.spaceAfter || 0);
    const leftIndent = list.leftIndent || DEFAULT_LIST_LEFT_INDENT;
    const bulletFontSize = list.bulletFontSize || 10;

    for (let i = 0; i < list.items.length; i++) {
      const item = list.items[i];
      const contentWidth = width - leftIndent;
      let itemHeight = 0;

      for (const flowable of item.content) {
        if (flowable.type === "para") {
          itemHeight += this.paragraphRenderer.calculateHeight(flowable, contentWidth, context);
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
