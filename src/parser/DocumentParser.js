import { parseStringPromise } from "xml2js";
import { DocInitParser } from "./DocInitParser.js";
import { TemplateParser } from "./TemplateParser.js";
import { StyleParser } from "./StyleParser.js";
import { StoryParser } from "./StoryParser.js";
import { parsePageSize } from "../utils/units.js";
import { DEFAULT_MARGIN } from "../utils/constants.js";
/**
 * Main document parser - coordinates parsing of all sections
 */
export class DocumentParser {
    constructor(options = {}) {
        this.options = options;
        this.docInitParser = new DocInitParser(options);
        this.templateParser = new TemplateParser(options);
        this.styleParser = new StyleParser(options);
        this.storyParser = new StoryParser(options);
    }

    async parse(rmlString) {
        // Parse XML
        let xml;
        try {
            xml = await parseStringPromise(rmlString, {
                explicitArray: false,
                mergeAttrs: false,
                explicitCharkey: true,
                charkey: "_text",
                trim: false,
                normalize: false,
                preserveChildrenOrder: true,
                explicitChildren: true,
                childkey: "$$",
                charsAsChildren: true,
            });
        } catch (error) {
            throw new Error(`XML Parsing Error: ${error.message}`, { cause: error });
        }

        const docElement = xml.document;
        if (!docElement) {
            throw new Error("Invalid RML: missing <document> root element");
        }

        const doc = this.parseDocument(docElement);
        this.validateDocument(doc);
        return doc;
    }

    validateDocument(doc) {
        if (!doc.templates || Object.keys(doc.templates).length === 0) {
            throw new Error("Invalid RML: missing or empty <template> section");
        }
        if (!doc.story || doc.story.length === 0) {
            throw new Error("Invalid RML: missing or empty <story> section");
        }
        if (!doc.defaultTemplate || !doc.templates[doc.defaultTemplate]) {
            throw new Error(
                `Invalid RML: default template "${doc.defaultTemplate}" not found`,
            );
        }
    }

    parseDocument(docElement) {
        const attrs = docElement.$ || {};

        // Default page size
        const defaultPageSize = parsePageSize(
            attrs.pageSize || attrs.pagesize || "A4",
        );

        const doc = {
            filename: attrs.filename || "output.pdf",
            pageSize: defaultPageSize,
            templates: {},
            defaultTemplate: null,
            styles: {},
            tableStyles: {},
            listStyles: {},
            boxStyles: {},
            colors: {},
            fonts: {},
            fontRegistrations: [], // New: for TTFont and font family registrations
            fontMappings: [], // New: for addMapping entries
            aliases: {},
            story: [],
            storyOptions: {}, // New: for firstPageTemplate and other story attributes
            info: {},
            encryption: null,
        };

        // Parse docinit (metadata and font registration)
        if (docElement.docinit) {
            this.docInitParser.parse(docElement.docinit, doc);
        }

        // Parse encrypt (security)
        if (docElement.encrypt) {
            const encAttrs = docElement.encrypt.$ || {};
            doc.encryption = {
                userPassword: encAttrs.userPassword,
                ownerPassword: encAttrs.ownerPassword,
                permissions: {
                    printing:
                        encAttrs.canPrint !== "0" &&
                        encAttrs.canPrint !== "false",
                    modifying:
                        encAttrs.canModify !== "0" &&
                        encAttrs.canModify !== "false",
                    copying:
                        encAttrs.canCopy !== "0" &&
                        encAttrs.canCopy !== "false",
                    annotating:
                        encAttrs.canAnnotate !== "0" &&
                        encAttrs.canAnnotate !== "false",
                },
            };
        }

        // Parse template section
        if (docElement.template) {
            const templateResult = this.templateParser.parse(
                docElement.template,
                defaultPageSize,
            );
            doc.templates = templateResult.templates;
            doc.defaultTemplate = templateResult.defaultTemplate;
        } else {
            // Create default template
            this.createDefaultTemplate(doc);
        }

        // Parse stylesheet section
        if (docElement.stylesheet) {
            const styleResult = this.styleParser.parse(docElement.stylesheet);
            doc.styles = styleResult.styles;
            doc.tableStyles = styleResult.tableStyles;
            doc.listStyles = styleResult.listStyles;
            doc.boxStyles = styleResult.boxStyles;
            // Merge colors: docinit colors first, then stylesheet colors can override
            doc.colors = { ...doc.colors, ...styleResult.colors };
            doc.fonts = styleResult.fonts;
            if (styleResult.fontRegistrations) {
                doc.fontRegistrations.push(...styleResult.fontRegistrations);
            }
            doc.aliases = styleResult.aliases;
        } else {
            doc.styles = this.styleParser.getDefaultStyles();
        }

        this.storyParser.setStyleContext({
            styles: doc.styles,
            listStyles: doc.listStyles,
            aliases: doc.aliases,
        });

        // Parse story section
        if (docElement.story) {
            // Extract story-level attributes
            const storyAttrs = docElement.story.$ || {};
            doc.storyOptions = {
                firstPageTemplate: storyAttrs.firstPageTemplate,
            };
            doc.story = this.storyParser.parse(docElement.story);
        }

        return doc;
    }
    createDefaultTemplate(doc) {
        const [width, height] = doc.pageSize;
        const margin = DEFAULT_MARGIN;
        doc.templates.default = {
            id: "default",
            pageSize: doc.pageSize,
            rotation: 0,
            frames: [
                {
                    id: "default",
                    x: margin,
                    y: margin,
                    width: width - margin * 2,
                    height: height - margin * 2,
                    leftPadding: 0,
                    rightPadding: 0,
                    topPadding: 0,
                    bottomPadding: 0,
                    showBoundary: false,
                },
            ],
            pageGraphics: [],
        };
        doc.defaultTemplate = "default";
    }
}
