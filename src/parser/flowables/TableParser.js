import { ensureArray, parseBool, getTextContent } from "../../utils/helpers.js";
import { toPoints } from "../../utils/units.js";
import { StyleParser } from "../StyleParser.js";

/**
 * Parser for table elements
 */
export class TableParser {
    constructor(storyParser, richTextParser, options = {}) {
        this.storyParser = storyParser;
        this.richTextParser = richTextParser;
        this.styleParser = new StyleParser(options);
    }

    parse(element) {
        const attrs = element.$ || {};
        const rows = [];

        // Parse tr elements
        const trElements = ensureArray(element.tr);
        for (const tr of trElements) {
            const row = [];
            const cells = [...ensureArray(tr.td), ...ensureArray(tr.th)];

            for (const cell of cells) {
                row.push(this.parseTableCell(cell));
            }

            if (row.length > 0) {
                rows.push(row);
            }
        }

        // Parse bulkData if present
        if (element.bulkData) {
            rows.push(...this.parseBulkData(element.bulkData));
        }

        return {
            type: "table",
            rows,
            colWidths: this.parseColWidths(attrs.colWidths),
            rowHeights: attrs.rowHeights
                ? attrs.rowHeights.split(",").map((h) => toPoints(h.trim()))
                : null,
            style: attrs.style,
            repeatRows: parseInt(attrs.repeatRows || "0", 10),
            splitByRow: parseBool(attrs.splitByRow, true),
            hAlign: (attrs.hAlign || attrs.align || "LEFT").toUpperCase(),
            vAlign: (attrs.vAlign || "TOP").toUpperCase(),
            spaceBefore: toPoints(attrs.spaceBefore || 0),
            spaceAfter: toPoints(attrs.spaceAfter || 0),
            styleCommands: this.parseInlineTableStyle(element),
        };
    }

    parseInlineTableStyle(element) {
        const commands = [];
        const children = element.$$ || [];

        for (const child of children) {
            if (child["#name"] !== "blockTableStyle") continue;

            for (const styleChild of child.$$ || []) {
                const cmd = this.styleParser.parseTableCommand(styleChild);
                if (cmd) commands.push(cmd);
            }
        }

        return commands;
    }

    parseTableCell(cell) {
        const attrs = cell.$ || {};
        const content = this.parseTableCellContent(cell);

        return {
            content,
            colspan: parseInt(attrs.colspan || "1", 10),
            rowspan: parseInt(attrs.rowspan || "1", 10),
            align: attrs.align,
            valign: attrs.vAlign || attrs.valign,
            background: attrs.background,
            leftPadding:
                attrs.leftPadding != null
                    ? toPoints(attrs.leftPadding)
                    : undefined,
            rightPadding:
                attrs.rightPadding != null
                    ? toPoints(attrs.rightPadding)
                    : undefined,
            topPadding:
                attrs.topPadding != null
                    ? toPoints(attrs.topPadding)
                    : undefined,
            bottomPadding:
                attrs.bottomPadding != null
                    ? toPoints(attrs.bottomPadding)
                    : undefined,
        };
    }

    parseTableCellContent(cell) {
        const content = [];
        const pendingGraphics = [];

        const flushGraphics = () => {
            if (pendingGraphics.length === 0) return;
            content.push(
                this.createGraphicsCellFlowable(pendingGraphics.splice(0)),
            );
        };

        for (const child of ensureArray(cell.$$)) {
            const tagName = child?.["#name"];
            if (!tagName || tagName === "__text__") continue;

            const parsedFlowable = this.storyParser.parseFlowable(
                tagName,
                child,
            );
            if (parsedFlowable) {
                flushGraphics();
                content.push(...this.normalizeParsedItems(parsedFlowable));
                continue;
            }

            const parsedGraphic = this.storyParser.graphicsParser?.parseElement(
                tagName,
                child,
            );
            if (parsedGraphic) {
                pendingGraphics.push(
                    ...this.normalizeParsedItems(parsedGraphic),
                );
                continue;
            }

            this.storyParser?._warnUnsupportedFlowable?.(tagName);
        }

        flushGraphics();

        if (content.length > 0) {
            return content;
        }

        const contentRaw = cell.$$ || cell._text || cell._ || "";
        return this.createTextCellContent(contentRaw);
    }

    normalizeParsedItems(parsed) {
        return Array.isArray(parsed) ? parsed : [parsed];
    }

    createTextCellContent(contentRaw) {
        if (!contentRaw) {
            return [];
        }

        return [
            {
                type: "para",
                content: this.richTextParser.parse(contentRaw),
                style: "Normal",
            },
        ];
    }

    createGraphicsCellFlowable(graphics) {
        const bounds = this.measureGraphicsBounds(graphics);

        return {
            type: "cellGraphics",
            width: bounds.width,
            height: bounds.height,
            spaceBefore: 0,
            spaceAfter: 0,
            graphics,
        };
    }

    measureGraphicsBounds(graphics) {
        // Table-cell graphics are currently sized for widget-like elements
        // such as AcroForm fields. General drawing primitives would need a
        // more complete bounding-box implementation.
        let maxX = 0;
        let maxY = 0;

        for (const graphic of graphics) {
            const x = graphic.x || 0;
            const y = graphic.y || 0;
            const width =
                graphic.width || graphic.size || graphic.boxWidth || 0;
            const height =
                graphic.height || graphic.size || graphic.boxHeight || 0;

            maxX = Math.max(maxX, x + width);
            maxY = Math.max(maxY, y + height);
        }

        return {
            width: Math.max(maxX, 1),
            height: Math.max(maxY, 1),
        };
    }

    parseBulkData(bulkData) {
        const rows = [];
        const trElements = ensureArray(bulkData.tr);

        for (const tr of trElements) {
            const row = [];
            const cells = [...ensureArray(tr.td), ...ensureArray(tr.th)];

            for (const cell of cells) {
                const text =
                    typeof cell === "string" ? cell : getTextContent(cell);
                row.push({
                    content: [
                        {
                            type: "para",
                            content: [{ type: "text", text: text.trim() }],
                            style: "Normal",
                        },
                    ],
                    colspan: 1,
                    rowspan: 1,
                });
            }

            if (row.length > 0) {
                rows.push(row);
            }
        }

        return rows;
    }

    parseColWidths(colWidths) {
        if (!colWidths) return null;

        return colWidths.split(",").map((w) => {
            w = w.trim();
            if (w === "*" || w === "auto") return "auto";
            if (w.endsWith("%")) return w;
            return toPoints(w);
        });
    }
}
