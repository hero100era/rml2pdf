/**
 * Render spacer flowables
 */
export class SpacerRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
    }

    render(spacer, _x, _y, _width, _context, _pageRenderer = null) {
        return spacer.length || 12;
    }

    calculateHeight(spacer, _width, _context) {
        return spacer.length || 12;
    }
}
