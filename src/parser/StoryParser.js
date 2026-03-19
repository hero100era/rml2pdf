import { ensureArray } from "../utils/helpers.js";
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
}
