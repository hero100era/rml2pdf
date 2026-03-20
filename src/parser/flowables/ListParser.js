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

    resolveListStyle(name, seen = new Set()) {
        if (!name || seen.has(name)) return {};

        const styles = this.storyParser.styleContext?.listStyles || {};
        const style = styles[name];
        if (!style) return {};

        seen.add(name);
        const parent = style.parent
            ? this.resolveListStyle(style.parent, seen)
            : {};

        return { ...parent, ...style };
    }

    parse(element, bulletType) {
        const attrs = element.$ || {};
        const listStyle = this.resolveListStyle(attrs.style);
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
                bulletFontName: liAttrs.bulletFontName,
                bulletFontSize: liAttrs.bulletFontSize
                    ? toPoints(liAttrs.bulletFontSize)
                    : null,
                bulletType: liAttrs.bulletType,
            });
        }

        const startValue = attrs.start ?? listStyle.start;
        const parsedStart = Number.parseInt(startValue ?? "1", 10);

        return {
            type: "list",
            bulletType: attrs.bulletType || listStyle.bulletType || bulletType,
            items,
            start: Number.isNaN(parsedStart) ? 1 : parsedStart,
            leftIndent: attrs.leftIndent
                ? toPoints(attrs.leftIndent)
                : (listStyle.leftIndent ?? 18),
            rightIndent: attrs.rightIndent
                ? toPoints(attrs.rightIndent)
                : (listStyle.rightIndent ?? 0),
            bulletColor: attrs.bulletColor || listStyle.bulletColor,
            bulletFontName: attrs.bulletFontName || listStyle.bulletFontName,
            bulletFontSize: attrs.bulletFontSize
                ? toPoints(attrs.bulletFontSize)
                : (listStyle.bulletFontSize ?? null),
            bulletAlign: attrs.bulletAlign || listStyle.bulletAlign,
            bulletOffsetY: attrs.bulletOffsetY
                ? toPoints(attrs.bulletOffsetY)
                : (listStyle.bulletOffsetY ?? 0),
            bulletDedent: attrs.bulletDedent
                ? toPoints(attrs.bulletDedent)
                : (listStyle.bulletDedent ?? 0),
            bulletDir: attrs.bulletDir || listStyle.bulletDir,
            bulletFormat: attrs.bulletFormat || listStyle.bulletFormat,
            spaceBefore: attrs.spaceBefore
                ? toPoints(attrs.spaceBefore)
                : (listStyle.spaceBefore ?? 0),
            spaceAfter: attrs.spaceAfter
                ? toPoints(attrs.spaceAfter)
                : (listStyle.spaceAfter ?? 0),
        };
    }
}
