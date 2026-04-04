/**
 * Graphics parser for page graphics and illustrations
 */

import { ensureArray, getTextContent, parseBool } from "../utils/helpers.js";
import { toPoints } from "../utils/units.js";

export class GraphicsParser {
    constructor(options = {}) {
        this.options = options;
        this.storyParser = null;
    }

    setStoryParser(storyParser) {
        this.storyParser = storyParser;
    }

    /**
     * Parse page graphics section
     * @param {Object} pg - Page graphics element
     * @returns {Array} Graphics commands
     */
    parse(pg) {
        const graphics = [];

        // Use ordered children if available
        if (pg.$$) {
            for (const child of pg.$$) {
                const tagName = child["#name"];
                if (tagName && tagName !== "__text__") {
                    const g = this.parseElement(tagName, child);
                    if (g) {
                        if (Array.isArray(g)) {
                            graphics.push(...g);
                        } else {
                            graphics.push(g);
                        }
                    }
                }
            }
        } else {
            // Fallback: parse known elements
            graphics.push(...this.parseKnownElements(pg));
        }

        return graphics;
    }

    /**
     * Parse known graphic elements
     */
    parseKnownElements(pg) {
        const graphics = [];

        const elementTypes = [
            // State
            "saveState",
            "restoreState",
            // Colors
            "fill",
            "stroke",
            "setFillColor",
            "setStrokeColor",
            "setFillColorRGB",
            "setStrokeColorRGB",
            "setFillColorCMYK",
            "setStrokeColorCMYK",
            "setFillGray",
            "setStrokeGray",
            // Fonts
            "setFont",
            // Text
            "drawString",
            "drawCenteredString",
            "drawCentredString",
            "drawRightString",
            "drawAlignedString",
            // Shapes
            "rect",
            "roundRect",
            "circle",
            "ellipse",
            "wedge",
            "arc",
            "polygon",
            "star",
            // Lines
            "line",
            "lines",
            "lineMode",
            "setLineWidth",
            "setLineCap",
            "setLineJoin",
            "setDash",
            "setMiterLimit",
            // Paths
            "path",
            "moveTo",
            "lineTo",
            "curveTo",
            "arcTo",
            "closePath",
            "clip",
            "clipPath",
            // Images
            "image",
            "doForm",
            // Transformations
            "translate",
            "rotate",
            "scale",
            "skew",
            "transform",
            // Other
            "place",
            "plugInGraphic",
            "form",
            "barCode",
            "barcode",
            "textAnnotation",
            "linkURL",
            "linkRect",
            "linkAbsolute",
            "checkBox",
            "textBox",
            "letterBoxes",
            "textField",
            "checkboxField",
            "radioField",
            "choiceField",
            "listboxField",
        ];

        for (const type of elementTypes) {
            if (pg[type]) {
                for (const item of ensureArray(pg[type])) {
                    const g = this.parseElement(type, item);
                    if (g) {
                        if (Array.isArray(g)) {
                            graphics.push(...g);
                        } else {
                            graphics.push(g);
                        }
                    }
                }
            }
        }

        return graphics;
    }

    /**
     * Parse a single graphic element
     */
    parseElement(type, item) {
        const attrs = item.$ || {};
        const text = getTextContent(item);

        switch (type) {
            // State management
            case "saveState":
                return { type: "saveState" };

            case "restoreState":
                return { type: "restoreState" };

            // Color setting
            case "fill":
            case "setFillColor":
                return { type: "fill", color: attrs.color || text || "black" };

            case "stroke":
            case "setStrokeColor":
                return {
                    type: "stroke",
                    color: attrs.color || text || "black",
                };

            case "setFillColorRGB":
                return {
                    type: "fill",
                    color: `rgb(${toFloat(attrs.r) * 255}, ${toFloat(attrs.g) * 255}, ${toFloat(attrs.b) * 255})`,
                };

            case "setStrokeColorRGB":
                return {
                    type: "stroke",
                    color: `rgb(${toFloat(attrs.r) * 255}, ${toFloat(attrs.g) * 255}, ${toFloat(attrs.b) * 255})`,
                };

            case "setFillColorCMYK":
                return {
                    type: "fillCMYK",
                    c: toFloat(attrs.c),
                    m: toFloat(attrs.m),
                    y: toFloat(attrs.y),
                    k: toFloat(attrs.k),
                };

            case "setStrokeColorCMYK":
                return {
                    type: "strokeCMYK",
                    c: toFloat(attrs.c),
                    m: toFloat(attrs.m),
                    y: toFloat(attrs.y),
                    k: toFloat(attrs.k),
                };

            case "setFillGray":
                const fg = toFloat(attrs.gray || text);
                return {
                    type: "fill",
                    color: `rgb(${fg * 255}, ${fg * 255}, ${fg * 255})`,
                };

            case "setStrokeGray":
                const sg = toFloat(attrs.gray || text);
                return {
                    type: "stroke",
                    color: `rgb(${sg * 255}, ${sg * 255}, ${sg * 255})`,
                };

            // Font
            case "setFont":
                return {
                    type: "setFont",
                    name: attrs.name || "Helvetica",
                    size: toPoints(attrs.size || 12),
                };

            // Text drawing
            case "drawString":
                return {
                    type: "drawString",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    text: text,
                    align: "left",
                };

            case "drawCenteredString":
            case "drawCentredString":
                return {
                    type: "drawString",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    text: text,
                    align: "center",
                };

            case "drawRightString":
                return {
                    type: "drawString",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    text: text,
                    align: "right",
                };

            case "drawAlignedString":
                return {
                    type: "drawString",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    text: text,
                    align: attrs.align || attrs.alignment || "left",
                    pivotChar: attrs.pivotChar,
                };

            // Shapes
            case "rect":
                return {
                    type: "rect",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    width: toPoints(attrs.width || 0),
                    height: toPoints(attrs.height || 0),
                    fill: parseBool(attrs.fill, false),
                    stroke: parseBool(attrs.stroke, true),
                    round: toPoints(attrs.round || attrs.radius || 0),
                };

            case "roundRect":
                return {
                    type: "rect",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    width: toPoints(attrs.width || 0),
                    height: toPoints(attrs.height || 0),
                    fill: parseBool(attrs.fill, false),
                    stroke: parseBool(attrs.stroke, true),
                    round: toPoints(attrs.radius || attrs.round || 5),
                };

            case "circle":
                return {
                    type: "circle",
                    x: toPoints(attrs.x || attrs.cx || 0),
                    y: toPoints(attrs.y || attrs.cy || 0),
                    radius: toPoints(attrs.radius || attrs.r || 0),
                    fill: parseBool(attrs.fill, false),
                    stroke: parseBool(attrs.stroke, true),
                };

            case "ellipse":
                return {
                    type: "ellipse",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    width: toPoints(attrs.width || 0),
                    height: toPoints(attrs.height || 0),
                    fill: parseBool(attrs.fill, false),
                    stroke: parseBool(attrs.stroke, true),
                };

            case "wedge":
                return {
                    type: "wedge",
                    x: toPoints(attrs.x || attrs.cx || 0),
                    y: toPoints(attrs.y || attrs.cy || 0),
                    radius: toPoints(attrs.radius || attrs.r || 0),
                    startAngle: toFloat(
                        attrs.startAngle || attrs.startangledegrees || 0,
                    ),
                    endAngle: toFloat(
                        attrs.endAngle || attrs.endangledegrees || 360,
                    ),
                    fill: parseBool(attrs.fill, false),
                    stroke: parseBool(attrs.stroke, true),
                };

            case "arc":
                return {
                    type: "arc",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    radius: toPoints(attrs.radius || 0),
                    startAngle: toFloat(attrs.startAngle || 0),
                    endAngle: toFloat(attrs.endAngle || 360),
                    stroke: parseBool(attrs.stroke, true),
                };

            case "polygon":
                return {
                    type: "polygon",
                    points: this.parsePoints(attrs.points || text),
                    fill: parseBool(attrs.fill, false),
                    stroke: parseBool(attrs.stroke, true),
                };

            case "star":
                return {
                    type: "star",
                    x: toPoints(attrs.x || attrs.cx || 0),
                    y: toPoints(attrs.y || attrs.cy || 0),
                    radius: toPoints(attrs.radius || attrs.r || 0),
                    innerRadius: toPoints(attrs.innerRadius || attrs.r2 || 0),
                    points: parseInt(attrs.points || attrs.n || 5, 10),
                    startAngle: toFloat(attrs.startAngle || 0),
                    fill: parseBool(attrs.fill, false),
                    stroke: parseBool(attrs.stroke, true),
                };

            // Lines
            case "line":
                return {
                    type: "line",
                    x1: toPoints(attrs.x1 || 0),
                    y1: toPoints(attrs.y1 || 0),
                    x2: toPoints(attrs.x2 || 0),
                    y2: toPoints(attrs.y2 || 0),
                };

            case "lines":
                return this.parseLines(text || attrs.points);

            case "lineMode":
                return {
                    type: "lineMode",
                    width: attrs.width ? toPoints(attrs.width) : undefined,
                    cap: attrs.cap,
                    join: attrs.join,
                    miterLimit: attrs.miterLimit
                        ? toFloat(attrs.miterLimit)
                        : undefined,
                    dash: attrs.dash,
                };

            case "setLineWidth":
                return {
                    type: "lineMode",
                    width: toPoints(attrs.width || text || 1),
                };

            case "setLineCap":
                return { type: "lineMode", cap: attrs.cap || text || "butt" };

            case "setLineJoin":
                return {
                    type: "lineMode",
                    join: attrs.join || text || "miter",
                };

            case "setMiterLimit":
                return {
                    type: "lineMode",
                    miterLimit: toFloat(attrs.limit || text || 10),
                };

            case "setDash":
                return {
                    type: "dash",
                    array: this.parseDashArray(
                        attrs.array || attrs.dash || text,
                    ),
                    phase: toFloat(attrs.phase || 0),
                };

            // Path operations
            case "path":
                return {
                    type: "path",
                    d: attrs.d || text,
                    fill: parseBool(attrs.fill, false),
                    stroke: parseBool(attrs.stroke, true),
                    fillRule: attrs.fillRule || "nonzero",
                    autoclose: parseBool(attrs.autoclose, true),
                };

            case "moveTo":
                return {
                    type: "moveTo",
                    x: toPoints(attrs.x),
                    y: toPoints(attrs.y),
                };

            case "lineTo":
                return {
                    type: "lineTo",
                    x: toPoints(attrs.x),
                    y: toPoints(attrs.y),
                };

            case "curveTo":
                return {
                    type: "curveTo",
                    x1: toPoints(attrs.x1),
                    y1: toPoints(attrs.y1),
                    x2: toPoints(attrs.x2),
                    y2: toPoints(attrs.y2),
                    x: toPoints(attrs.x),
                    y: toPoints(attrs.y),
                };

            case "arcTo":
                return {
                    type: "arcTo",
                    x1: toPoints(attrs.x1),
                    y1: toPoints(attrs.y1),
                    x2: toPoints(attrs.x2),
                    y2: toPoints(attrs.y2),
                    radius: toPoints(attrs.radius || attrs.r),
                };

            case "closePath":
                return { type: "closePath" };

            case "clip":
            case "clipPath":
                return { type: "clip" };

            // Image
            case "image":
                return {
                    type: "image",
                    file: attrs.file || attrs.src || attrs.href || "",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    width: attrs.width ? toPoints(attrs.width) : null,
                    height: attrs.height ? toPoints(attrs.height) : null,
                    preserveAspectRatio: parseBool(
                        attrs.preserveAspectRatio,
                        true,
                    ),
                    anchor: attrs.anchor || "sw",
                    mask: attrs.mask,
                };

            // Transformations
            case "translate":
                return {
                    type: "translate",
                    dx: toPoints(attrs.dx || attrs.x || 0),
                    dy: toPoints(attrs.dy || attrs.y || 0),
                };

            case "rotate":
                return {
                    type: "rotate",
                    degrees: toFloat(attrs.degrees || attrs.angle || 0),
                    x: attrs.x !== undefined ? toPoints(attrs.x) : null,
                    y: attrs.y !== undefined ? toPoints(attrs.y) : null,
                };

            case "scale":
                return {
                    type: "scale",
                    sx: toFloat(attrs.sx || attrs.x || 1),
                    sy: toFloat(
                        attrs.sy || attrs.y || attrs.sx || attrs.x || 1,
                    ),
                };

            case "skew":
                return {
                    type: "skew",
                    alpha: toFloat(attrs.alpha || 0),
                    beta: toFloat(attrs.beta || 0),
                };

            case "transform":
                return {
                    type: "transform",
                    matrix: [
                        toFloat(attrs.a || 1),
                        toFloat(attrs.b || 0),
                        toFloat(attrs.c || 0),
                        toFloat(attrs.d || 1),
                        toFloat(attrs.e || 0),
                        toFloat(attrs.f || 0),
                    ],
                };

            case "place":
                return {
                    type: "place",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    width: attrs.width ? toPoints(attrs.width) : null,
                    height: attrs.height ? toPoints(attrs.height) : null,
                    flowables: this.storyParser
                        ? this.storyParser.parseFlowablesFromElement(item)
                        : [],
                };

            case "checkBox":
                return {
                    type: "checkBox",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    size: attrs.size ? toPoints(attrs.size) : 10,
                    boxWidth: attrs.boxWidth ? toPoints(attrs.boxWidth) : null,
                    boxHeight: attrs.boxHeight
                        ? toPoints(attrs.boxHeight)
                        : null,
                    checked: parseBool(attrs.checked, false),
                    boxStyle: attrs.boxStyle,
                    label: attrs.label,
                    checkColor: attrs.checkColor,
                    boxFillColor: attrs.boxFillColor,
                    boxStrokeColor: attrs.boxStrokeColor,
                    lineWidth: attrs.lineWidth,
                };

            case "textBox":
                return {
                    type: "textBox",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    width: attrs.width ? toPoints(attrs.width) : null,
                    height: attrs.height ? toPoints(attrs.height) : null,
                    boxWidth: attrs.boxWidth ? toPoints(attrs.boxWidth) : null,
                    boxHeight: attrs.boxHeight
                        ? toPoints(attrs.boxHeight)
                        : null,
                    boxStyle: attrs.boxStyle,
                    label: attrs.label,
                    shrinkToFit: parseBool(attrs.shrinkToFit, false),
                    text: text,
                    boxFillColor: attrs.boxFillColor,
                    boxStrokeColor: attrs.boxStrokeColor,
                    lineWidth: attrs.lineWidth,
                };

            case "letterBoxes":
                return {
                    type: "letterBoxes",
                    x: toPoints(attrs.x || 0),
                    y: toPoints(attrs.y || 0),
                    width: attrs.width ? toPoints(attrs.width) : null,
                    height: attrs.height ? toPoints(attrs.height) : null,
                    boxWidth: attrs.boxWidth ? toPoints(attrs.boxWidth) : null,
                    boxHeight: attrs.boxHeight
                        ? toPoints(attrs.boxHeight)
                        : null,
                    count: parseInt(attrs.count || 1, 10),
                    boxStyle: attrs.boxStyle,
                    label: attrs.label,
                    combHeight: attrs.combHeight
                        ? toFloat(attrs.combHeight)
                        : null,
                    text: text,
                    boxFillColor: attrs.boxFillColor,
                    boxStrokeColor: attrs.boxStrokeColor,
                    lineWidth: attrs.lineWidth,
                };

            case "textField":
            case "checkboxField":
            case "radioField":
            case "choiceField":
            case "listboxField":
                return this.parseInteractiveField(type, item, attrs, text);

            default:
                return null;
        }
    }

    /**
     * Parse lines from text content
     */
    parseLines(text) {
        if (!text) return null;
        const coords = text
            .trim()
            .split(/\s+/)
            .map(parseFloat)
            .filter((n) => !isNaN(n));
        if (coords.length < 4) return null;

        const segments = [];
        for (let i = 0; i + 3 < coords.length; i += 4) {
            segments.push({
                type: "line",
                x1: coords[i],
                y1: coords[i + 1],
                x2: coords[i + 2],
                y2: coords[i + 3],
            });
        }

        return segments.length === 1
            ? segments[0]
            : { type: "lines", segments };
    }

    /**
     * Parse points for polygon
     */
    parsePoints(text) {
        if (!text) return [];
        return text
            .trim()
            .split(/\s+/)
            .map(parseFloat)
            .filter((n) => !isNaN(n));
    }

    /**
     * Parse dash array
     */
    parseDashArray(text) {
        if (!text) return [];
        return text
            .split(/[\s,]+/)
            .map(parseFloat)
            .filter((n) => !isNaN(n));
    }

    parseInteractiveField(type, item, attrs, text) {
        const params = this.parseParams(item);
        const merged = { ...attrs, ...params };
        const common = {
            type,
            name: merged.name || null,
            value: this.parseFormValue(merged.value, text, type),
            x: toPoints(merged.x || 0),
            y: toPoints(merged.y || 0),
            tooltip: merged.tooltip || null,
            annotationFlags: merged.annotationFlags || null,
            fieldFlags: merged.fieldFlags || null,
            forceBorder: parseBool(merged.forceBorder, false),
            relative: parseBool(merged.relative, false),
            fillColor: merged.fillColor || null,
            textColor: merged.textColor || null,
            borderWidth:
                merged.borderWidth !== undefined
                    ? toFloat(merged.borderWidth)
                    : 1,
            borderColor: merged.borderColor || null,
            borderStyle: merged.borderStyle || "solid",
            dashLen: merged.dashLen !== undefined ? toFloat(merged.dashLen) : 3,
        };

        if (
            type === "textField" ||
            type === "choiceField" ||
            type === "listboxField"
        ) {
            common.width = toPoints(merged.width || 120);
            common.height = toPoints(merged.height || 36);
            common.fontName = merged.fontName || "Helvetica";
            common.fontSize =
                merged.fontSize !== undefined ? toFloat(merged.fontSize) : 12;
            common.maxlen =
                merged.maxlen !== undefined
                    ? parseInt(merged.maxlen, 10)
                    : null;
        }

        if (type === "textField") {
            common.multiline = parseBool(merged.multiline, false);
            return common;
        }

        if (type === "checkboxField" || type === "radioField") {
            common.size = toPoints(merged.size || 20);
            common.buttonStyle = merged.buttonStyle || "check";
            common.shape = merged.shape || "square";
        }

        if (type === "checkboxField") {
            common.checked = parseBool(merged.checked, false);
            return common;
        }

        if (type === "radioField") {
            common.selected = parseBool(merged.selected, false);
            return common;
        }

        common.options = this.parseChoices(item, merged.options);
        return common;
    }

    parseParams(item) {
        const params = {};
        for (const child of ensureArray(item?.$$)) {
            if (child?.["#name"] !== "param") continue;
            const attrs = child.$ || {};
            if (!attrs.name) continue;
            params[attrs.name] = attrs.value ?? getTextContent(child);
        }
        return params;
    }

    parseChoices(item, optionsAttr) {
        const choices = [];

        for (const child of ensureArray(item?.$$)) {
            if (child?.["#name"] !== "choice") continue;
            const attrs = child.$ || {};
            if (!attrs.label) continue;
            choices.push({
                label: attrs.label,
                value: attrs.value ?? attrs.label,
            });
        }

        if (choices.length > 0) {
            return choices;
        }

        return parseDelimitedList(optionsAttr).map((entry) => ({
            label: entry,
            value: entry,
        }));
    }

    parseFormValue(valueAttr, text, type) {
        const source =
            valueAttr !== undefined && valueAttr !== null && valueAttr !== ""
                ? valueAttr
                : text;

        if (source === undefined || source === null || source === "") {
            return type === "choiceField" || type === "listboxField" ? [] : "";
        }

        if (type === "choiceField" || type === "listboxField") {
            return parseDelimitedList(source);
        }

        return String(source);
    }
}

function toFloat(val) {
    const n = parseFloat(val);
    return isNaN(n) ? 0 : n;
}

function parseDelimitedList(value) {
    if (value === undefined || value === null) return [];
    if (Array.isArray(value)) return value.map((item) => String(item));

    let text = String(value).trim();
    if (!text) return [];

    if (
        (text.startsWith("[") && text.endsWith("]")) ||
        (text.startsWith("(") && text.endsWith(")"))
    ) {
        text = text.slice(1, -1);
    }

    return text
        .split(/[\n,]/)
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => item.replace(/^['"]|['"]$/g, ""));
}
