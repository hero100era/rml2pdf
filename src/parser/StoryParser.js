import { ensureArray } from "../utils/helpers.js";
import { RichTextParser } from "./RichTextParser.js";
import { GraphicsParser } from "./GraphicsParser.js";
import { FlowableParserRegistry } from "./FlowableParserRegistry.js";
import { getDiagnostics } from "../runtime/Diagnostics.js";

/**
 * Parse story section (main document content)
 */
export class StoryParser {
    constructor(options = {}) {
        this.options = options;
        this.richTextParser = new RichTextParser(options);
        this.graphicsParser = new GraphicsParser(options);
        this.graphicsParser.setStoryParser(this);
        this.parserRegistry = new FlowableParserRegistry(this, options);
        this._warnedUnsupportedFlowables = new Set();
        this.diagnostics = getDiagnostics(options);
        this.styleContext = {
            styles: {},
            listStyles: {},
            aliases: {},
        };
    }

    setStyleContext(styleContext = {}) {
        this.styleContext = {
            styles: styleContext.styles || {},
            listStyles: styleContext.listStyles || {},
            aliases: styleContext.aliases || {},
        };
    }

    parse(storyElement) {
        if (!storyElement) return [];
        return this.parseFlowablesFromElement(storyElement);
    }

    parseFlowablesFromElement(parent) {
        const elements = [];

        const orderedChildren = this._getOrderedFlowableChildren(parent);
        if (orderedChildren) {
            for (const [tagName, child] of orderedChildren) {
                const parsed = this.parseFlowable(tagName, child);
                if (parsed) {
                    elements.push(...(Array.isArray(parsed) ? parsed : [parsed]));
                } else {
                    this._warnUnsupportedFlowable(tagName);
                }
            }
            return elements;
        }

        const flowableTypes = this.parserRegistry.getSupportedTypes();

        for (const type of flowableTypes) {
            if (parent[type]) {
                for (const item of ensureArray(parent[type])) {
                    const parsed = this.parseFlowable(type, item);
                    if (parsed) {
                        elements.push(
                            ...(Array.isArray(parsed) ? parsed : [parsed]),
                        );
                    }
                }
            }
        }

        return elements;
    }

    _getOrderedFlowableChildren(parent) {
        if (!parent?.$$) {
            return null;
        }

        return parent.$$
            .filter((child) => child["#name"] && child["#name"] !== "__text__")
            .map((child) => [child["#name"], child]);
    }

    parseFlowable(type, element) {
        return this.parserRegistry.parse(type, element);
    }

    _warnUnsupportedFlowable(tagName) {
        if (this._warnedUnsupportedFlowables.has(tagName)) {
            return;
        }
        this._warnedUnsupportedFlowables.add(tagName);
        const message = `[StoryParser] Warning: story flowable <${tagName}> is not supported by this parser and will be ignored.`;
        if (this.diagnostics?.warn) {
            this.diagnostics.warn(message);
            return;
        }
        console.warn(message);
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
