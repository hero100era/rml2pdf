import { parseBool } from "../../utils/helpers.js";
import { toPoints } from "../../utils/units.js";

/**
 * Parser for preformatted text elements
 */
export class PreParser {
    parse(element) {
        const attrs = element.$ || {};
        return {
            type: "pre",
            text: this.getPreformattedText(element),
            style: attrs.style || "Code",
            fontName: attrs.fontName,
            fontSize: attrs.fontSize ? toPoints(attrs.fontSize) : null,
            dedent: parseBool(attrs.dedent, true),
            maxWidth: attrs.maxWidth ? toPoints(attrs.maxWidth) : null,
            maxHeight: attrs.maxHeight ? toPoints(attrs.maxHeight) : null,
            scaleDown:
                attrs.scaleDown !== undefined
                    ? parseBool(attrs.scaleDown)
                    : null,
        };
    }

    getPreformattedText(element) {
        let text = element._text || element._ || "";

        if (!text && element.$$) {
            for (const child of element.$$) {
                if (child["#name"] === "__text__") {
                    text += child._text || child._ || "";
                } else if (child._) {
                    text += child._;
                }
            }
        }

        // Always strip carriage returns as they render as "Ð" in PDFKit
        return text.replace(/\r/g, "");
    }
}
