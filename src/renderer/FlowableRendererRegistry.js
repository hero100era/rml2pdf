import * as renderers from "./flowables/index.js";

/**
 * Registry for flowable renderers to decouple PageRenderer from specific implementations
 */
export class FlowableRendererRegistry {
    constructor(pdfDoc, options = {}) {
        this.pdfDoc = pdfDoc;
        this.options = options;
        this.renderers = new Map();

        this.registerDefaultRenderers();
    }

    registerDefaultRenderers() {
        this.register(
            "para",
            new renderers.ParagraphRenderer(this.pdfDoc, this.options),
        );
        this.register(
            "cellGraphics",
            new renderers.CellGraphicsRenderer(this.pdfDoc, this.options),
        );
        this.register(
            "table",
            new renderers.TableRenderer(this.pdfDoc, this.options),
        );
        this.register(
            "image",
            new renderers.ImageRenderer(this.pdfDoc, this.options),
        );
        this.register(
            "list",
            new renderers.ListRenderer(this.pdfDoc, this.options),
        );
        this.register(
            "spacer",
            new renderers.SpacerRenderer(this.pdfDoc, this.options),
        );
        this.register(
            "hr",
            new renderers.HRRenderer(this.pdfDoc, this.options),
        );
        this.register(
            "pre",
            new renderers.PreRenderer(this.pdfDoc, this.options),
        );
        this.register(
            "illustration",
            new renderers.IllustrationRenderer(this.pdfDoc, this.options),
        );
    }

    register(type, renderer) {
        this.renderers.set(type, renderer);
    }

    getRenderer(type) {
        return this.renderers.get(type);
    }

    async cleanup() {
        for (const renderer of this.renderers.values()) {
            if (typeof renderer.cleanup === "function") {
                await renderer.cleanup();
            }
        }
    }
}
