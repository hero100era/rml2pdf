import { ensureArray, parseBool, getTextContent } from "../utils/helpers.js";
import { toPoints } from "../utils/units.js";
import { RichTextParser } from "./RichTextParser.js";
import { GraphicsParser } from "./GraphicsParser.js";

/**
 * Parse story section (main document content)
 */
export class StoryParser {
  constructor(options = {}) {
    this.options = options;
    this.richTextParser = new RichTextParser(options);
    this.graphicsParser = new GraphicsParser(options);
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
    const attrs = element.$ || {};

    switch (type) {
      case "para":
        return this.parsePara(element);

      case "spacer":
        return {
          type: "spacer",
          length: toPoints(attrs.length || attrs.height || 12),
          width: attrs.width ? toPoints(attrs.width) : null,
        };

      case "blockTable":
        return this.parseTable(element);

      case "image":
      case "img":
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

      case "illustration":
        // Illustration is a flowable container for graphics
        return this.parseIllustration(element);

      case "hr":
        return {
          type: "hr",
          width: attrs.width || "100%",
          thickness: toPoints(attrs.thickness || 1),
          color: attrs.color || "black",
          spaceBefore: toPoints(attrs.spaceBefore || 6),
          spaceAfter: toPoints(attrs.spaceAfter || 6),
          align: attrs.align || "center",
          dash: attrs.dash,
        };

      case "nextPage":
      case "pageBreak":
        return { type: "pageBreak" };

      case "nextFrame":
        return {
          type: "frameBreak",
          name: attrs.name || attrs.ix, // Support named frame targeting
        };

      case "frameBreak":
        return { type: "frameBreak" };

      case "setNextFrame":
        return {
          type: "setNextFrame",
          name: attrs.name || attrs.ix,
        };

      case "setNextTemplate":
        return { type: "setNextTemplate", name: attrs.name };

      case "condPageBreak":
        return {
          type: "condPageBreak",
          height: toPoints(attrs.height || 72),
        };

      case "keepTogether":
        return {
          type: "keepTogether",
          children: this.parseFlowablesFromElement(element),
        };

      case "keepInFrame":
        return {
          type: "keepInFrame",
          maxWidth: attrs.maxWidth ? toPoints(attrs.maxWidth) : null,
          maxHeight: attrs.maxHeight ? toPoints(attrs.maxHeight) : null,
          mode: attrs.mode || attrs.onOverflow || "shrink",
          frame: attrs.frame, // Target specific frame
          mergeSpace: parseBool(attrs.mergeSpace, false),
          id: attrs.id || attrs.name,
          children: this.parseFlowablesFromElement(element),
        };

      case "pre":
      case "xpre":
        return {
          type: "pre",
          text: this.getPreformattedText(element),
          style: attrs.style || "Code",
          fontName: attrs.fontName,
          fontSize: attrs.fontSize ? toPoints(attrs.fontSize) : null,
          dedent: parseBool(attrs.dedent, true),
        };

      case "ul":
        return this.parseList(element, "bullet");

      case "ol":
        return this.parseList(element, "ordered");

      case "title":
        return this.parsePara({
          ...element,
          $: { ...attrs, style: attrs.style || "Title" },
        });

      case "h1":
        return this.parsePara({
          ...element,
          $: { ...attrs, style: attrs.style || "Heading1" },
        });

      case "h2":
        return this.parsePara({
          ...element,
          $: { ...attrs, style: attrs.style || "Heading2" },
        });

      case "h3":
      case "h4":
      case "h5":
      case "h6":
        return this.parsePara({
          ...element,
          $: { ...attrs, style: attrs.style || "Heading3" },
        });

      case "indent":
        return {
          type: "indent",
          left: toPoints(attrs.left || 0),
          right: toPoints(attrs.right || 0),
          children: this.parseFlowablesFromElement(element),
        };

      case "fixedSize":
        return {
          type: "fixedSize",
          width: attrs.width ? toPoints(attrs.width) : null,
          height: attrs.height ? toPoints(attrs.height) : null,
          children: this.parseFlowablesFromElement(element),
        };

      case "imageAndFlowables":
        return {
          type: "imageAndFlowables",
          imageName: attrs.imageName,
          imageWidth: attrs.imageWidth ? toPoints(attrs.imageWidth) : null,
          imageHeight: attrs.imageHeight ? toPoints(attrs.imageHeight) : null,
          imageSide: attrs.imageSide || "left",
          imagePadding: {
            left: toPoints(attrs.imageLeftPadding || 0),
            right: toPoints(attrs.imageRightPadding || 0),
            top: toPoints(attrs.imageTopPadding || 0),
            bottom: toPoints(attrs.imageBottomPadding || 0),
          },
          children: this.parseFlowablesFromElement(element),
        };

      case "namedString":
        return {
          type: "namedString",
          id: attrs.id,
          value: getTextContent(element) || attrs.value || "",
        };

      case "alias":
        return {
          type: "alias",
          id: attrs.id,
          value: attrs.value || "",
        };

      case "bookmark":
        return {
          type: "bookmark",
          title: attrs.title || attrs.name || "Untitled",
          level: parseInt(attrs.level || "0", 10),
          closed: parseBool(attrs.closed),
        };

      case "barCode":
        return {
          type: "barCode",
          code: attrs.code || attrs.value || getTextContent(element).trim(),
          symbol: attrs.type || "code128", // stored as symbol to avoid overwriting type
          x: attrs.x ? toPoints(attrs.x) : null,
          y: attrs.y ? toPoints(attrs.y) : null,
          width: attrs.width ? toPoints(attrs.width) : null,
          height: attrs.height ? toPoints(attrs.height) : null,
          barWidth: attrs.barWidth ? toPoints(attrs.barWidth) : null,
          barHeight: attrs.barHeight ? toPoints(attrs.barHeight) : null,
          text: parseBool(attrs.text, true), // show text by default
          scale: parseFloat(attrs.scale || 1),
          rotate: parseFloat(attrs.rotate || 0),
          align: attrs.align || "center",
        };

      case "bookmarkPage":
        return {
          type: "bookmarkPage",
          name: attrs.name || attrs.key,
          fit: attrs.fit || "XYZ",
          top: attrs.top ? toPoints(attrs.top) : null,
          bottom: attrs.bottom ? toPoints(attrs.bottom) : null,
          left: attrs.left ? toPoints(attrs.left) : null,
          right: attrs.right ? toPoints(attrs.right) : null,
          zoom: attrs.zoom ? parseFloat(attrs.zoom) : null,
        };

      case "outlineAdd":
        let title = getTextContent(element) || attrs.title || "Untitled";
        // Sanitize title to remove potential artifacts
        if (typeof title === "string") {
          title = title.trim();
        }
        return {
          type: "outlineAdd",
          title,
          key: attrs.key,
          level: parseInt(attrs.level || "0", 10),
          closed: parseBool(attrs.closed, false),
        };

      case "link":
        return {
          type: "link",
          destination: attrs.destination,
          url: attrs.url || attrs.href,
          boxStrokeWidth: attrs.boxStrokeWidth
            ? toPoints(attrs.boxStrokeWidth)
            : null,
          boxStrokeColor: attrs.boxStrokeColor,
          boxStrokeDashArray: attrs.boxStrokeDashArray,
          children: this.parseFlowablesFromElement(element),
        };

      case "pto":
        // Page Turn Over container
        return {
          type: "pto",
          header: this.parsePTOSection(element, "pto_header"),
          trailer: this.parsePTOSection(element, "pto_trailer"),
          children: this.parseFlowablesFromElement(element),
        };

      case "topPadder":
        return {
          type: "topPadder",
          children: this.parseFlowablesFromElement(element),
        };

      default:
        return null;
    }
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
