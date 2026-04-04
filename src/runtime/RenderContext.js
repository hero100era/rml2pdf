import { FontManager } from "../utils/fonts.js";
import { Diagnostics } from "./Diagnostics.js";

export class RenderContext {
    constructor(options = {}) {
        this.diagnostics =
            options.renderContext?.diagnostics ||
            options.diagnostics ||
            new Diagnostics(options);
        this.fontRegistry =
            options.renderContext?.fontRegistry || new FontManager();
    }
}

export function getRenderContext(options = {}) {
    return options.renderContext || new RenderContext(options);
}
