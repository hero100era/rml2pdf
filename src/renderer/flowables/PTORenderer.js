/**
 * Renderer for PTO (Please Turn Over) flowables
 */
export class PTORenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
    }

    calculateHeight() {
        return 0;
    }

    async render(element, x, y, width, context, pageRenderer) {
        if (!pageRenderer) return 0;

        // Calculate trailer height to reserve space
        const trailerHeight = await pageRenderer.calculateBlockHeight(element.trailer);

        pageRenderer.ptoStack.push({ ...element, trailerHeight });

        for (const child of element.children) {
            await pageRenderer.renderFlowable(child);
        }

        pageRenderer.ptoStack.pop();
        return 0;
    }
}
