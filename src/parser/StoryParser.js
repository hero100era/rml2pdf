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

        const elements = [];

        // Use ordered children if available
        if (storyElement.$$) {
            for (const child of storyElement.$$) {
                const tagName = child["#name"];
                if (tagName && tagName !== "__text__") {
                    const parsed = this.parseFlowable(tagName, child);
                    if (parsed) {
                        elements.push(
                            ...(Array.isArray(parsed) ? parsed : [parsed]),
                        );
                    } else {
                        this._warnUnsupportedFlowable(tagName);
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
        if (parent?.$$) {
            for (const child of parent.$$) {
                const tagName = child["#name"];
                if (tagName && tagName !== "__text__") {
                    const parsed = this.parseFlowable(tagName, child);
                    if (parsed) {
                        elements.push(
                            ...(Array.isArray(parsed) ? parsed : [parsed]),
                        );
                    } else {
                        this._warnUnsupportedFlowable(tagName);
                    }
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
