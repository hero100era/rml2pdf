import { ensureArray, getAttr, getTextContent } from "../utils/helpers.js";

/**
 * Parser for rich text content (within paragraphs)
 */
export class RichTextParser {
  /**
   * Parse rich text content into structured segments
   */
  parse(content) {
    if (!content) return [];

    // If it's a string, return as text segment
    if (typeof content === "string")
      return [{ type: "text", text: content }];

    // If it's an object (but not an array) and has children order ($$) or text fields,
    // and it doesn't look like a rich text tag itself (no #name or #name is unknown),
    // then treat it as a container and parse its children.
    if (typeof content === "object" && !Array.isArray(content) && content["#name"] === undefined) {
      if (content.$$) return this.parse(content.$$);
      if (content._text || content._) return [{ type: "text", text: content._text || content._ }];
    }

    const segments = [];
    const children = Array.isArray(content) ? content : [content];

    for (const child of children) {
      if (typeof child === "string") {
        segments.push({ type: "text", text: child });
      } else if (typeof child === "object" && child !== null) {
        const type = child["#name"];
        const attrs = child.$ || {};
        const childContent = child.$$ || child._text || child._;

        switch (type) {
          case "b":
          case "bold":
          case "strong":
            segments.push({
              type: "bold",
              content: this.parse(childContent),
            });
            break;

          case "i":
          case "italic":
          case "em":
            segments.push({
              type: "italic",
              content: this.parse(childContent),
            });
            break;

          case "u":
          case "underline":
            segments.push({
              type: "underline",
              content: this.parse(childContent),
            });
            break;

          case "font":
            segments.push({
              type: "font",
              face: attrs.face || attrs.name,
              size: attrs.size,
              color: attrs.color,
              content: this.parse(childContent),
            });
            break;

          case "span":
            segments.push({
              type: "span",
              style: attrs.style,
              color: attrs.color,
              backColor: attrs.backColor || attrs.background,
              content: this.parse(childContent),
            });
            break;

          case "br":
            segments.push({ type: "lineBreak" });
            break;

          case "link":
          case "a":
            segments.push({
              type: "link",
              url: attrs.destination || attrs.href || attrs.url,
              content: this.parse(childContent),
            });
            break;

          case "pageNumber":
            segments.push({ type: "pageNumber" });
            break;

          case "pageCount":
            segments.push({ type: "pageCount" });
            break;

          case "sub":
          case "subscript":
            segments.push({
              type: "subscript",
              content: this.parse(childContent),
            });
            break;

          case "sup":
          case "super":
          case "superscript":
            segments.push({
              type: "superscript",
              content: this.parse(childContent),
            });
            break;

          case "strike":
            segments.push({
              type: "strike",
              content: this.parse(childContent),
            });
            break;

          case "color":
            segments.push({
              type: "color",
              value: attrs.value || attrs.rgb,
              content: this.parse(childContent),
            });
            break;

          case "greek":
            segments.push({
              type: "greek",
              content: this.parse(childContent),
            });
            break;

          case "code":
          case "tt":
            segments.push({
              type: "font",
              face: "Courier",
              content: this.parse(childContent),
            });
            break;

          case "seq":
            segments.push({
              type: "seq",
              id: attrs.id || attrs.name,
              template: attrs.template,
            });
            break;

          case "seqDefault":
            segments.push({
              type: "seqDefault",
              id: attrs.id || attrs.name,
            });
            break;

          case "seqReset":
            segments.push({
              type: "seqReset",
              id: attrs.id || attrs.name,
              base: attrs.base,
            });
            break;

          case "onDraw":
            segments.push({
              type: "onDraw",
              name: attrs.name,
              label: attrs.label,
              content: this.parse(childContent),
            });
            break;

          default:
            // Fallback: treat as plain text or ignore if truly unknown
            const text = getTextContent(child);
            if (text) {
              segments.push({ type: "text", text: text });
            }
            break;
        }
      }
    }

    return segments;
  }
}
