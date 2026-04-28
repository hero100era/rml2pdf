import { FontManager } from "../utils/fonts.js";
import { Diagnostics } from "./Diagnostics.js";

export function getRenderContext(options = {}) {
    return options.renderContext || {
        diagnostics: options.renderContext?.diagnostics ||
            options.diagnostics ||
            new Diagnostics(options),
        fontRegistry: options.renderContext?.fontRegistry || new FontManager(),
    };
}
