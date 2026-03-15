import { ensureArray, parseBool, getTextContent } from "../utils/helpers.js";
import { toPoints } from "../utils/units.js";
import { RichTextParser } from "./RichTextParser.js";
import { GraphicsParser } from "./GraphicsParser.js";
import { FlowableParserRegistry } from "./FlowableParserRegistry.js";

/**
 * Parse story section (main document content)
 */
export class StoryParser {
  constructor(options = {}) {
    this.options = options;
    this.richTextParser = new RichTextParser(options);
    this.graphicsParser = new GraphicsParser(options);
    this.parserRegistry = new FlowableParserRegistry(this);
  }

  parse(storyElement) {
    if (!storyElement) return [];

    const elements = [];

    // Use ordered children if available
    if (storyElement.$$) {
      for (const child of storyElement.$$) {
        const tagName = child["#name"];
        if (tagName && tagName !== "__text__") {
          const parsed = this.parseFlowable(tagName, child);
          if (parsed) {
            elements.push(...(Array.isArray(parsed) ? parsed : [parsed]));
          }
        }
      }
    } else {
      // Fallback: parse known flowable types
      elements.push(...this.parseFlowablesFromElement(storyElement));
    }

    return elements;
  }

  parseFlowablesFromElement(parent) {
    const elements = [];
    const flowableTypes = [
      "para",
      "spacer",
      "blockTable",
      "image",
      "hr",
      "nextPage",
      "pageBreak",
      "nextFrame",
      "frameBreak",
      "setNextTemplate",
      "condPageBreak",
      "keepTogether",
      "keepInFrame",
      "pre",
      "xpre",
      "ul",
      "ol",
      "title",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "illustration",
      "img",
      "indent",
      "fixedSize",
      "imageAndFlowables",
      "namedString",
      "alias",
      "bookmark",
      "bookmarkPage",
      "outlineAdd",
      "link",
      "barCode",
      "setNextFrame",
      "pto",
      "topPadder",
    ];

    for (const type of flowableTypes) {
      if (parent[type]) {
        for (const item of ensureArray(parent[type])) {
          const parsed = this.parseFlowable(type, item);
          if (parsed) {
            elements.push(...(Array.isArray(parsed) ? parsed : [parsed]));
          }
        }
      }
    }

    return elements;
  }

  parseFlowable(type, element) {
    return this.parserRegistry.parse(type, element);
  }

  parseImage(element) {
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
    };
  }

  parsePre(element) {
    const attrs = element.$ || {};
    return {
      type: "pre",
      text: this.getPreformattedText(element),
      style: attrs.style || "Code",
      fontName: attrs.fontName,
      fontSize: attrs.fontSize ? toPoints(attrs.fontSize) : null,
      dedent: parseBool(attrs.dedent, true),
    };
  }

  /**
   * Parse illustration element as a flowable graphics container
   */
  parseIllustration(element) {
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

  /**
   * Parse PTO (Page Turn Over) header or trailer section
   */
  parsePTOSection(element, sectionName) {
    if (!element.$$) return [];

    for (const child of element.$$) {
      if (child["#name"] === sectionName) {
        return this.parseFlowablesFromElement(child);
      }
    }

    // Fallback to direct child
    if (element[sectionName]) {
      return this.parseFlowablesFromElement(element[sectionName]);
    }

    return [];
  }

  parsePara(element) {
    const attrs = element.$ || {};
    const content = this.richTextParser.parse(element.$$ || element._text || element._);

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
      borderWidth: attrs.borderWidth ? toPoints(attrs.borderWidth) : null,
      borderColor: attrs.borderColor,
      borderPadding: attrs.borderPadding ? toPoints(attrs.borderPadding) : null,
      borderRadius: attrs.borderRadius ? toPoints(attrs.borderRadius) : null,
    };
  }

  parseTable(element) {
    const attrs = element.$ || {};
    const rows = [];

    // Parse tr elements
    const trElements = ensureArray(element.tr);
    for (const tr of trElements) {
      const row = [];
      const cells = [...ensureArray(tr.td), ...ensureArray(tr.th)];

      for (const cell of cells) {
        row.push(this.parseTableCell(cell));
      }

      if (row.length > 0) {
        rows.push(row);
      }
    }

    // Parse bulkData if present
    if (element.bulkData) {
      rows.push(...this.parseBulkData(element.bulkData));
    }

    return {
      type: "table",
      rows,
      colWidths: this.parseColWidths(attrs.colWidths),
      rowHeights: attrs.rowHeights
        ? attrs.rowHeights.split(",").map((h) => toPoints(h.trim()))
        : null,
      style: attrs.style,
      repeatRows: parseInt(attrs.repeatRows || "0", 10),
      splitByRow: parseBool(attrs.splitByRow, true),
      hAlign: (attrs.hAlign || attrs.align || "LEFT").toUpperCase(),
      vAlign: (attrs.vAlign || "TOP").toUpperCase(),
      spaceBefore: toPoints(attrs.spaceBefore || 0),
      spaceAfter: toPoints(attrs.spaceAfter || 0),
    };
  }

  parseTableCell(cell) {
    const attrs = cell.$ || {};
    let content = [];

    // Check for nested flowables
    const flowables = this.parseFlowablesFromElement(cell);
    if (flowables.length > 0) {
      content = flowables;
    } else {
      // Simple text content - support rich text
      const contentRaw = cell.$$ || cell._text || cell._ || "";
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

    return {
      content,
      colspan: parseInt(attrs.colspan || "1", 10),
      rowspan: parseInt(attrs.rowspan || "1", 10),
      align: attrs.align,
      valign: attrs.valign,
      background: attrs.background,
    };
  }

  parseBulkData(bulkData) {
    const rows = [];
    const trElements = ensureArray(bulkData.tr);

    for (const tr of trElements) {
      const row = [];
      const cells = [...ensureArray(tr.td), ...ensureArray(tr.th)];

      for (const cell of cells) {
        const text = typeof cell === "string" ? cell : getTextContent(cell);
        row.push({
          content: [
            {
              type: "para",
              content: [{ type: "text", text: text.trim() }],
              style: "Normal",
            },
          ],
          colspan: 1,
          rowspan: 1,
        });
      }

      if (row.length > 0) {
        rows.push(row);
      }
    }

    return rows;
  }

  parseColWidths(colWidths) {
    if (!colWidths) return null;

    return colWidths.split(",").map((w) => {
      w = w.trim();
      if (w === "*" || w === "auto") return "auto";
      if (w.endsWith("%")) return w;
      return toPoints(w);
    });
  }

  parseList(element, bulletType) {
    const attrs = element.$ || {};
    const items = [];

    const liElements = ensureArray(element.li);
    for (const li of liElements) {
      const liAttrs = li.$ || {};
      let content = this.parseFlowablesFromElement(li);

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
