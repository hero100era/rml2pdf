import {
    replacePlaceholders,
    normalizeWhitespace,
} from "../../utils/helpers.js";
import { expressionEvaluator } from "../../utils/expressions.js";
import { DedupWarner } from "../../utils/DedupWarner.js";

const NAMED_UNICHARS = {
    nbsp: "\u00A0",
    ndash: "\u2013",
    mdash: "\u2014",
    emdash: "\u2014",
    alpha: "\u03B1",
    beta: "\u03B2",
    gamma: "\u03B3",
    delta: "\u03B4",
};

/**
 * Helper class for rich text layout and processing
 */
export class TextLayouter {
    constructor(doc, options = {}) {
        this.doc = doc;
        this.fontRegistry = options.renderContext?.fontRegistry;
        this.warner = new DedupWarner(options.renderContext?.diagnostics || options.diagnostics || null);
        expressionEvaluator.setDiagnostics(this.warner._diagnostics);
    }

    _warnUnsupportedInline(key, message) {
        this.warner.warn(key, message);
    }

    /**
     * Layout rich text into lines
     */
    layoutLines(content, maxWidth, baseStyle, context, firstLineIndent = 0) {
        const segments = this.flattenContent(
            content,
            {
                fontName: baseStyle.fontName,
                fontSize: baseStyle.fontSize,
                color: baseStyle.textColor || "black",
                backColor: null,
                bold: false,
                italic: false,
                underline: false,
                underlineColor: null,
                underlineOffset: null,
                underlineWidth: null,
                strike: false,
                link: null,
                rise: 0,
            },
            context,
        );

        const lines = [];
        let currentLine = {
            width: 0,
            maxAscent: 0,
            segments: [],
            isFirstLine: true,
        };

        for (const segment of segments) {
            if (segment.type === "lineBreak") {
                this._finalizeLine(currentLine);
                lines.push(currentLine);
                currentLine = {
                    width: 0,
                    maxAscent: 0,
                    segments: [],
                    isFirstLine: false,
                };
                continue;
            }

            if (!segment.text) continue;

            const fontName =
                this.fontRegistry?.resolveFont(
                    segment.fontName,
                    segment.bold,
                    segment.italic,
                ) || segment.fontName;
            this.doc.font(fontName).fontSize(segment.fontSize);
            const font = this.doc._font;
            const ascent = font
                ? ((font.ascender || font.ascent || 800) / 1000) *
                  segment.fontSize
                : segment.fontSize * 0.8;

            const words = segment.noBreak
                ? [segment.text]
                : segment.text.split(/(\s+)/);

            for (const word of words) {
                if (!word) continue;

                const wordWidth = this.doc.widthOfString(word);
                const lineIndent = currentLine.isFirstLine
                    ? firstLineIndent
                    : 0;
                const effectiveMaxWidth = maxWidth - lineIndent;

                // Skip leading whitespace on new lines
                if (currentLine.width === 0 && /^\s+$/.test(word)) {
                    continue;
                }

                // Check for line wrap
                if (
                    currentLine.width + wordWidth > effectiveMaxWidth &&
                    currentLine.width > 0
                ) {
                    this._finalizeLine(currentLine);
                    lines.push(currentLine);
                    currentLine = {
                        width: 0,
                        maxAscent: 0,
                        segments: [],
                        isFirstLine: false,
                    };
                }

                currentLine.maxAscent = Math.max(currentLine.maxAscent, ascent);

                // Add word to current line
                let lastSegment =
                    currentLine.segments[currentLine.segments.length - 1];
                if (lastSegment && this._isSameStyle(lastSegment, segment)) {
                    lastSegment.text += word;
                    lastSegment.width += wordWidth;
                } else {
                    currentLine.segments.push({
                        ...segment,
                        text: word,
                        width: wordWidth,
                        ascent: ascent,
                    });
                }
                currentLine.width += wordWidth;
            }
        }

        this._finalizeLine(currentLine);
        lines.push(currentLine);

        return lines;
    }

    _finalizeLine(line) {
        const lastSeg = line.segments[line.segments.length - 1];
        if (lastSeg && /^\s+$/.test(lastSeg.text)) {
            line.width -= lastSeg.width;
            line.segments.pop();
        }
    }

    _isSameStyle(s1, s2) {
        return (
            s1.fontName === s2.fontName &&
            s1.fontSize === s2.fontSize &&
            s1.color === s2.color &&
            s1.backColor === s2.backColor &&
            s1.bold === s2.bold &&
            s1.italic === s2.italic &&
            s1.underline === s2.underline &&
            s1.underlineColor === s2.underlineColor &&
            s1.underlineOffset === s2.underlineOffset &&
            s1.underlineWidth === s2.underlineWidth &&
            s1.strike === s2.strike &&
            s1.link === s2.link &&
            s1.rise === s2.rise &&
            s1.noBreak === s2.noBreak
        );
    }

    flattenContent(content, inheritedStyle, context) {
        if (!content) return [];
        const segments = [];

        for (const item of content) {
            switch (item.type) {
                case "text": {
                    const textValue =
                        item.text !== undefined
                            ? item.text
                            : item.value !== undefined
                              ? item.value
                              : "";
                    segments.push({
                        type: "text",
                        text: normalizeWhitespace(
                            replacePlaceholders(textValue, context),
                        ),
                        ...inheritedStyle,
                    });
                    break;
                }

                case "bold":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            { ...inheritedStyle, bold: true },
                            context,
                        ),
                    );
                    break;

                case "italic":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            { ...inheritedStyle, italic: true },
                            context,
                        ),
                    );
                    break;

                case "underline":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                underline: true,
                                underlineColor:
                                    item.color || inheritedStyle.underlineColor,
                                underlineOffset:
                                    item.offset !== undefined &&
                                    item.offset !== null
                                        ? item.offset
                                        : inheritedStyle.underlineOffset,
                                underlineWidth:
                                    item.width !== undefined &&
                                    item.width !== null
                                        ? item.width
                                        : inheritedStyle.underlineWidth,
                            },
                            context,
                        ),
                    );
                    break;

                case "strike":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            { ...inheritedStyle, strike: true },
                            context,
                        ),
                    );
                    break;

                case "font":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                fontName:
                                    item.fontName ||
                                    item.face ||
                                    item.name ||
                                    inheritedStyle.fontName,
                                fontSize:
                                    item.fontSize ||
                                    item.size ||
                                    inheritedStyle.fontSize,
                                color: item.color || inheritedStyle.color,
                                backColor:
                                    item.backColor || inheritedStyle.backColor,
                            },
                            context,
                        ),
                    );
                    break;

                case "color":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                color: item.value || inheritedStyle.color,
                            },
                            context,
                        ),
                    );
                    break;

                case "greek":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                fontName: "Symbol",
                            },
                            context,
                        ),
                    );
                    break;

                case "nobr":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                noBreak: true,
                            },
                            context,
                        ),
                    );
                    break;

                case "onDraw": {
                    const warningKey = `onDraw:${item.name || ""}:${item.label || ""}`;
                    this._warnUnsupportedInline(
                        warningKey,
                        `[TextLayouter] Warning: inline onDraw(name=${item.name || ""}, label=${item.label || ""}) is parsed but not implemented.`,
                    );
                    break;
                }

                case "bullet":
                    this._warnUnsupportedInline(
                        `bullet:${item.bulletFontName || ""}:${item.bulletFontSize || ""}:${item.bulletColor || ""}`,
                        "[TextLayouter] Warning: inline bullet is parsed but not implemented.",
                    );
                    break;

                case "img":
                    this._warnUnsupportedInline(
                        `img:${item.src || ""}:${item.width || ""}:${item.height || ""}`,
                        `[TextLayouter] Warning: inline img(src=${item.src || ""}) is parsed but not implemented.`,
                    );
                    break;

                case "index":
                    this._warnUnsupportedInline(
                        `index:${item.name || ""}:${item.format || ""}:${item.offset || ""}`,
                        `[TextLayouter] Warning: inline index(name=${item.name || ""}) is parsed but not implemented.`,
                    );
                    break;

                case "span":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                fontName:
                                    item.fontName ||
                                    item.face ||
                                    inheritedStyle.fontName,
                                fontSize:
                                    item.fontSize ||
                                    item.size ||
                                    inheritedStyle.fontSize,
                                color: item.color || inheritedStyle.color,
                                backColor:
                                    item.backColor ||
                                    item.background ||
                                    inheritedStyle.backColor,
                            },
                            context,
                        ),
                    );
                    break;

                case "superscript":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                fontSize:
                                    item.size !== undefined &&
                                    item.size !== null
                                        ? item.size
                                        : inheritedStyle.fontSize * 0.7,
                                rise:
                                    item.rise !== undefined &&
                                    item.rise !== null
                                        ? -item.rise
                                        : -inheritedStyle.fontSize * 0.3,
                            },
                            context,
                        ),
                    );
                    break;

                case "subscript":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                fontSize:
                                    item.size !== undefined &&
                                    item.size !== null
                                        ? item.size
                                        : inheritedStyle.fontSize * 0.7,
                                rise:
                                    item.rise !== undefined &&
                                    item.rise !== null
                                        ? item.rise
                                        : inheritedStyle.fontSize * 0.2,
                            },
                            context,
                        ),
                    );
                    break;

                case "link":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                color:
                                    item.color ||
                                    inheritedStyle.color ||
                                    "blue",
                                fontName:
                                    item.fontName || inheritedStyle.fontName,
                                fontSize:
                                    item.fontSize || inheritedStyle.fontSize,
                                backColor:
                                    item.backColor || inheritedStyle.backColor,
                                underline:
                                    item.underline !== undefined &&
                                    item.underline !== null
                                        ? ![
                                              "no",
                                              "0",
                                              "false",
                                              "none",
                                          ].includes(
                                              String(
                                                  item.underline,
                                              ).toLowerCase(),
                                          )
                                        : true,
                                link: item.url,
                            },
                            context,
                        ),
                    );
                    break;

                case "lineBreak":
                    segments.push({ type: "lineBreak" });
                    break;

                case "pageNumber":
                    segments.push({
                        type: "text",
                        text: String(context.pageNumber || 1),
                        ...inheritedStyle,
                    });
                    break;

                case "pageCount":
                    segments.push({
                        type: "text",
                        text: String(context.pageCount || 1),
                        ...inheritedStyle,
                    });
                    break;

                case "getName":
                    segments.push({
                        type: "text",
                        text: this._resolveAliasValue(
                            context,
                            item.id,
                            item.indexName,
                            item.default,
                        ),
                        ...inheritedStyle,
                    });
                    break;

                case "evalString": {
                    const expression = this.flattenContent(
                        item.content || [],
                        inheritedStyle,
                        context,
                    )
                        .filter((segment) => segment.type === "text")
                        .map((segment) => segment.text)
                        .join("");
                    const evaluated = expressionEvaluator.evaluate(expression, {
                        ...context.aliases,
                        pageNumber: context.pageNumber || 1,
                        pageCount: context.pageCount || 1,
                    });
                    segments.push({
                        type: "text",
                        text:
                            evaluated === undefined ||
                            evaluated === null ||
                            (typeof evaluated === "number" &&
                                Number.isNaN(evaluated)) ||
                            evaluated === ""
                                ? (item.default ?? "")
                                : String(evaluated),
                        ...inheritedStyle,
                    });
                    break;
                }

                case "unichar": {
                    const char = this._resolveUnichar(item);
                    if (char) {
                        segments.push({
                            type: "text",
                            text: char,
                            ...inheritedStyle,
                        });
                    }
                    break;
                }

                case "seq": {
                    const seqId = item.id || "default";
                    let current;
                    if (context.incrementSequence) {
                        current = context.incrementSequence(seqId);
                    } else {
                        const prev = context.sequences?.get(seqId) || 0;
                        current = prev + 1;
                        context.sequences?.set(seqId, current);
                        const chains = context.sequenceChains;
                        if (chains && chains.has(seqId)) {
                            const visited = new Set();
                            const resetChain = (id) => {
                                if (visited.has(id)) return;
                                visited.add(id);
                                context.sequences?.set(id, 0);
                                for (const dep of chains.get(id) || []) {
                                    resetChain(dep);
                                }
                            };
                            for (const dep of chains.get(seqId)) resetChain(dep);
                        }
                    }
                    segments.push({
                        type: "text",
                        text: this._formatSequenceValue(
                            seqId,
                            current,
                            item.template,
                            context,
                        ),
                        ...inheritedStyle,
                    });
                    break;
                }

                case "seqDefault": {
                    const seqId = item.id || "default";
                    if (context.hasSequence ? !context.hasSequence(seqId) : !context.sequences?.has(seqId)) {
                        if (context.ensureSequence) context.ensureSequence(seqId);
                        else context.sequences?.set(seqId, 0);
                    }
                    break;
                }

                case "seqReset":
                    if (context.resetSequence) context.resetSequence(item.id || "default");
                    else context.sequences?.set(item.id || "default", 0);
                    break;

                case "seqFormat":
                    if (context.setSequenceFormat) {
                        context.setSequenceFormat(item.id || "default", item.value || "1");
                    } else {
                        if (!context.sequenceFormats) context.sequenceFormats = new Map();
                        context.sequenceFormats.set(item.id || "default", item.value || "1");
                    }
                    break;

                case "seqChain":
                    if (context.setSequenceChain) {
                        context.setSequenceChain(item.order || []);
                    } else {
                        const order = item.order || [];
                        if (Array.isArray(order) && order.length > 0) {
                            if (!context.sequenceChains) context.sequenceChains = new Map();
                            for (let i = 0; i < order.length - 1; i++) {
                                const cur = order[i], nxt = order[i + 1];
                                if (!context.sequenceChains.has(cur)) context.sequenceChains.set(cur, []);
                                context.sequenceChains.get(cur).push(nxt);
                            }
                        }
                    }
                    break;

                case "setName":
                    const resolvedValue =
                        item.value !== undefined && item.value !== null
                            ? item.value
                            : this.flattenContent(
                                  item.content || [],
                                  inheritedStyle,
                                  context,
                              )
                                  .filter(
                                      (segment) => segment.type === "text",
                                  )
                                  .map((segment) => segment.text)
                                  .join("");
                    if (context.setAlias) {
                        context.setAlias(item.id, resolvedValue);
                    } else if (context.aliases) {
                        context.aliases[item.id] = resolvedValue;
                    }
                    break;

                default:
                    if (item.content) {
                        segments.push(
                            ...this.flattenContent(
                                item.content,
                                inheritedStyle,
                                context,
                            ),
                        );
                    }
            }
        }

        // Trim leading and trailing whitespace from segments
        if (segments.length > 0) {
            // Trim start of first text segment
            for (let i = 0; i < segments.length; i++) {
                if (segments[i].type === "text") {
                    segments[i].text = segments[i].text.trimStart();
                    if (segments[i].text) break;
                } else if (segments[i].type !== "lineBreak") {
                    break;
                }
            }
            // Trim end of last text segment
            for (let i = segments.length - 1; i >= 0; i--) {
                if (segments[i].type === "text") {
                    segments[i].text = segments[i].text.trimEnd();
                    if (segments[i].text) break;
                } else if (segments[i].type !== "lineBreak") {
                    break;
                }
            }
        }

        return segments.filter((s) => s.type !== "text" || s.text.length > 0);
    }

    _resolveUnichar(item) {
        if (item.code) {
            const normalizedCode = String(item.code).trim();
            let codePoint = null;

            if (/^&#x[0-9a-f]+;?$/i.test(normalizedCode)) {
                codePoint = parseInt(
                    normalizedCode.replace(/^&#x/i, "").replace(/;$/, ""),
                    16,
                );
            } else if (/^&#\d+;?$/.test(normalizedCode)) {
                codePoint = parseInt(
                    normalizedCode.replace(/^&#/, "").replace(/;$/, ""),
                    10,
                );
            } else if (/^0x[0-9a-f]+$/i.test(normalizedCode)) {
                codePoint = parseInt(normalizedCode, 16);
            } else if (
                /^[0-9a-f]+$/i.test(normalizedCode) &&
                /[a-f]/i.test(normalizedCode)
            ) {
                codePoint = parseInt(normalizedCode, 16);
            } else if (/^\d+$/.test(normalizedCode)) {
                codePoint = parseInt(normalizedCode, 10);
            }

            if (Number.isInteger(codePoint) && codePoint >= 0) {
                try {
                    return String.fromCodePoint(codePoint);
                } catch {
                    return "";
                }
            }
        }

        return item.name ? NAMED_UNICHARS[item.name] || "" : "";
    }

    _resolveAliasValue(context, id, indexName = null, defaultValue = "") {
        const baseValue = context.aliases?.[id];

        if (!indexName) {
            return baseValue ?? defaultValue ?? "";
        }

        const indexValue = context.aliases?.[indexName];
        const indexKey =
            indexValue !== undefined && indexValue !== null
                ? String(indexValue)
                : "";

        if (
            baseValue &&
            typeof baseValue === "object" &&
            !Array.isArray(baseValue)
        ) {
            return baseValue[indexKey] ?? defaultValue ?? "";
        }

        return defaultValue ?? "";
    }

    _formatSequenceValue(seqId, value, template, context) {
        const formats = context.sequenceFormats || new Map();
        const format = formats.get(seqId) || "1";
        const formatted = this._formatSequenceNumber(value, format);
        return template?.replace("%(seq)s", formatted) || formatted;
    }

    _formatSequenceNumber(value, format) {
        switch (format) {
            case "i":
                return this._toRoman(value).toLowerCase();
            case "I":
                return this._toRoman(value);
            case "a":
                return this._toAlpha(value).toLowerCase();
            case "A":
                return this._toAlpha(value);
            case "1":
            default:
                return String(value);
        }
    }

    _toRoman(value) {
        const number = Number(value);
        if (!Number.isInteger(number) || number <= 0) {
            return String(value);
        }

        const numerals = [
            [1000, "M"],
            [900, "CM"],
            [500, "D"],
            [400, "CD"],
            [100, "C"],
            [90, "XC"],
            [50, "L"],
            [40, "XL"],
            [10, "X"],
            [9, "IX"],
            [5, "V"],
            [4, "IV"],
            [1, "I"],
        ];

        let remainder = number;
        let result = "";
        for (const [amount, symbol] of numerals) {
            while (remainder >= amount) {
                result += symbol;
                remainder -= amount;
            }
        }
        return result;
    }

    _toAlpha(value) {
        const number = Number(value);
        if (!Number.isInteger(number) || number <= 0) {
            return String(value);
        }

        let current = number;
        let result = "";
        while (current > 0) {
            current -= 1;
            result = String.fromCharCode(65 + (current % 26)) + result;
            current = Math.floor(current / 26);
        }
        return result;
    }
}
