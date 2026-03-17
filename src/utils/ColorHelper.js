/**
 * Shared color utilities for PDF rendering
 */
export class ColorHelper {
    constructor(doc) {
        this.doc = doc;
    }

    applyFillColor(color) {
        if (color && typeof color === 'object' && color.alpha !== undefined) {
            this.doc.fillColor(color, color.alpha);
        } else {
            this.doc.fillColor(color);
        }
    }

    applyStrokeColor(color) {
        if (color && typeof color === 'object' && color.alpha !== undefined) {
            this.doc.strokeColor(color, color.alpha);
        } else {
            this.doc.strokeColor(color);
        }
    }
}
