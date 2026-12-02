import { replacePlaceholders, normalizeWhitespace } from "../../utils/helpers.js";
import { ExpressionEvaluator } from "../../utils/expressions.js";
import { DedupWarner } from "../../utils/DedupWarner.js";

const SIMPLE_STYLE_WRAPPERS = {
  bold: { bold: true },
  italic: { italic: true },
  strike: { strike: true },
  greek: { fontName: "Symbol" },
  nobr: { noBreak: true },
};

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
    this.warner = new DedupWarner(
      options.renderContext?.diagnostics || options.diagnostics || null,
    );
    this.expressionEvaluator = new ExpressionEvaluator(this.warner._diagnostics);
  }

  _pushFlattenedChildren(segments, item, stylePatch, inheritedStyle, context, childOpts) {
    segments.push(
      ...this.flattenContent(
        item.content || [],
        { ...inheritedStyle, ...stylePatch },
        context,
        childOpts,
      ),
    );
  }

  _warnUnsupportedInline(key, message) {
    this.warner.warn(key, message);
  }

  /**
   * Layout rich text into lines
   */
  layoutLines(content, maxWidth, baseStyle, context, firstLineIndent = 0, options = {}) {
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
      { ...options, isRoot: true },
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
        this.fontRegistry?.resolveFont(segment.fontName, segment.bold, segment.italic) ||
        segment.fontName;
      this.doc.font(fontName).fontSize(segment.fontSize);
      const font = this.doc._font;
      const ascent = font
        ? ((font.ascender || font.ascent || 800) / 1000) * segment.fontSize
        : segment.fontSize * 0.8;

      const words = segment.noBreak ? [segment.text] : segment.text.split(/(\s+)/);

      for (const word of words) {
        if (!word) continue;

        const wordWidth = this.doc.widthOfString(word);
        const lineIndent = currentLine.isFirstLine ? firstLineIndent : 0;
        const effectiveMaxWidth = maxWidth - lineIndent;

        // Skip leading whitespace on new lines
        if (currentLine.width === 0 && /^\s+$/.test(word)) {
          continue;
        }

        // Check for line wrap
        if (currentLine.width + wordWidth > effectiveMaxWidth && currentLine.width > 0) {
          this._finalizeLine(currentLine);
          lines.push(currentLine);
          currentLine = {
            width: 0,
            maxAscent: 0,
            segments: [],
            isFirstLine: false,
          };
          // Do not carry triggering whitespace onto the start of the wrapped line
          if (/^\s+$/.test(word)) {
            continue;
          }
        }

        // Break overly long unbreakable words at character boundaries
        const activeMaxWidth = currentLine.isFirstLine ? maxWidth - firstLineIndent : maxWidth;
        const pieces =
          currentLine.width === 0 &&
          wordWidth > activeMaxWidth &&
          activeMaxWidth > 0 &&
          !segment.noBreak &&
          !/^\s+$/.test(word)
            ? this._splitLongWord(word, activeMaxWidth)
            : [word];

        for (let pIdx = 0; pIdx < pieces.length; pIdx++) {
          const piece = pieces[pIdx];
          if (pIdx > 0) {
            this._finalizeLine(currentLine);
            lines.push(currentLine);
            currentLine = {
              width: 0,
              maxAscent: 0,
              segments: [],
              isFirstLine: false,
            };
          }
          const pieceWidth = pieces.length === 1 ? wordWidth : this.doc.widthOfString(piece);
          currentLine.maxAscent = Math.max(currentLine.maxAscent, ascent);

          let lastSegment = currentLine.segments[currentLine.segments.length - 1];
          if (lastSegment && this._isSameStyle(lastSegment, segment)) {
            lastSegment.text += piece;
            lastSegment.width += pieceWidth;
          } else {
            currentLine.segments.push({
              ...segment,
              text: piece,
              width: pieceWidth,
              ascent: ascent,
            });
          }
          currentLine.width += pieceWidth;
        }
      }
    }

    this._finalizeLine(currentLine);
    lines.push(currentLine);

    return lines;
  }

  _splitLongWord(word, maxWidth) {
    const chunks = [];
    let current = "";
    for (const ch of word) {
      const candidate = current + ch;
      if (current && this.doc.widthOfString(candidate) > maxWidth) {
        chunks.push(current);
        current = ch;
      } else {
        current = candidate;
      }
    }
    if (current) chunks.push(current);
    return chunks.length > 0 ? chunks : [word];
  }

  _finalizeLine(line) {
    while (line.segments.length > 0) {
      const lastSeg = line.segments[line.segments.length - 1];
      if (!lastSeg || lastSeg.type !== "text") break;
      if (/^\s+$/.test(lastSeg.text)) {
        line.width -= lastSeg.width;
        line.segments.pop();
        continue;
      }
      const trimmed = lastSeg.text.trimEnd();
      if (trimmed.length !== lastSeg.text.length) {
        const fontName =
          this.fontRegistry?.resolveFont(lastSeg.fontName, lastSeg.bold, lastSeg.italic) ||
          lastSeg.fontName;
        this.doc.font(fontName).fontSize(lastSeg.fontSize);
        const newWidth = this.doc.widthOfString(trimmed);
        line.width -= lastSeg.width - newWidth;
        lastSeg.text = trimmed;
        lastSeg.width = newWidth;
      }
      break;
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

  flattenContent(content, inheritedStyle, context, options = {}) {
    if (!content) return [];
    const { isRoot = true, dryRun = false } = options;
    const childOpts = { isRoot: false, dryRun };
    const segments = [];

    for (const item of content) {
      switch (item.type) {
        case "text": {
          const textValue =
            item.text !== undefined ? item.text : item.value !== undefined ? item.value : "";
          segments.push({
            type: "text",
            text: normalizeWhitespace(replacePlaceholders(textValue, context)),
            ...inheritedStyle,
          });
          break;
        }

        case "bold":
        case "italic":
        case "strike":
        case "greek":
        case "nobr":
          this._pushFlattenedChildren(
            segments,
            item,
            SIMPLE_STYLE_WRAPPERS[item.type],
            inheritedStyle,
            context,
            childOpts,
          );
          break;

        case "underline":
          this._pushFlattenedChildren(
            segments,
            item,
            {
              underline: true,
              underlineColor: item.color || inheritedStyle.underlineColor,
              underlineOffset:
                item.offset !== undefined && item.offset !== null
                  ? item.offset
                  : inheritedStyle.underlineOffset,
              underlineWidth:
                item.width !== undefined && item.width !== null
                  ? item.width
                  : inheritedStyle.underlineWidth,
            },
            inheritedStyle,
            context,
            childOpts,
          );
          break;

        case "font":
          this._pushFlattenedChildren(
            segments,
            item,
            {
              fontName: item.fontName || item.face || item.name || inheritedStyle.fontName,
              fontSize: item.fontSize || item.size || inheritedStyle.fontSize,
              color: item.color || inheritedStyle.color,
              backColor: item.backColor || inheritedStyle.backColor,
            },
            inheritedStyle,
            context,
            childOpts,
          );
          break;

        case "color":
          this._pushFlattenedChildren(
            segments,
            item,
            { color: item.value || inheritedStyle.color },
            inheritedStyle,
            context,
            childOpts,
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
          this._pushFlattenedChildren(
            segments,
            item,
            {
              fontName: item.fontName || item.face || inheritedStyle.fontName,
              fontSize: item.fontSize || item.size || inheritedStyle.fontSize,
              color: item.color || inheritedStyle.color,
              backColor: item.backColor || item.background || inheritedStyle.backColor,
            },
            inheritedStyle,
            context,
            childOpts,
          );
          break;

        case "superscript":
          this._pushFlattenedChildren(
            segments,
            item,
            {
              fontSize:
                item.size !== undefined && item.size !== null
                  ? item.size
                  : inheritedStyle.fontSize * 0.7,
              rise:
                item.rise !== undefined && item.rise !== null
                  ? -item.rise
                  : -inheritedStyle.fontSize * 0.3,
            },
            inheritedStyle,
            context,
            childOpts,
          );
          break;

        case "subscript":
          this._pushFlattenedChildren(
            segments,
            item,
            {
              fontSize:
                item.size !== undefined && item.size !== null
                  ? item.size
                  : inheritedStyle.fontSize * 0.7,
              rise:
                item.rise !== undefined && item.rise !== null
                  ? item.rise
                  : inheritedStyle.fontSize * 0.2,
            },
            inheritedStyle,
            context,
            childOpts,
          );
          break;

        case "link":
          this._pushFlattenedChildren(
            segments,
            item,
            {
              color: item.color || inheritedStyle.color || "blue",
              fontName: item.fontName || inheritedStyle.fontName,
              fontSize: item.fontSize || inheritedStyle.fontSize,
              backColor: item.backColor || inheritedStyle.backColor,
              underline:
                item.underline !== undefined && item.underline !== null
                  ? !["no", "0", "false", "none"].includes(String(item.underline).toLowerCase())
                  : true,
              link: item.url,
            },
            inheritedStyle,
            context,
            childOpts,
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
            text: this._resolveAliasValue(context, item.id, item.indexName, item.default),
            ...inheritedStyle,
          });
          break;

        case "evalString": {
          const expression = this.flattenContent(item.content || [], inheritedStyle, context)
            .filter((segment) => segment.type === "text")
            .map((segment) => segment.text)
            .join("");
          const evaluated = this.expressionEvaluator.evaluate(expression, {
            ...context.aliases,
            pageNumber: context.pageNumber || 1,
            pageCount: context.pageCount || 1,
          });
          segments.push({
            type: "text",
            text:
              evaluated === undefined ||
              evaluated === null ||
              (typeof evaluated === "number" && Number.isNaN(evaluated)) ||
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
          if (dryRun) {
            const prev = context.getSequence
              ? context.getSequence(seqId)
              : context.sequences?.get(seqId) || 0;
            current = prev + 1;
          } else if (context.incrementSequence) {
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
            text: this._formatSequenceValue(seqId, current, item.template, context),
            ...inheritedStyle,
          });
          break;
        }

        case "seqDefault": {
          if (dryRun) break;
          const seqId = item.id || "default";
          if (context.hasSequence ? !context.hasSequence(seqId) : !context.sequences?.has(seqId)) {
            if (context.ensureSequence) context.ensureSequence(seqId);
            else context.sequences?.set(seqId, 0);
          }
          break;
        }

        case "seqReset":
          if (dryRun) break;
          if (context.resetSequence) context.resetSequence(item.id || "default");
          else context.sequences?.set(item.id || "default", 0);
          break;

        case "seqFormat":
          if (dryRun) break;
          if (context.setSequenceFormat) {
            context.setSequenceFormat(item.id || "default", item.value || "1");
          } else {
            if (!context.sequenceFormats) context.sequenceFormats = new Map();
            context.sequenceFormats.set(item.id || "default", item.value || "1");
          }
          break;

        case "seqChain":
          if (dryRun) break;
          if (context.setSequenceChain) {
            context.setSequenceChain(item.order || []);
          } else {
            const order = item.order || [];
            if (Array.isArray(order) && order.length > 0) {
              if (!context.sequenceChains) context.sequenceChains = new Map();
              for (let i = 0; i < order.length - 1; i++) {
                const cur = order[i],
                  nxt = order[i + 1];
                if (!context.sequenceChains.has(cur)) context.sequenceChains.set(cur, []);
                context.sequenceChains.get(cur).push(nxt);
              }
            }
          }
          break;

        case "setName": {
          if (dryRun) break;
          const resolvedValue =
            item.value !== undefined && item.value !== null
              ? item.value
              : this.flattenContent(item.content || [], inheritedStyle, context, childOpts)
                  .filter((segment) => segment.type === "text")
                  .map((segment) => segment.text)
                  .join("");
          if (context.setAlias) {
            context.setAlias(item.id, resolvedValue);
          } else if (context.aliases) {
            context.aliases[item.id] = resolvedValue;
          }
          break;
        }

        default:
          if (item.content) {
            segments.push(...this.flattenContent(item.content, inheritedStyle, context, childOpts));
          }
      }
    }

    // Trim leading and trailing whitespace only at paragraph root
    if (isRoot && segments.length > 0) {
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
        codePoint = parseInt(normalizedCode.replace(/^&#x/i, "").replace(/;$/, ""), 16);
      } else if (/^&#\d+;?$/.test(normalizedCode)) {
        codePoint = parseInt(normalizedCode.replace(/^&#/, "").replace(/;$/, ""), 10);
      } else if (/^0x[0-9a-f]+$/i.test(normalizedCode)) {
        codePoint = parseInt(normalizedCode, 16);
      } else if (/^[0-9a-f]+$/i.test(normalizedCode) && /[a-f]/i.test(normalizedCode)) {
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
    const indexKey = indexValue !== undefined && indexValue !== null ? String(indexValue) : "";

    if (baseValue && typeof baseValue === "object" && !Array.isArray(baseValue)) {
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
