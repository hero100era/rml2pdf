import { toPoints } from "../../utils/units.js";
import { ensureArray } from "../../utils/helpers.js";

/**
 * Parser for list elements (ul, ol)
 */
export class ListParser {
    constructor(storyParser, richTextParser) {
        this.storyParser = storyParser;
        this.richTextParser = richTextParser;
    }

    parse(element, bulletType) {
        const attrs = element.$ || {};
        const items = [];

        // Manual check for li elements since ensureArray is usually for property access
        const liList = element.li ? (Array.isArray(element.li) ? element.li : [element.li]) : [];

        for (const li of liList) {
            const liAttrs = li.$ || {};
            let content = this.storyParser.parseFlowablesFromElement(li);

            if (content.length === 0) {
                const contentRaw = li.$$ || li._text || li._ || "";
                if (contentRaw) {
                    content = [
                        {
                            type: "para",
                            content: this.richTextParser.parse(contentRaw),
                            style: "Normal",
                        },
                    ];
                }
            }

            items.push({
                content,
                value: liAttrs.value,
                bulletColor: liAttrs.bulletColor,
            });
        }

        return {
            type: "list",
            bulletType: attrs.bulletType || bulletType,
            items,
            start: parseInt(attrs.start || "1", 10),
            leftIndent: toPoints(attrs.leftIndent || 18),
            bulletFontName: attrs.bulletFontName,
            bulletFontSize: attrs.bulletFontSize
                ? toPoints(attrs.bulletFontSize)
                : null,
            spaceBefore: toPoints(attrs.spaceBefore || 0),
            spaceAfter: toPoints(attrs.spaceAfter || 0),
        };
    }
}
