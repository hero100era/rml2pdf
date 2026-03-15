/**
 * Render spacer flowables
 */
export class SpacerRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
    }

    render(spacer, x, y, width, context) {
        return spacer.length || 12;
    }

    calculateHeight(spacer, width, context) {
        return spacer.length || 12;
    }
}
