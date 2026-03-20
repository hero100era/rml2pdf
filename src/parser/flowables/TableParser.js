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
        let content = [];

        // Check for nested flowables
        const flowables = this.storyParser.parseFlowablesFromElement(cell);
        if (flowables.length > 0) {
            content = flowables;
        } else {
            // Simple text content - support rich text
            const contentRaw = cell.$$ || cell._text || cell._ || "";
            if (contentRaw) {
                content = [
                    {
                        type: "para",
                        content: this.richTextParser.parse(contentRaw),
                        style: "Normal",
                    },
                ];
            }
        }

        return {
            content,
            colspan: parseInt(attrs.colspan || "1", 10),
            rowspan: parseInt(attrs.rowspan || "1", 10),
            align: attrs.align,
            valign: attrs.valign,
            background: attrs.background,
        };
    }

    parseBulkData(bulkData) {
        const rows = [];
        const trElements = ensureArray(bulkData.tr);

        for (const tr of trElements) {
            const row = [];
            const cells = [...ensureArray(tr.td), ...ensureArray(tr.th)];

            for (const cell of cells) {
                const text = typeof cell === "string" ? cell : getTextContent(cell);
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
