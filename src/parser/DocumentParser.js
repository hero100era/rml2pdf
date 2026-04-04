import { parseStringPromise } from "xml2js";
import { TemplateParser } from "./TemplateParser.js";
import { StyleParser } from "./StyleParser.js";
import { StoryParser } from "./StoryParser.js";
import { parsePageSize } from "../utils/units.js";
import { cmykToHex } from "../utils/colors.js";
import { DEFAULT_MARGIN } from "../utils/constants.js";
/**
 * Main document parser - coordinates parsing of all sections
 */
export class DocumentParser {
    constructor(options = {}) {
        this.options = options;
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
            throw new Error(`XML Parsing Error: ${error.message}`);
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
            this.parseDocinit(docElement.docinit, doc);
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

    /**
     * Parse docinit section for metadata and font registration
     */
    parseDocinit(docinit, doc) {
        const initAttrs = docinit.$ || {};

        // Parse metadata attributes - only include defined values to avoid PDFKit errors
        const info = {};
        if (initAttrs.title) info.Title = initAttrs.title;
        if (initAttrs.author) info.Author = initAttrs.author;
        if (initAttrs.subject) info.Subject = initAttrs.subject;
        if (initAttrs.keywords) info.Keywords = initAttrs.keywords;
        if (initAttrs.creator) info.Creator = initAttrs.creator;
        if (initAttrs.producer) info.Producer = initAttrs.producer;
        info.CreationDate = initAttrs.creationDate
            ? new Date(initAttrs.creationDate)
            : new Date();
        doc.info = info;

        // Parse child elements for font registration and other setup
        if (docinit.$$) {
            const handlers = {
                registerTTFont: (attrs) => {
                    if (attrs.faceName && attrs.fileName) {
                        doc.fontRegistrations.push({
                            type: "ttf",
                            faceName: attrs.faceName,
                            fileName: attrs.fileName,
                        });
                    }
                },
                registerFontFamily: (attrs) => {
                    if (attrs.name) {
                        doc.fontRegistrations.push({
                            type: "family",
                            name: attrs.name,
                            normal: attrs.normal,
                            bold: attrs.bold,
                            italic: attrs.italic,
                            boldItalic: attrs.boldItalic,
                        });
                    }
                },
                registerType1Face: (attrs) => {
                    doc.fontRegistrations.push({
                        type: "type1face",
                        afmFile: attrs.afmFile,
                        pfbFile: attrs.pfbFile,
                    });
                },
                registerFont: (attrs) => {
                    doc.fontRegistrations.push({
                        type: "font",
                        name: attrs.name,
                        faceName: attrs.faceName,
                        encName: attrs.encName,
                    });
                },
                registerCidFont: (attrs) => {
                    doc.fontRegistrations.push({
                        type: "cid",
                        faceName: attrs.faceName,
                    });
                },
                addMapping: (attrs) => {
                    doc.fontMappings.push({
                        faceName: attrs.faceName,
                        bold: parseInt(attrs.bold || "0", 10),
                        italic: parseInt(attrs.italic || "0", 10),
                        psName: attrs.psName,
                    });
                },
                color: (attrs) => {
                    const colorName = attrs.id || attrs.name;
                    if (colorName) {
                        let colorValue = null;
                        if (attrs.value) {
                            colorValue = attrs.value;
                        } else if (attrs.RGB) {
                            const rgbParts = attrs.RGB.split(",").map((s) =>
                                parseFloat(s.trim()),
                            );
                            if (
                                rgbParts.length >= 3 &&
                                rgbParts.every((n) => !isNaN(n))
                            ) {
                                const isNormalized = rgbParts.every(
                                    (n) => n >= 0 && n <= 1,
                                );
                                const r = Math.round(
                                    isNormalized
                                        ? rgbParts[0] * 255
                                        : rgbParts[0],
                                );
                                const g = Math.round(
                                    isNormalized
                                        ? rgbParts[1] * 255
                                        : rgbParts[1],
                                );
                                const b = Math.round(
                                    isNormalized
                                        ? rgbParts[2] * 255
                                        : rgbParts[2],
                                );
                                colorValue = `rgb(${r}, ${g}, ${b})`;
                            }
                        } else if (attrs.CMYK) {
                            const cmykParts = attrs.CMYK.split(",").map((s) =>
                                parseFloat(s.trim()),
                            );
                            if (
                                cmykParts.length >= 4 &&
                                cmykParts.every((n) => !isNaN(n))
                            ) {
                                colorValue = cmykToHex(
                                    cmykParts[0],
                                    cmykParts[1],
                                    cmykParts[2],
                                    cmykParts[3],
                                );
                            }
                        }
                        if (colorValue) {
                            doc.colors[colorName] = colorValue;
                        }
                    }
                },
            };

            for (const child of docinit.$$) {
                const tagName = child["#name"];
                const handler = handlers[tagName];
                if (handler) {
                    handler(child.$ || {});
                }
            }
        }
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
