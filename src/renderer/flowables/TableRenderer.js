import { parseColor } from "../../utils/colors.js";
import { fontManager } from "../../utils/fonts.js";
import { ParagraphRenderer } from "./ParagraphRenderer.js";

/**
 * Render table flowables
 */
export class TableRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this.paragraphRenderer = new ParagraphRenderer(pdfDoc, options);
        this._heightCache = new WeakMap();
    }

    applyFillColor(color) {
        if (color && typeof color === 'object' && color.alpha !== undefined) {
            this.doc.fillColor(color, color.alpha);
        } else {
            this.doc.fillColor(color);
        }
    }

    applyStrokeColor(color) {
        if (color && typeof color === 'object' && color.alpha !== undefined) {
            this.doc.strokeColor(color, color.alpha);
        } else {
            this.doc.strokeColor(color);
        }
    }

    render(table, x, y, width, context) {
        if (!table.rows || table.rows.length === 0) {
            return (table.spaceBefore || 0) + (table.spaceAfter || 0);
        }

        const tableHeight = this.calculateHeight(table, width, context);
        let currentY = y + (table.spaceBefore || 0);

        const numCols = this.getNumCols(table);
        const colWidths = this.calculateColWidths(table, numCols, width);
        const tableWidth = colWidths.reduce((a, b) => a + b, 0);

        // Calculate table X position (alignment)
        let tableX = x;
        if (table.hAlign === "CENTER") {
            tableX = x + (width - tableWidth) / 2;
        } else if (table.hAlign === "RIGHT") {
            tableX = x + width - tableWidth;
        }

        // Get table style
        const styleCommands = context.tableStyles?.[table.style]?.commands || [];

        // Calculate row heights (already done in calculateHeight but we need them here)
        const rowHeights = this.calculateRowHeights(table, colWidths, styleCommands, context);

        // Draw table rows
        for (let rowIdx = 0; rowIdx < table.rows.length; rowIdx++) {
            const row = table.rows[rowIdx];
            const rowHeight = rowHeights[rowIdx];

            this.drawRow(
                row,
                rowIdx,
                tableX,
                currentY,
                colWidths,
                rowHeight,
                styleCommands,
                table.rows.length,
                context
            );
            currentY += rowHeight;
        }

        // Draw grid
        this.drawGrid(
            styleCommands,
            tableX,
            y + (table.spaceBefore || 0),
            colWidths,
            rowHeights,
            table.rows.length
        );

        return tableHeight;
    }

    /**
     * Calculate height consumed by a table
     */
    calculateHeight(table, width, context) {
        if (!table.rows || table.rows.length === 0) {
            return (table.spaceBefore || 0) + (table.spaceAfter || 0);
        }

        const numCols = this.getNumCols(table);
        if (numCols === 0) return (table.spaceBefore || 0) + (table.spaceAfter || 0);

        const colWidths = this.calculateColWidths(table, numCols, width);
        const styleCommands = context.tableStyles?.[table.style]?.commands || [];

        const rowHeights = this.calculateRowHeights(table, colWidths, styleCommands, context);
        const tableHeight = rowHeights.reduce((a, b) => a + b, 0);

        return (table.spaceBefore || 0) + tableHeight + (table.spaceAfter || 0);
    }

    /**
     * Split table into two parts
     * @returns {Promise<[Object, Object]>} [fittingPart, remainingPart]
     */
    async split(table, width, availableHeight, context) {
        if (!table.rows || table.rows.length <= 1) return null;

        const spaceBefore = table.spaceBefore || 0;
        const netAvailableHeight = availableHeight - spaceBefore;

        // If even the first row doesn't fit, we can't split here
        if (netAvailableHeight <= 20) return null; 

        const numCols = this.getNumCols(table);
        const colWidths = this.calculateColWidths(table, numCols, width);
        const styleCommands = context.tableStyles?.[table.style]?.commands || [];
        const rowHeights = this.calculateRowHeights(table, colWidths, styleCommands, context);

        let currentHeight = 0;
        let splitIdx = 0;

        for (let i = 0; i < rowHeights.length; i++) {
            if (currentHeight + rowHeights[i] > netAvailableHeight) {
                splitIdx = i;
                break;
            }
            currentHeight += rowHeights[i];
        }

        // If even the first row doesn't fit, we can't split here
        if (splitIdx === 0) return null;

        const fittingRows = table.rows.slice(0, splitIdx);
        const remainingRows = table.rows.slice(splitIdx);

        const fittingTable = {
            ...table,
            rows: fittingRows,
            spaceAfter: 0,
        };

        const remainingTable = {
            ...table,
            rows: remainingRows,
            spaceBefore: 0,
        };

        return [fittingTable, remainingTable];
    }

    getNumCols(table) {
        return Math.max(...table.rows.map((r) => r?.length || 0), 0);
    }

    calculateColWidths(table, numCols, availableWidth) {
        let colWidths = [];

        if (table.colWidths && table.colWidths.length > 0) {
            let totalFixed = 0;
            let autoCount = 0;
            let percentTotal = 0;

            // First pass: count fixed, auto, and percentage
            for (let i = 0; i < numCols; i++) {
                const w = table.colWidths[i];
                if (w === "auto" || w === "*" || w === undefined) {
                    autoCount++;
                } else if (typeof w === "string" && w.endsWith("%")) {
                    percentTotal += parseFloat(w);
                } else {
                    totalFixed += parseFloat(w) || 0;
                }
            }

            // Second pass: assign widths
            const percentWidth = (availableWidth * percentTotal) / 100;
            const remainingWidth = availableWidth - totalFixed - percentWidth;
            const autoWidth = autoCount > 0 ? remainingWidth / autoCount : 0;

            for (let i = 0; i < numCols; i++) {
                const w = table.colWidths[i];
                if (w === "auto" || w === "*" || w === undefined) {
                    colWidths.push(Math.max(autoWidth, 20));
                } else if (typeof w === "string" && w.endsWith("%")) {
                    colWidths.push((availableWidth * parseFloat(w)) / 100);
                } else {
                    colWidths.push(parseFloat(w) || 50);
                }
            }
        } else {
            // Equal width columns
            const colWidth = availableWidth / numCols;
            colWidths = Array(numCols).fill(colWidth);
        }

        return colWidths;
    }

    calculateRowHeights(table, colWidths, commands, context) {
        // Simple caching based on table object and colWidths
        const cacheKey = JSON.stringify(colWidths);
        if (!this._heightCache.has(table)) {
            this._heightCache.set(table, new Map());
        }
        const tableCache = this._heightCache.get(table);
        if (tableCache.has(cacheKey)) {
            return tableCache.get(cacheKey);
        }

        const rowHeights = [];
        const defaultPadding = 4;

        for (let rowIdx = 0; rowIdx < table.rows.length; rowIdx++) {
            const row = table.rows[rowIdx];
            let maxHeight = 20; // Minimum row height

            for (let colIdx = 0; colIdx < (row?.length || 0); colIdx++) {
                const cell = row[colIdx];
                const cellStyle = this.getCellStyle(commands, rowIdx, colIdx, table.rows.length, row.length);

                const padding = {
                    left: cellStyle.leftPadding ?? defaultPadding,
                    right: cellStyle.rightPadding ?? defaultPadding,
                    top: cellStyle.topPadding ?? defaultPadding,
                    bottom: cellStyle.bottomPadding ?? defaultPadding,
                };

                const cellWidth = colWidths[colIdx] - padding.left - padding.right;
                let cellHeight = padding.top + padding.bottom;

                if (cell?.content) {
                    for (const flowable of cell.content) {
                        if (flowable.type === "para") {
                            const style = this.paragraphRenderer.resolveStyle(flowable, context);
                            const text = this.paragraphRenderer.getPlainText(flowable.content, context);

                            this.doc.font(fontManager.resolveFont(style.fontName)).fontSize(style.fontSize);
                            const textHeight = this.doc.heightOfString(text || " ", { width: cellWidth });
                            cellHeight += textHeight + (style.spaceBefore || 0) + (style.spaceAfter || 0);
                        } else if (flowable.type === "spacer") {
                            cellHeight += flowable.length || 12;
                        } else {
                            cellHeight += 14; // Default estimate
                        }
                    }
                }

                maxHeight = Math.max(maxHeight, cellHeight);
            }

            // Check for specified row height
            if (table.rowHeights?.[rowIdx]) {
                maxHeight = Math.max(maxHeight, table.rowHeights[rowIdx]);
            }

            rowHeights.push(maxHeight);
        }

        tableCache.set(cacheKey, rowHeights);
        return rowHeights;
    }

    drawRow(row, rowIdx, tableX, y, colWidths, rowHeight, commands, numRows, context) {
        let cellX = tableX;
        const numCols = row?.length || 0;

        for (let colIdx = 0; colIdx < numCols; colIdx++) {
            const cell = row[colIdx];
            const cellWidth = colWidths[colIdx];
            const cellStyle = this.getCellStyle(commands, rowIdx, colIdx, numRows, numCols);

            // Draw cell background
            if (cellStyle.background || cell?.background) {
                const bgColor = parseColor(cellStyle.background || cell.background, context.colors);
                this.doc.save();
                this.applyFillColor(bgColor);
                this.doc.rect(cellX, y, cellWidth, rowHeight).fill();
                this.doc.restore();
            }

            // Draw cell content
            if (cell?.content && cell.content.length > 0) {
                const padding = {
                    left: cellStyle.leftPadding ?? 4,
                    right: cellStyle.rightPadding ?? 4,
                    top: cellStyle.topPadding ?? 4,
                    bottom: cellStyle.bottomPadding ?? 4,
                };

                const contentX = cellX + padding.left;
                const contentY = y + padding.top;
                const contentWidth = cellWidth - padding.left - padding.right;

                let flowableY = contentY;

                for (const flowable of cell.content) {
                    if (flowable.type === "para") {
                        // Apply cell-specific styles
                        const styledFlowable = { ...flowable };
                        if (cellStyle.font) styledFlowable.fontName = cellStyle.font;
                        if (cellStyle.fontSize) styledFlowable.fontSize = cellStyle.fontSize;
                        if (cellStyle.textColor) styledFlowable.textColor = cellStyle.textColor;
                        if (cellStyle.align) styledFlowable.alignment = cellStyle.align.toLowerCase();

                        const height = this.paragraphRenderer.render(
                            styledFlowable,
                            contentX,
                            flowableY,
                            contentWidth,
                            context
                        );
                        flowableY += height;
                    } else if (flowable.type === "spacer") {
                        flowableY += flowable.length || 12;
                    }
                }
            }

            cellX += cellWidth;
        }
    }

    getCellStyle(commands, row, col, numRows, numCols) {
        const style = {
            leftPadding: 4,
            rightPadding: 4,
            topPadding: 4,
            bottomPadding: 4,
            align: "LEFT",
            valign: "TOP",
        };

        for (const cmd of commands) {
            if (this.cellInRange(row, col, cmd.start, cmd.stop, numRows, numCols)) {
                switch (cmd.type) {
                    case "FONT":
                        if (cmd.name) style.font = cmd.name;
                        if (cmd.size) style.fontSize = cmd.size;
                        break;
                    case "TEXTCOLOR":
                        style.textColor = cmd.color;
                        break;
                    case "BACKGROUND":
                        style.background = cmd.color;
                        break;
                    case "ALIGN":
                        style.align = cmd.value;
                        break;
                    case "VALIGN":
                        style.valign = cmd.value;
                        break;
                    case "LEFTPADDING":
                        style.leftPadding = cmd.value;
                        break;
                    case "RIGHTPADDING":
                        style.rightPadding = cmd.value;
                        break;
                    case "TOPPADDING":
                        style.topPadding = cmd.value;
                        break;
                    case "BOTTOMPADDING":
                        style.bottomPadding = cmd.value;
                        break;
                    case "LEADING":
                        style.leading = cmd.value;
                        break;
                }
            }
        }

        return style;
    }

    cellInRange(row, col, start, stop, numRows, numCols) {
        const startRow = start[1] < 0 ? numRows + start[1] : start[1];
        const startCol = start[0] < 0 ? numCols + start[0] : start[0];
        const stopRow = stop[1] < 0 ? numRows + stop[1] : stop[1];
        const stopCol = stop[0] < 0 ? numCols + stop[0] : stop[0];

        return row >= startRow && row <= stopRow && col >= startCol && col <= stopCol;
    }

    drawGrid(commands, tableX, tableY, colWidths, rowHeights, numRows) {
        const numCols = colWidths.length;
        const tableWidth = colWidths.reduce((a, b) => a + b, 0);
        const tableHeight = rowHeights.reduce((a, b) => a + b, 0);

        const gridCommands = commands.filter((c) => c.type === "GRID");

        // Default grid if no commands
        if (gridCommands.length === 0) {
            this.doc.save();
            this.doc.strokeColor("black").lineWidth(0.5);

            // Horizontal lines
            let y = tableY;
            for (let row = 0; row <= numRows; row++) {
                this.doc.moveTo(tableX, y).lineTo(tableX + tableWidth, y).stroke();
                if (row < numRows) y += rowHeights[row];
            }

            // Vertical lines
            let x = tableX;
            for (let col = 0; col <= numCols; col++) {
                this.doc.moveTo(x, tableY).lineTo(x, tableY + tableHeight).stroke();
                if (col < numCols) x += colWidths[col];
            }

            this.doc.restore();
            return;
        }

        // Draw specified grids
        for (const cmd of gridCommands) {
            this.doc.save();
            const gridColor = parseColor(cmd.color || "black", {});
            this.applyStrokeColor(gridColor);
            this.doc.lineWidth(cmd.thickness || 0.5);

            const startRow = cmd.start[1] < 0 ? numRows + cmd.start[1] : cmd.start[1];
            const startCol = cmd.start[0] < 0 ? numCols + cmd.start[0] : cmd.start[0];
            const stopRow = cmd.stop[1] < 0 ? numRows + cmd.stop[1] : cmd.stop[1];
            const stopCol = cmd.stop[0] < 0 ? numCols + cmd.stop[0] : cmd.stop[0];

            const x1 = tableX + colWidths.slice(0, startCol).reduce((a, b) => a + b, 0);
            const x2 = tableX + colWidths.slice(0, stopCol + 1).reduce((a, b) => a + b, 0);
            const y1 = tableY + rowHeights.slice(0, startRow).reduce((a, b) => a + b, 0);
            const y2 = tableY + rowHeights.slice(0, stopRow + 1).reduce((a, b) => a + b, 0);

            const kind = cmd.kind || "GRID";

            if (kind === "BOX" || kind === "OUTLINE" || kind === "GRID") {
                this.doc.rect(x1, y1, x2 - x1, y2 - y1).stroke();
            }

            if (kind === "GRID" || kind === "INNERGRID") {
                // Inner horizontal lines
                let y = y1;
                for (let row = startRow; row <= stopRow; row++) {
                    if (row > startRow && row <= stopRow) {
                        this.doc.moveTo(x1, y).lineTo(x2, y).stroke();
                    }
                    if (row < numRows) y += rowHeights[row];
                }

                // Inner vertical lines
                let x = x1;
                for (let col = startCol; col <= stopCol; col++) {
                    if (col > startCol && col <= stopCol) {
                        this.doc.moveTo(x, y1).lineTo(x, y2).stroke();
                    }
                    if (col < numCols) x += colWidths[col];
                }
            }

            if (kind === "LINEABOVE") {
                this.doc.moveTo(x1, y1).lineTo(x2, y1).stroke();
            }
            if (kind === "LINEBELOW") {
                this.doc.moveTo(x1, y2).lineTo(x2, y2).stroke();
            }
            if (kind === "LINEBEFORE") {
                this.doc.moveTo(x1, y1).lineTo(x1, y2).stroke();
            }
            if (kind === "LINEAFTER") {
                this.doc.moveTo(x2, y1).lineTo(x2, y2).stroke();
            }

            this.doc.restore();
        }
    }
}
