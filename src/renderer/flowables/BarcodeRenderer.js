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

    async render(element, x, y, _width, _context, _pageRenderer) {
        const renderHeight = this.calculateHeight(element);

        const heightInMm =
            (element.barHeight || DEFAULT_BARCODE_HEIGHT) * POINTS_TO_MM;

        let png = await bwipjs.toBuffer({
            bcid: element.symbol || "code128",
            text: element.code,
            scale: element.scale || 1,
            height: heightInMm,
            includetext: element.text,
            textxalign: element.align,
            rotate: element.rotate ? "R" + element.rotate : "N",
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
