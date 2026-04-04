import { ensureArray, parseBool, getTextContent } from "../utils/helpers.js";
import { toPoints } from "../utils/units.js";
import { cmykToHex } from "../utils/colors.js";

/**
 * Parse stylesheet section
 */
export class StyleParser {
    constructor(options = {}) {
        this.options = options;
    }

    getDefaultStyles() {
        return {
            Normal: {
                fontName: "Helvetica",
                fontSize: 10,
                leading: 12,
                alignment: "left",
                textColor: "black",
                spaceBefore: 0,
                spaceAfter: 0,
                leftIndent: 0,
                rightIndent: 0,
                firstLineIndent: 0,
            },
            Heading1: {
                parent: "Normal",
                fontName: "Helvetica-Bold",
                fontSize: 18,
                leading: 22,
                spaceBefore: 12,
                spaceAfter: 6,
            },
            Heading2: {
                parent: "Normal",
                fontName: "Helvetica-Bold",
                fontSize: 14,
                leading: 18,
                spaceBefore: 10,
                spaceAfter: 4,
            },
            Heading3: {
                parent: "Normal",
                fontName: "Helvetica-Bold",
                fontSize: 12,
                leading: 15,
                spaceBefore: 8,
                spaceAfter: 4,
            },
            Heading4: {
                parent: "Normal",
                fontName: "Helvetica-Bold",
                fontSize: 11,
                leading: 14,
                spaceBefore: 6,
                spaceAfter: 3,
            },
            Heading5: {
                parent: "Normal",
                fontName: "Helvetica-Bold",
                fontSize: 10,
                leading: 13,
                spaceBefore: 5,
                spaceAfter: 2,
            },
            Heading6: {
                parent: "Normal",
                fontName: "Helvetica-Bold",
                fontSize: 9,
                leading: 12,
                spaceBefore: 4,
                spaceAfter: 2,
            },
            Title: {
                parent: "Normal",
                fontName: "Helvetica-Bold",
                fontSize: 24,
                leading: 28,
                alignment: "center",
                spaceAfter: 12,
            },
            Code: {
                parent: "Normal",
                fontName: "Courier",
                fontSize: 9,
                leading: 11,
                backColor: "#f5f5f5",
            },
            Bullet: {
                parent: "Normal",
                leftIndent: 18,
                bulletIndent: 0,
            },
        };
    }

    parse(stylesheetElement) {
        const result = {
            styles: this.getDefaultStyles(),
            tableStyles: {},
            listStyles: {},
            boxStyles: {},
            colors: {},
            fonts: {},
            fontRegistrations: [],
            aliases: {},
        };

        if (!stylesheetElement) return result;

        // Parse initialize section
        if (stylesheetElement.initialize) {
            this.parseInitialize(stylesheetElement.initialize, result);
        }

        // Parse colors
        if (stylesheetElement.color) {
            for (const color of ensureArray(stylesheetElement.color)) {
                this.parseColorDef(color, result);
            }
        }

        // Parse fonts
        if (stylesheetElement.registerFont) {
            for (const font of ensureArray(stylesheetElement.registerFont)) {
                this.parseFont(font, result);
            }
        }

        if (stylesheetElement.registerFontFamily) {
            for (const family of ensureArray(
                stylesheetElement.registerFontFamily,
            )) {
                this.parseFontFamily(family, result);
            }
        }

        // Parse paragraph styles
        if (stylesheetElement.paraStyle) {
            for (const style of ensureArray(stylesheetElement.paraStyle)) {
                this.parseParaStyle(style, result);
            }
        }

        // Parse block table styles
        if (stylesheetElement.blockTableStyle) {
            for (const style of ensureArray(
                stylesheetElement.blockTableStyle,
            )) {
                this.parseTableStyle(style, result);
            }
        }

        // Parse list styles
        if (stylesheetElement.listStyle) {
            for (const style of ensureArray(stylesheetElement.listStyle)) {
                this.parseListStyle(style, result);
            }
        }

        // Parse box styles
        if (stylesheetElement.boxStyle) {
            for (const style of ensureArray(stylesheetElement.boxStyle)) {
                this.parseBoxStyle(style, result);
            }
        }

        return result;
    }

    parseBoxStyle(styleElement, result) {
        const attrs = styleElement.$ || styleElement;
        const name = attrs.name;
        if (!name) return;

        const style = {};

        if (attrs.parent) style.parent = attrs.parent;
        if (attrs.fontName) style.fontName = attrs.fontName;
        if (attrs.fontSize) style.fontSize = toPoints(attrs.fontSize);
        if (attrs.leading) style.leading = toPoints(attrs.leading);
        if (attrs.alignment) style.alignment = attrs.alignment.toLowerCase();
        if (attrs.textColor) style.textColor = attrs.textColor;
        if (attrs.backColor) style.backColor = attrs.backColor;
        if (attrs.strokeColor) style.strokeColor = attrs.strokeColor;
        if (attrs.strokeWidth) style.strokeWidth = toPoints(attrs.strokeWidth);

        if (!result.boxStyles) result.boxStyles = {};
        result.boxStyles[name] = style;
    }

    parseInitialize(initElement, result) {
        if (initElement.alias) {
            for (const alias of ensureArray(initElement.alias)) {
                const attrs = alias.$ || alias;
                if (attrs.id) {
                    result.aliases[attrs.id] = attrs.value || "";
                }
            }
        }

        if (initElement.name) {
            for (const name of ensureArray(initElement.name)) {
                const attrs = name.$ || name;
                if (attrs.id) {
                    result.aliases[attrs.id] =
                        attrs.value || getTextContent(name) || "";
                }
            }
        }
    }

    parseColorDef(colorElement, result) {
        const attrs = colorElement.$ || colorElement;
        if (!attrs.id) return;

        let colorValue;
        if (attrs.RGB) {
            const rgbParts = attrs.RGB.split(",").map((s) =>
                parseFloat(s.trim()),
            );
            if (rgbParts.length >= 3 && rgbParts.every((n) => !isNaN(n))) {
                const isNormalized = rgbParts.every((n) => n >= 0 && n <= 1);
                const r = Math.round(
                    isNormalized ? rgbParts[0] * 255 : rgbParts[0],
                );
                const g = Math.round(
                    isNormalized ? rgbParts[1] * 255 : rgbParts[1],
                );
                const b = Math.round(
                    isNormalized ? rgbParts[2] * 255 : rgbParts[2],
                );
                colorValue = `rgb(${r}, ${g}, ${b})`;
            }
        } else if (attrs.CMYK) {
            const [c, m, y, k] = attrs.CMYK.split(",").map((s) =>
                parseFloat(s.trim()),
            );
            colorValue = cmykToHex(c, m, y, k);
        } else if (attrs.value) {
            colorValue = attrs.value;
        }

        if (colorValue) {
            result.colors[attrs.id] = colorValue;
        }
    }

    parseFont(fontElement, result) {
        const attrs = fontElement.$ || fontElement;
        if (attrs.name && (attrs.file || attrs.src)) {
            result.fonts[attrs.name] = {
                file: attrs.file || attrs.src,
                encoding: attrs.encoding,
            };
        }
    }

    parseFontFamily(familyElement, result) {
        const attrs = familyElement.$ || familyElement;
        const baseName =
            attrs.name || attrs.normal?.split("/").pop()?.split(".")[0];

        if (!baseName) return;

        const variants = {};
        if (attrs.normal) variants.normal = attrs.normal;
        if (attrs.bold) variants.bold = attrs.bold;
        if (attrs.italic) variants.italic = attrs.italic;
        if (attrs.boldItalic) variants.boldItalic = attrs.boldItalic;

        // Register each variant as standalone font for direct access
        if (variants.normal) result.fonts[baseName] = { file: variants.normal };
        if (variants.bold)
            result.fonts[`${baseName}-Bold`] = { file: variants.bold };
        if (variants.italic)
            result.fonts[`${baseName}-Italic`] = { file: variants.italic };
        if (variants.boldItalic)
            result.fonts[`${baseName}-BoldItalic`] = {
                file: variants.boldItalic,
            };

        // Also register as a font family to wire up variant resolution
        result.fontRegistrations.push({
            type: "family",
            name: baseName,
            ...variants,
        });
    }

    parseParaStyle(styleElement, result) {
        const attrs = styleElement.$ || styleElement;
        const name = attrs.name;
        if (!name) return;

        const style = {};

        // Copy attributes
        if (attrs.parent) style.parent = attrs.parent;
        if (attrs.fontName) style.fontName = attrs.fontName;
        if (attrs.fontSize) style.fontSize = toPoints(attrs.fontSize);
        if (attrs.leading) style.leading = toPoints(attrs.leading);
        if (attrs.leftIndent) style.leftIndent = toPoints(attrs.leftIndent);
        if (attrs.rightIndent) style.rightIndent = toPoints(attrs.rightIndent);
        if (attrs.firstLineIndent)
            style.firstLineIndent = toPoints(attrs.firstLineIndent);
        if (attrs.alignment) style.alignment = attrs.alignment.toLowerCase();
        if (attrs.textColor) style.textColor = attrs.textColor;
        if (attrs.backColor) style.backColor = attrs.backColor;
        if (attrs.spaceBefore) style.spaceBefore = toPoints(attrs.spaceBefore);
        if (attrs.spaceAfter) style.spaceAfter = toPoints(attrs.spaceAfter);
        if (attrs.bulletFontName) style.bulletFontName = attrs.bulletFontName;
        if (attrs.bulletFontSize)
            style.bulletFontSize = toPoints(attrs.bulletFontSize);
        if (attrs.bulletIndent)
            style.bulletIndent = toPoints(attrs.bulletIndent);
        if (attrs.bulletColor) style.bulletColor = attrs.bulletColor;
        if (attrs.borderWidth) style.borderWidth = toPoints(attrs.borderWidth);
        if (attrs.borderLeftWidth)
            style.borderLeftWidth = toPoints(attrs.borderLeftWidth);
        if (attrs.borderRightWidth)
            style.borderRightWidth = toPoints(attrs.borderRightWidth);
        if (attrs.borderTopWidth)
            style.borderTopWidth = toPoints(attrs.borderTopWidth);
        if (attrs.borderBottomWidth)
            style.borderBottomWidth = toPoints(attrs.borderBottomWidth);
        if (attrs.borderColor) style.borderColor = attrs.borderColor;
        if (attrs.borderPadding)
            style.borderPadding = toPoints(attrs.borderPadding);
        if (attrs.borderRadius)
            style.borderRadius = toPoints(attrs.borderRadius);
        if (attrs.underline) style.underline = parseBool(attrs.underline);
        if (attrs.strike) style.strike = parseBool(attrs.strike);
        if (attrs.keepWithNext !== undefined) {
            style.keepWithNext = parseBool(attrs.keepWithNext);
        }

        result.styles[name] = style;
    }

    parseTableStyle(styleElement, result) {
        const attrs = styleElement.$ || {};
        const id = attrs.id || "default";
        const commands = [];

        // Parse using ordered children if available
        const children = styleElement.$$ || [];
        for (const child of children) {
            const cmd = this.parseTableCommand(child);
            if (cmd) commands.push(cmd);
        }

        // Fallback: parse known command types
        if (commands.length === 0) {
            const cmdTypes = [
                "blockFont",
                "blockTextColor",
                "blockBackground",
                "blockAlignment",
                "blockValign",
                "blockLeftPadding",
                "blockRightPadding",
                "blockTopPadding",
                "blockBottomPadding",
                "blockLeading",
                "lineStyle",
                "blockSpan",
                "blockNosplit",
                "roundedCorners",
                "blockDirection",
                "blockShaping",
                "blockRowBackground",
                "blockColBackground",
            ];

            for (const type of cmdTypes) {
                if (styleElement[type]) {
                    for (const item of ensureArray(styleElement[type])) {
                        const cmd = this.parseTableCommandByType(type, item);
                        if (cmd) commands.push(cmd);
                    }
                }
            }
        }

        result.tableStyles[id] = { commands };
    }

    parseListStyle(styleElement, result) {
        const attrs = styleElement.$ || styleElement;
        const name = attrs.name;
        if (!name) return;

        const style = {};

        if (attrs.parent) style.parent = attrs.parent;
        if (attrs.start !== undefined) style.start = attrs.start;
        if (attrs.leftIndent) style.leftIndent = toPoints(attrs.leftIndent);
        if (attrs.rightIndent) style.rightIndent = toPoints(attrs.rightIndent);
        if (attrs.spaceBefore) style.spaceBefore = toPoints(attrs.spaceBefore);
        if (attrs.spaceAfter) style.spaceAfter = toPoints(attrs.spaceAfter);
        if (attrs.bulletAlign) style.bulletAlign = attrs.bulletAlign;
        if (attrs.bulletType) style.bulletType = attrs.bulletType;
        if (attrs.bulletColor) style.bulletColor = attrs.bulletColor;
        if (attrs.bulletFontName) style.bulletFontName = attrs.bulletFontName;
        if (attrs.bulletFontSize)
            style.bulletFontSize = toPoints(attrs.bulletFontSize);
        if (attrs.bulletOffsetY)
            style.bulletOffsetY = toPoints(attrs.bulletOffsetY);
        if (attrs.bulletDedent)
            style.bulletDedent = toPoints(attrs.bulletDedent);
        if (attrs.bulletDir) style.bulletDir = attrs.bulletDir;
        if (attrs.bulletFormat) style.bulletFormat = attrs.bulletFormat;

        result.listStyles[name] = style;
    }

    parseTableCommand(child) {
        const tagName = child["#name"];
        if (!tagName) return null;
        return this.parseTableCommandByType(tagName, child);
    }

    parseTableCommandByType(type, item) {
        const attrs = item.$ || item;
        const start = this.parseCoord(attrs.start || "0,0");
        const stop = this.parseCoord(attrs.stop || "-1,-1");

        switch (type) {
            case "blockFont":
                return {
                    type: "FONT",
                    start,
                    stop,
                    name: attrs.name,
                    size: attrs.size ? toPoints(attrs.size) : null,
                    leading: attrs.leading ? toPoints(attrs.leading) : null,
                };

            case "blockTextColor":
                return {
                    type: "TEXTCOLOR",
                    start,
                    stop,
                    color: attrs.colorName || attrs.color,
                };

            case "blockBackground":
                return {
                    type: "BACKGROUND",
                    start,
                    stop,
                    color: attrs.colorName || attrs.color,
                };

            case "blockAlignment":
                return {
                    type: "ALIGN",
                    start,
                    stop,
                    value: (attrs.value || "LEFT").toUpperCase(),
                };

            case "blockValign":
                return {
                    type: "VALIGN",
                    start,
                    stop,
                    value: (attrs.value || "TOP").toUpperCase(),
                };

            case "blockLeftPadding":
                return {
                    type: "LEFTPADDING",
                    start,
                    stop,
                    value: toPoints(attrs.length || 0),
                };

            case "blockRightPadding":
                return {
                    type: "RIGHTPADDING",
                    start,
                    stop,
                    value: toPoints(attrs.length || 0),
                };

            case "blockTopPadding":
                return {
                    type: "TOPPADDING",
                    start,
                    stop,
                    value: toPoints(attrs.length || 0),
                };

            case "blockBottomPadding":
                return {
                    type: "BOTTOMPADDING",
                    start,
                    stop,
                    value: toPoints(attrs.length || 0),
                };

            case "blockLeading":
                return {
                    type: "LEADING",
                    start,
                    stop,
                    value: toPoints(attrs.length || 0),
                };

            case "lineStyle":
                return {
                    type: "GRID",
                    start,
                    stop,
                    kind: (attrs.kind || "GRID").toUpperCase(),
                    thickness: toPoints(attrs.thickness || attrs.width || 0.5),
                    color: attrs.colorName || attrs.color || "black",
                };

            case "blockSpan":
                return { type: "SPAN", start, stop };

            case "blockNosplit":
                return { type: "NOSPLIT", start, stop };

            case "roundedCorners": {
                const rawRadii = String(attrs.radii || "")
                    .split(/[,\s]+/)
                    .map((value) => value.trim())
                    .filter((value) => value.length > 0);
                return {
                    type: "ROUNDEDCORNERS",
                    radii:
                        rawRadii.length === 0 ||
                            rawRadii[0].toLowerCase() === "none"
                            ? []
                            : rawRadii.map((value) => toPoints(value)),
                };
            }

            case "blockDirection":
                return {
                    type: "DIRECTION",
                    start,
                    stop,
                    direction: attrs.direction || null,
                };

            case "blockShaping":
                return {
                    type: "SHAPING",
                    start,
                    stop,
                    shaping: attrs.shaping || null,
                };

            case "blockRowBackground": {
                // Parse color list for alternating row backgrounds
                const rowColors = [];
                if (attrs.colorNames) {
                    rowColors.push(
                        ...attrs.colorNames.split(/[;\s]+/).filter((c) => c),
                    );
                } else if (attrs.colors) {
                    rowColors.push(
                        ...attrs.colors.split(/[;\s]+/).filter((c) => c),
                    );
                }
                return {
                    type: "ROWBACKGROUND",
                    start,
                    stop,
                    colors: rowColors,
                };
            }

            case "blockColBackground": {
                // Parse color list for alternating column backgrounds
                const colColors = [];
                if (attrs.colorNames) {
                    colColors.push(
                        ...attrs.colorNames.split(/[;\s]+/).filter((c) => c),
                    );
                } else if (attrs.colors) {
                    colColors.push(
                        ...attrs.colors.split(/[;\s]+/).filter((c) => c),
                    );
                }
                return {
                    type: "COLBACKGROUND",
                    start,
                    stop,
                    colors: colColors,
                };
            }

            default:
                return null;
        }
    }

    parseCoord(coord) {
        if (Array.isArray(coord)) return coord;
        const parts = String(coord)
            .split(/[,\s]+/)
            .map((s) => parseInt(s.trim(), 10));
        return [parts[0] || 0, parts[1] || 0];
    }
}
