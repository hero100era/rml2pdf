import bwipjs from "bwip-js";
import { DEFAULT_BARCODE_HEIGHT } from "../../utils/constants.js";
import { POINTS_TO_MM } from "../../utils/coordinates.js";

/**
 * Renderer for barcode flowables
 */
export class BarcodeRenderer {
  constructor(pdfDoc, options = {}) {
    this.doc = pdfDoc;
    this.options = options;
  }

  calculateHeight(element) {
    return element.height || element.barHeight || DEFAULT_BARCODE_HEIGHT;
  }

  _normalizeRotate(rotate) {
    if (!rotate) return "N";
    const upper = String(rotate).trim().toUpperCase();
    if (["N", "R", "L", "I"].includes(upper)) return upper;
    const deg = ((Number(rotate) % 360) + 360) % 360;
    if (deg === 90) return "R";
    if (deg === 180) return "I";
    if (deg === 270) return "L";
    return "N";
  }

  async render(element, x, y, _width, _context, pageRenderer) {
    const renderHeight = this.calculateHeight(element);
    if (pageRenderer?.dryRun) {
      return renderHeight;
    }

    const heightInMm = (element.barHeight || DEFAULT_BARCODE_HEIGHT) * POINTS_TO_MM;

    let png = await bwipjs.toBuffer({
      bcid: element.symbol || "code128",
      text: String(element.code ?? ""),
      scale: element.scale || 1,
      height: heightInMm,
      includetext: element.text,
      textxalign: element.align,
      rotate: this._normalizeRotate(element.rotate),
    });

    // Normalize to a Buffer if bwip-js returns a Uint8Array
    if (typeof Buffer !== "undefined" && !Buffer.isBuffer(png)) {
      try {
        png = Buffer.from(png);
      } catch {
        // Ignore
      }
    }

    this.doc.image(png, x + (element.x || 0), y + (element.y || 0), {
      width: element.width,
      height: renderHeight,
      align: element.align,
    });

    return renderHeight;
  }
}
