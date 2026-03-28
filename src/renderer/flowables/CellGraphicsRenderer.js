import { GraphicsRenderer } from "../GraphicsRenderer.js";

/**
 * Render graphics that are positioned relative to a table cell origin.
 */
export class CellGraphicsRenderer {
  constructor(pdfDoc, options = {}) {
    this.doc = pdfDoc;
    this.options = options;
    this.graphicsRenderer = new GraphicsRenderer(pdfDoc, options);
  }

  async render(flowable, x, y, _width, context, pageRenderer = null) {
    const spaceBefore = flowable.spaceBefore || 0;
    const spaceAfter = flowable.spaceAfter || 0;
    const graphicsHeight = flowable.height || 1;
    const totalHeight = spaceBefore + graphicsHeight + spaceAfter;

    if (pageRenderer && pageRenderer.dryRun) {
      return totalHeight;
    }

    const pageHeight =
      pageRenderer?.currentTemplate?.pageSize?.[1] ||
      this.doc.page?.height ||
      graphicsHeight;
    const drawX = x;
    const drawY = y + spaceBefore;
    const absoluteGraphics = (flowable.graphics || []).map((graphic) =>
      this._toAbsoluteGraphic(graphic, drawX, drawY, graphicsHeight, pageHeight)
    );

    await this.graphicsRenderer.render(
      absoluteGraphics,
      pageHeight,
      context,
      pageRenderer
    );

    return totalHeight;
  }

  calculateHeight(flowable, _width, _context) {
    return (flowable.spaceBefore || 0) + (flowable.height || 1) + (flowable.spaceAfter || 0);
  }

  _toAbsoluteGraphic(graphic, drawX, drawY, graphicsHeight, pageHeight) {
    const absoluteGraphic = {
      ...graphic,
      x: drawX + (graphic.x || 0),
      relative: false,
    };

    if (graphic.y !== undefined) {
      absoluteGraphic.y = pageHeight - (drawY + graphicsHeight - graphic.y);
    }

    return absoluteGraphic;
  }
}
