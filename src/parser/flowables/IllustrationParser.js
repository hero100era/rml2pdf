import { toPoints } from "../../utils/units.js";

/**
 * Parser for illustration elements
 */
export class IllustrationParser {
    constructor(graphicsParser) {
        this.graphicsParser = graphicsParser;
    }

    parse(element) {
        const attrs = element.$ || {};

        // Parse nested graphics commands
        const graphics = this.graphicsParser.parse(element);

        return {
            type: "illustration",
            width: attrs.width ? toPoints(attrs.width) : 100,
            height: attrs.height ? toPoints(attrs.height) : 100,
            align: attrs.align || attrs.hAlign || "left",
            vAlign: attrs.vAlign || "bottom",
            borderStrokeWidth: attrs.borderStrokeWidth
                ? toPoints(attrs.borderStrokeWidth)
                : null,
            borderStrokeColor: attrs.borderStrokeColor,
            spaceBefore: toPoints(attrs.spaceBefore || 0),
            spaceAfter: toPoints(attrs.spaceAfter || 0),
            graphics,
        };
    }
}
