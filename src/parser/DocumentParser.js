import { parseStringPromise } from "xml2js";
import { TemplateParser } from "./TemplateParser.js";
import { StyleParser } from "./StyleParser.js";
import { StoryParser } from "./StoryParser.js";
import { parsePageSize } from "../utils/units.js";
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
    const xml = await parseStringPromise(rmlString, {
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

    const docElement = xml.document;
    if (!docElement) {
      throw new Error("Invalid RML: missing <document> root element");
    }

    return this.parseDocument(docElement);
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
          printing: encAttrs.canPrint !== "0" && encAttrs.canPrint !== "false",
          modifying:
            encAttrs.canModify !== "0" && encAttrs.canModify !== "false",
          copying: encAttrs.canCopy !== "0" && encAttrs.canCopy !== "false",
          annotating:
            encAttrs.canAnnotate !== "0" && encAttrs.canAnnotate !== "false",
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
      doc.colors = styleResult.colors;
      doc.fonts = styleResult.fonts;
      doc.aliases = styleResult.aliases;
    } else {
      doc.styles = this.styleParser.getDefaultStyles();
    }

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
      for (const child of docinit.$$) {
        const tagName = child["#name"];
        const childAttrs = child.$ || {};

        switch (tagName) {
          case "registerTTFont":
            if (childAttrs.faceName && childAttrs.fileName) {
              doc.fontRegistrations.push({
                type: "ttf",
                faceName: childAttrs.faceName,
                fileName: childAttrs.fileName,
              });
            }
            break;

          case "registerFontFamily":
            if (childAttrs.name) {
              doc.fontRegistrations.push({
                type: "family",
                name: childAttrs.name,
                normal: childAttrs.normal,
                bold: childAttrs.bold,
                italic: childAttrs.italic,
                boldItalic: childAttrs.boldItalic,
              });
            }
            break;

          case "registerType1Face":
            doc.fontRegistrations.push({
              type: "type1face",
              afmFile: childAttrs.afmFile,
              pfbFile: childAttrs.pfbFile,
            });
            break;

          case "registerFont":
            doc.fontRegistrations.push({
              type: "font",
              name: childAttrs.name,
              faceName: childAttrs.faceName,
              encName: childAttrs.encName,
            });
            break;

          case "registerCidFont":
            doc.fontRegistrations.push({
              type: "cid",
              faceName: childAttrs.faceName,
            });
            break;

          case "addMapping":
            doc.fontMappings.push({
              faceName: childAttrs.faceName,
              bold: parseInt(childAttrs.bold || "0", 10),
              italic: parseInt(childAttrs.italic || "0", 10),
              psName: childAttrs.psName,
            });
            break;

          case "color":
            const colorName = childAttrs.id || childAttrs.name;
            if (colorName) {
              doc.colors[colorName] =
                childAttrs.value ||
                (childAttrs.RGB ? `rgb(${childAttrs.RGB})` : null) ||
                (childAttrs.CMYK ? `cmyk(${childAttrs.CMYK})` : null);
            }
            break;
        }
      }
    }
  }

  createDefaultTemplate(doc) {
    const [width, height] = doc.pageSize;
    doc.templates.default = {
      id: "default",
      pageSize: doc.pageSize,
      rotation: 0,
      frames: [
        {
          id: "default",
          x: 72,
          y: 72,
          width: width - 144,
          height: height - 144,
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
