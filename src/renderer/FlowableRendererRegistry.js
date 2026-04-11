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

        // Control-flow actions
        const actionRenderer = new renderers.ActionRenderer(
            this.pdfDoc,
            this.options,
        );
        this.register("pageBreak", actionRenderer);
        this.register("frameBreak", actionRenderer);
        this.register("setNextFrame", actionRenderer);
        this.register("setNextTemplate", actionRenderer);
        this.register("condPageBreak", actionRenderer);

        // Containers and grouping
        const containerRenderer = new renderers.ContainerRenderer(
            this.pdfDoc,
            this.options,
        );
        this.register("keepTogether", containerRenderer);
        this.register("keepInFrame", containerRenderer);
        this.register("indent", containerRenderer);
        this.register("fixedSize", containerRenderer);
        this.register("imageAndFlowables", containerRenderer);
        this.register("topPadder", containerRenderer);

        // Metadata and context
        const metadataRenderer = new renderers.MetadataRenderer(
            this.pdfDoc,
            this.options,
        );
        this.register("namedString", metadataRenderer);
        this.register("alias", metadataRenderer);
        this.register("name", metadataRenderer);
        this.register("setName", metadataRenderer);
        this.register("seqReset", metadataRenderer);
        this.register("bookmark", metadataRenderer);
        this.register("outlineAdd", metadataRenderer);
        this.register("bookmarkPage", metadataRenderer);
        this.register("showIndex", metadataRenderer);
        this.register("link", metadataRenderer);

        // Specialized
        this.register(
            "barCode",
            new renderers.BarcodeRenderer(this.pdfDoc, this.options),
        );
        this.register(
            "pto",
            new renderers.PTORenderer(this.pdfDoc, this.options),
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
