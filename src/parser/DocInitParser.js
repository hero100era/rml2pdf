import { cmykToHex } from "../utils/colors.js";

function parseCommaSeparatedNumbers(value, minimumLength) {
    if (!value) {
        return null;
    }

    const parts = value.split(",").map((part) => parseFloat(part.trim()));
    if (parts.length < minimumLength || parts.some((part) => Number.isNaN(part))) {
        return null;
    }

    return parts;
}

/**
 * Parses <docinit> metadata, font registrations, mappings, and colors.
 */
export class DocInitParser {
    constructor() {
        this.handlers = new Map([
            ["registerTTFont", (attrs, doc) => this.registerTTFont(attrs, doc)],
            ["registerFontFamily", (attrs, doc) => this.registerFontFamily(attrs, doc)],
            ["registerType1Face", (attrs, doc) => this.registerType1Face(attrs, doc)],
            ["registerFont", (attrs, doc) => this.registerFont(attrs, doc)],
            ["registerCidFont", (attrs, doc) => this.registerCidFont(attrs, doc)],
            ["addMapping", (attrs, doc) => this.addMapping(attrs, doc)],
            ["color", (attrs, doc) => this.registerColor(attrs, doc)],
        ]);
    }

    parse(docinit, doc) {
        this.applyMetadata(docinit?.$ || {}, doc);

        for (const child of docinit?.$$ || []) {
            const handler = this.handlers.get(child["#name"]);
            if (handler) {
                handler(child.$ || {}, doc);
            }
        }
    }

    applyMetadata(attrs, doc) {
        const info = {};
        if (attrs.title) info.Title = attrs.title;
        if (attrs.author) info.Author = attrs.author;
        if (attrs.subject) info.Subject = attrs.subject;
        if (attrs.keywords) info.Keywords = attrs.keywords;
        if (attrs.creator) info.Creator = attrs.creator;
        if (attrs.producer) info.Producer = attrs.producer;
        info.CreationDate = attrs.creationDate
            ? new Date(attrs.creationDate)
            : new Date();
        doc.info = info;
    }

    registerTTFont(attrs, doc) {
        if (attrs.faceName && attrs.fileName) {
            doc.fontRegistrations.push({
                type: "ttf",
                faceName: attrs.faceName,
                fileName: attrs.fileName,
            });
        }
    }

    registerFontFamily(attrs, doc) {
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
    }

    registerType1Face(attrs, doc) {
        doc.fontRegistrations.push({
            type: "type1face",
            afmFile: attrs.afmFile,
            pfbFile: attrs.pfbFile,
        });
    }

    registerFont(attrs, doc) {
        doc.fontRegistrations.push({
            type: "font",
            name: attrs.name,
            faceName: attrs.faceName,
            encName: attrs.encName,
        });
    }

    registerCidFont(attrs, doc) {
        doc.fontRegistrations.push({
            type: "cid",
            faceName: attrs.faceName,
        });
    }

    addMapping(attrs, doc) {
        doc.fontMappings.push({
            faceName: attrs.faceName,
            bold: parseInt(attrs.bold || "0", 10),
            italic: parseInt(attrs.italic || "0", 10),
            psName: attrs.psName,
        });
    }

    registerColor(attrs, doc) {
        const colorName = attrs.id || attrs.name;
        if (!colorName) {
            return;
        }

        const colorValue = this.parseColorValue(attrs);
        if (colorValue) {
            doc.colors[colorName] = colorValue;
        }
    }

    parseColorValue(attrs) {
        if (attrs.value) {
            return attrs.value;
        }

        if (attrs.RGB) {
            const rgbParts = parseCommaSeparatedNumbers(attrs.RGB, 3);
            if (!rgbParts) {
                return null;
            }

            const isNormalized = rgbParts.every((part) => part >= 0 && part <= 1);
            const [r, g, b] = rgbParts.map((part) =>
                Math.round(isNormalized ? part * 255 : part),
            );
            return `rgb(${r}, ${g}, ${b})`;
        }

        if (attrs.CMYK) {
            const cmykParts = parseCommaSeparatedNumbers(attrs.CMYK, 4);
            if (!cmykParts) {
                return null;
            }

            return cmykToHex(
                cmykParts[0],
                cmykParts[1],
                cmykParts[2],
                cmykParts[3],
            );
        }

        return null;
    }
}
