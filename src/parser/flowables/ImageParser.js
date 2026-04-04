import { parseBool } from "../../utils/helpers.js";
import { toPoints } from "../../utils/units.js";

/**
 * Parser for image elements
 */
export class ImageParser {
    parse(element) {
        const attrs = element.$ || {};
        return {
            type: "image",
            file: attrs.file || attrs.src || "",
            width: attrs.width ? toPoints(attrs.width) : null,
            height: attrs.height ? toPoints(attrs.height) : null,
            align: attrs.align || attrs.hAlign || "left",
            vAlign: attrs.vAlign || "top",
            preserveAspectRatio: parseBool(attrs.preserveAspectRatio, true),
            spaceBefore: toPoints(attrs.spaceBefore || 0),
            spaceAfter: toPoints(attrs.spaceAfter || 0),
            mask: attrs.mask,
            maxWidth: attrs.maxWidth ? toPoints(attrs.maxWidth) : null,
            maxHeight: attrs.maxHeight ? toPoints(attrs.maxHeight) : null,
            scaleDown:
                attrs.scaleDown !== undefined
                    ? parseBool(attrs.scaleDown)
                    : null,
        };
    }
}
