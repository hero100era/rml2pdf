import { toPoints } from "../../utils/units.js";
import { parseBool } from "../../utils/helpers.js";

/**
 * Parser for paragraph elements
 */
export class ParagraphParser {
    constructor(richTextParser) {
        this.richTextParser = richTextParser;
    }

    parse(element) {
        const attrs = element.$ || {};
        const content = this.richTextParser.parse(
            element.$$ || element._text || element._,
        );

        return {
            type: "para",
            content,
            style: attrs.style || "Normal",
            alignment: attrs.alignment || attrs.align,
            fontName: attrs.fontName,
            fontSize: attrs.fontSize ? toPoints(attrs.fontSize) : null,
            leading: attrs.leading ? toPoints(attrs.leading) : null,
            leftIndent: attrs.leftIndent ? toPoints(attrs.leftIndent) : null,
            rightIndent: attrs.rightIndent ? toPoints(attrs.rightIndent) : null,
            firstLineIndent: attrs.firstLineIndent
                ? toPoints(attrs.firstLineIndent)
                : null,
            spaceBefore: attrs.spaceBefore ? toPoints(attrs.spaceBefore) : null,
            spaceAfter: attrs.spaceAfter ? toPoints(attrs.spaceAfter) : null,
            textColor: attrs.textColor,
            backColor: attrs.backColor,
            bulletText: attrs.bulletText,
            bulletColor: attrs.bulletColor,
            keepWithNext:
                attrs.keepWithNext !== undefined
                    ? parseBool(attrs.keepWithNext)
                    : null,
            borderWidth: attrs.borderWidth ? toPoints(attrs.borderWidth) : null,
            borderColor: attrs.borderColor,
            borderPadding: attrs.borderPadding
                ? toPoints(attrs.borderPadding)
                : null,
            borderRadius: attrs.borderRadius
                ? toPoints(attrs.borderRadius)
                : null,
            maxWidth: attrs.maxWidth ? toPoints(attrs.maxWidth) : null,
            maxHeight: attrs.maxHeight ? toPoints(attrs.maxHeight) : null,
            scaleDown:
                attrs.scaleDown !== undefined
                    ? parseBool(attrs.scaleDown)
                    : null,
        };
    }
}
