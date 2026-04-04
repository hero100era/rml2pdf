import { parseColor } from "../../utils/colors.js";
import { ColorHelper } from "../../utils/ColorHelper.js";
import { createLogger } from "../../utils/helpers.js";
import { getDiagnostics } from "../../runtime/Diagnostics.js";
import {
    DEFAULT_TABLE_PADDING,
    DEFAULT_MIN_ROW_HEIGHT,
    DEFAULT_MIN_COL_WIDTH,
    FALLBACK_FLOWABLE_HEIGHT,
    MIN_CONTENT_SPACE,
} from "../../utils/constants.js";

/**
 * Render table flowables
 */
export class TableRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this._heightCache = new WeakMap();
        this._processedTableCache = new WeakMap();
        this.colorHelper = new ColorHelper(pdfDoc);
        this.log = createLogger("TableRenderer", options.debug, options);
        this.diagnostics = getDiagnostics(options);
        // Registry will be initialized lazily to avoid circular dependencies if any,
        // although it should be passed in context or initialized here if safe.
        this.rendererRegistry = null;
        this._warnedUnsupportedCommands = new Set();
    }

    _getRendererRegistry(pageRenderer) {
        if (this.rendererRegistry) return this.rendererRegistry;
        if (pageRenderer && pageRenderer.rendererRegistry) {
            this.rendererRegistry = pageRenderer.rendererRegistry;
            return this.rendererRegistry;
        }
        // Fallback if not provided (should not happen in normal flow)
        return null;
    }

    applyFillColor(color) {
        this.colorHelper.applyFillColor(color);
    }

    applyStrokeColor(color) {
        this.colorHelper.applyStrokeColor(color);
    }

    _getStyleCommands(table, context) {
        // If commands are already cached on this table instance, reuse them
        if (table.__cachedCommands) return table.__cachedCommands;

        const commands = [
            ...(context.tableStyles?.[table.style]?.commands || []),
            ...(table.styleCommands || []),
        ];

        // Cache the merged commands on the table object for stability
        // This is safe because RML tables are typically fresh objects per render
        try {
            table.__cachedCommands = commands;
        } catch {
            // In case table is frozen
        }

        return commands;
    }

    _normalizeCoord(value, size) {
        return value < 0 ? size + value : value;
    }

    _createProcessedTable(table, commands) {
        const spanCommands = commands.filter((cmd) => cmd.type === "SPAN");
        if (spanCommands.length === 0) {
            return table;
        }

        const originalNumCols = this.getNumCols(table);
        const spanNumCols = spanCommands.reduce((maxCols, cmd) => {
            const stopCol = this._normalizeCoord(cmd.stop[0], originalNumCols);
            return Math.max(maxCols, stopCol + 1);
        }, originalNumCols);
        const numCols = Math.max(originalNumCols, spanNumCols);

        const grid = Array.from({ length: table.rows.length }, () =>
            Array(numCols).fill(null),
        );
        const occupancy = new Set();
        const isOccupied = (r, c) => occupancy.has(`${r},${c}`);
        const markOccupied = (r, c, rs, cs) => {
            for (let i = 0; i < rs; i++) {
                for (let j = 0; j < cs; j++) {
                    occupancy.add(`${r + i},${c + j}`);
                }
            }
        };

        for (let rowIdx = 0; rowIdx < table.rows.length; rowIdx++) {
            let visualColIdx = 0;
            for (const sourceCell of table.rows[rowIdx]) {
                while (isOccupied(rowIdx, visualColIdx)) {
                    visualColIdx++;
                }

                const cell = { ...sourceCell };
                const colspan = cell.colspan || 1;
                const rowspan = cell.rowspan || 1;
                cell.__anchorRow = rowIdx;
                cell.__anchorCol = visualColIdx;
                grid[rowIdx][visualColIdx] = cell;
                markOccupied(rowIdx, visualColIdx, rowspan, colspan);

                for (let r = 0; r < rowspan; r++) {
                    for (let c = 0; c < colspan; c++) {
                        const targetRow = rowIdx + r;
                        const targetCol = visualColIdx + c;
                        if (targetRow < grid.length && targetCol < numCols) {
                            grid[targetRow][targetCol] = cell;
                        }
                    }
                }

                visualColIdx += colspan;
            }
        }

        for (const cmd of spanCommands) {
            const startCol = this._normalizeCoord(cmd.start[0], numCols);
            const stopCol = this._normalizeCoord(cmd.stop[0], numCols);
            const startRow = this._normalizeCoord(
                cmd.start[1],
                table.rows.length,
            );
            const stopRow = this._normalizeCoord(
                cmd.stop[1],
                table.rows.length,
            );

            if (
                startRow < 0 ||
                stopRow >= table.rows.length ||
                startCol < 0 ||
                stopCol >= numCols ||
                startRow > stopRow ||
                startCol > stopCol
            ) {
                continue;
            }

            const anchorCell = grid[startRow][startCol];
            if (!anchorCell) continue;

            anchorCell.rowspan = Math.max(
                anchorCell.rowspan || 1,
                stopRow - startRow + 1,
            );
            anchorCell.colspan = Math.max(
                anchorCell.colspan || 1,
                stopCol - startCol + 1,
            );

            for (let row = startRow; row <= stopRow; row++) {
                for (let col = startCol; col <= stopCol; col++) {
                    grid[row][col] = anchorCell;
                }
            }
        }

        const processedRows = [];
        for (let rowIdx = 0; rowIdx < grid.length; rowIdx++) {
            const row = [];
            for (let colIdx = 0; colIdx < numCols; colIdx++) {
                const cell = grid[rowIdx][colIdx];
                if (
                    cell &&
                    cell.__anchorRow === rowIdx &&
                    cell.__anchorCol === colIdx
                ) {
                    row.push(cell);
                }
            }
            processedRows.push(row);
        }

        return {
            ...table,
            rows: processedRows,
            __isProcessed: true,
        };
    }

    _getProcessedTable(table, commands) {
        if (!this._processedTableCache.has(table)) {
            this._processedTableCache.set(table, new Map());
        }

        const tableCache = this._processedTableCache.get(table);
        // Use a stable key for commands as they are referentially unstable
        const commandsKey = JSON.stringify(commands);
        if (!tableCache.has(commandsKey)) {
            tableCache.set(
                commandsKey,
                this._createProcessedTable(table, commands),
            );
        }

        return tableCache.get(commandsKey);
    }

    _collectSpanRects(table) {
        const spans = [];
        for (let rowIdx = 0; rowIdx < table.rows.length; rowIdx++) {
            let visualColIdx = 0;
            for (const cell of table.rows[rowIdx]) {
                const colspan = cell.colspan || 1;
                const rowspan = cell.rowspan || 1;
                if (colspan > 1 || rowspan > 1) {
                    spans.push({
                        row: rowIdx,
                        col: visualColIdx,
                        rowspan,
                        colspan,
                    });
                }
                visualColIdx += colspan;
            }
        }
        return spans;
    }

    _drawBoundarySegments(start, lengths, isBlocked, drawSegment) {
        let cursor = start;
        let segmentStart = null;

        for (let index = 0; index < lengths.length; index++) {
            const nextCursor = cursor + lengths[index];
            if (isBlocked(index)) {
                if (segmentStart !== null && cursor > segmentStart) {
                    drawSegment(segmentStart, cursor);
                    segmentStart = null;
                }
            } else if (segmentStart === null) {
                segmentStart = cursor;
            }
            cursor = nextCursor;
        }

        if (segmentStart !== null && cursor > segmentStart) {
            drawSegment(segmentStart, cursor);
        }
    }

    _getNoSplitRanges(table, commands) {
        return commands
            .filter((cmd) => cmd.type === "NOSPLIT")
            .map((cmd) => {
                const startRow = this._normalizeCoord(
                    cmd.start[1],
                    table.rows.length,
                );
                const stopRow = this._normalizeCoord(
                    cmd.stop[1],
                    table.rows.length,
                );
                return {
                    start: Math.max(0, Math.min(startRow, stopRow)),
                    end: Math.min(
                        table.rows.length - 1,
                        Math.max(startRow, stopRow),
                    ),
                };
            })
            .filter((range) => range.start < range.end);
    }

    _isNoSplitBoundary(splitIdx, noSplitRanges) {
        return noSplitRanges.some(
            (range) => splitIdx > range.start && splitIdx <= range.end,
        );
    }

    _getOuterCornerRadius(commands, colWidths, rowHeights) {
        const cornerCmd = commands.find((cmd) => cmd.type === "ROUNDEDCORNERS");
        if (!cornerCmd || !cornerCmd.radii || cornerCmd.radii.length === 0) {
            return 0;
        }

        const positiveRadii = cornerCmd.radii.filter((radius) => radius > 0);
        if (positiveRadii.length === 0) {
            return 0;
        }

        const requestedRadius = Math.min(...positiveRadii);
        const maxAllowed = Math.min(
            colWidths[0] || 0,
            colWidths[colWidths.length - 1] || 0,
            rowHeights[0] || 0,
            rowHeights[rowHeights.length - 1] || 0,
        );

        return Math.min(requestedRadius, maxAllowed / 2);
    }

    _warnUnsupportedCommands(commands) {
        const unsupported = commands.filter(
            (cmd) => cmd.type === "DIRECTION" || cmd.type === "SHAPING",
        );

        for (const cmd of unsupported) {
            const key = JSON.stringify(cmd);
            if (this._warnedUnsupportedCommands.has(key)) {
                continue;
            }
            this._warnedUnsupportedCommands.add(key);
            const detail =
                cmd.type === "DIRECTION"
                    ? `direction=${cmd.direction ?? "null"}`
                    : `shaping=${cmd.shaping ?? "null"}`;
            if (this.diagnostics?.warn) {
                this.diagnostics.warn(
                    `[TableRenderer] Warning: table style command ${cmd.type} (${detail}) is parsed but not implemented.`,
                );
            } else {
                console.warn(
                    `[TableRenderer] Warning: table style command ${cmd.type} (${detail}) is parsed but not implemented.`,
                );
            }
        }
    }

    _cellContainsOnlyNestedTables(cell) {
        if (!cell?.content || cell.content.length === 0) {
            return false;
        }

        return cell.content.every((flowable) => flowable?.type === "table");
    }

    _getCellDefaultPadding(cell, _context) {
        if (this._cellContainsOnlyNestedTables(cell)) {
            return 0;
        }

        return DEFAULT_TABLE_PADDING;
    }

    _cellHasExplicitPadding(cell) {
        return [
            "leftPadding",
            "rightPadding",
            "topPadding",
            "bottomPadding",
        ].some((key) => cell?.[key] != null);
    }

    _finalizeCellStyle(cellStyle, cell, defaultPadding) {
        const style = {
            ...cellStyle,
        };

        if (
            this._cellContainsOnlyNestedTables(cell) &&
            !this._cellHasExplicitPadding(cell)
        ) {
            style.leftPadding = 0;
            style.rightPadding = 0;
            style.topPadding = 0;
            style.bottomPadding = 0;
        }

        if (cell?.leftPadding != null) style.leftPadding = cell.leftPadding;
        if (cell?.rightPadding != null) style.rightPadding = cell.rightPadding;
        if (cell?.topPadding != null) style.topPadding = cell.topPadding;
        if (cell?.bottomPadding != null)
            style.bottomPadding = cell.bottomPadding;
        if (cell?.align) style.align = cell.align;
        if (cell?.valign) style.valign = String(cell.valign).toUpperCase();

        style.leftPadding ??= defaultPadding;
        style.rightPadding ??= defaultPadding;
        style.topPadding ??= defaultPadding;
        style.bottomPadding ??= defaultPadding;

        return style;
    }

    async render(table, x, y, width, context, pageRenderer = null) {
        if (!table.rows || table.rows.length === 0) {
            return (table.spaceBefore || 0) + (table.spaceAfter || 0);
        }

        const styleCommands = this._getStyleCommands(table, context);
        this._warnUnsupportedCommands(styleCommands);
        table = this._getProcessedTable(table, styleCommands);

        const tableHeight = this.calculateHeight(
            table,
            width,
            context,
            pageRenderer,
        );

        if (pageRenderer && pageRenderer.dryRun) {
            return tableHeight;
        }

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

        // Calculate row heights
        const rowHeights = this.calculateRowHeights(
            table,
            colWidths,
            styleCommands,
            context,
            pageRenderer,
        );

        // Grid occupancy for rendering
        const occupancy = new Set();
        const isOccupied = (r, c) => occupancy.has(`${r},${c}`);
        const markOccupied = (r, c, rs, cs) => {
            for (let i = 0; i < rs; i++) {
                for (let j = 0; j < cs; j++) {
                    occupancy.add(`${r + i},${c + j}`);
                }
            }
        };

        // Draw table rows
        for (let rowIdx = 0; rowIdx < table.rows.length; rowIdx++) {
            const row = table.rows[rowIdx];

            // Pass the occupancy tracker and full rowHeights to drawRow
            await this.drawRow(
                row,
                rowIdx,
                tableX,
                currentY,
                colWidths,
                rowHeights,
                styleCommands,
                table.rows.length,
                context,
                isOccupied,
                markOccupied,
                pageRenderer,
            );
            currentY += rowHeights[rowIdx];
        }

        // Draw grid
        this.drawGrid(
            styleCommands,
            tableX,
            y + (table.spaceBefore || 0),
            colWidths,
            rowHeights,
            table.rows.length,
            this._collectSpanRects(table),
        );

        return tableHeight;
    }

    /**
     * Calculate height consumed by a table
     */
    calculateHeight(table, width, context, pageRenderer = null) {
        if (!table.rows || table.rows.length === 0) {
            return (table.spaceBefore || 0) + (table.spaceAfter || 0);
        }

        const styleCommands = this._getStyleCommands(table, context);
        this._warnUnsupportedCommands(styleCommands);
        table = this._getProcessedTable(table, styleCommands);
        const numCols = this.getNumCols(table);
        if (numCols === 0)
            return (table.spaceBefore || 0) + (table.spaceAfter || 0);

        const colWidths = this.calculateColWidths(table, numCols, width);

        const rowHeights = this.calculateRowHeights(
            table,
            colWidths,
            styleCommands,
            context,
            pageRenderer,
        );
        const tableHeight = rowHeights.reduce((a, b) => a + b, 0);

        return (table.spaceBefore || 0) + tableHeight + (table.spaceAfter || 0);
    }

    /**
     * Split table into two parts
     * @returns {Promise<[Object, Object]>} [fittingPart, remainingPart]
     */
    async split(table, width, availableHeight, context, pageRenderer = null) {
        if (!table.rows || table.rows.length <= 1) return null;

        const spaceBefore = table.spaceBefore || 0;
        const netAvailableHeight = availableHeight - spaceBefore;

        const styleCommands = this._getStyleCommands(table, context);
        this._warnUnsupportedCommands(styleCommands);
        table = this._getProcessedTable(table, styleCommands);

        // If even the first row doesn't fit, we can't split here
        if (netAvailableHeight <= MIN_CONTENT_SPACE) return null;

        const numCols = this.getNumCols(table);
        const colWidths = this.calculateColWidths(table, numCols, width);
        const rowHeights = this.calculateRowHeights(
            table,
            colWidths,
            styleCommands,
            context,
            pageRenderer,
        );
        const noSplitRanges = this._getNoSplitRanges(table, styleCommands);

        let currentHeight = 0;
        let splitIdx = 0;

        for (let i = 0; i < rowHeights.length; i++) {
            const nextHeight = currentHeight + rowHeights[i];
            if (nextHeight > netAvailableHeight) {
                break;
            }

            currentHeight = nextHeight;
            const candidateSplit = i + 1;

            if (!this._isNoSplitBoundary(candidateSplit, noSplitRanges)) {
                splitIdx = candidateSplit;
            }
        }

        // If even the first row doesn't fit, we can't split here
        if (splitIdx === 0) return null;

        // Handle repeatRows
        const repeatRows = table.repeatRows || 0;

        const fittingRows = table.rows.slice(0, splitIdx);
        let remainingRows = table.rows.slice(splitIdx);

        if (repeatRows > 0 && splitIdx >= repeatRows) {
            const headerRows = table.rows.slice(0, repeatRows);
            remainingRows = [...headerRows, ...remainingRows];
        }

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
        return Math.max(
            ...table.rows.map((r) => {
                return r.reduce((acc, cell) => acc + (cell.colspan || 1), 0);
            }),
            0,
        );
    }

    calculateColWidths(table, numCols, availableWidth) {
        let colWidths = [];

        if (table.colWidths && table.colWidths.length > 0) {
            let totalFixed = 0;
            let autoCount = 0;
            let percentTotal = 0;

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

            const percentWidth = (availableWidth * percentTotal) / 100;
            const remainingWidth = availableWidth - totalFixed - percentWidth;
            const autoWidth = autoCount > 0 ? remainingWidth / autoCount : 0;

            for (let i = 0; i < numCols; i++) {
                const w = table.colWidths[i];
                if (w === "auto" || w === "*" || w === undefined) {
                    colWidths.push(Math.max(autoWidth, DEFAULT_MIN_COL_WIDTH));
                } else if (typeof w === "string" && w.endsWith("%")) {
                    colWidths.push((availableWidth * parseFloat(w)) / 100);
                } else {
                    colWidths.push(parseFloat(w) || 50);
                }
            }
        } else {
            const colWidth = availableWidth / numCols;
            colWidths = Array(numCols).fill(colWidth);
        }

        return colWidths;
    }

    calculateRowHeights(
        table,
        colWidths,
        commands,
        context,
        pageRenderer = null,
    ) {
        // Include commands in cache key to be safe, although they are usually stable for a table
        const cacheKey = JSON.stringify({ colWidths, commands });
        if (!this._heightCache.has(table)) {
            this._heightCache.set(table, new Map());
        }
        const tableCache = this._heightCache.get(table);
        if (tableCache.has(cacheKey)) {
            return tableCache.get(cacheKey);
        }

        const registry = this._getRendererRegistry(pageRenderer);
        const rowHeights = [];
        const occupancy = new Set();
        const isOccupied = (r, c) => occupancy.has(`${r},${c}`);
        const markOccupied = (r, c, rs, cs) => {
            for (let i = 0; i < rs; i++) {
                for (let j = 0; j < cs; j++) {
                    occupancy.add(`${r + i},${c + j}`);
                }
            }
        };

        for (let rowIdx = 0; rowIdx < table.rows.length; rowIdx++) {
            const row = table.rows[rowIdx];
            let maxHeight = DEFAULT_MIN_ROW_HEIGHT;
            let visualColIdx = 0;

            for (let cellIdx = 0; cellIdx < row.length; cellIdx++) {
                while (isOccupied(rowIdx, visualColIdx)) {
                    visualColIdx++;
                }

                const cell = row[cellIdx];
                const colspan = cell.colspan || 1;
                const rowspan = cell.rowspan || 1;

                markOccupied(rowIdx, visualColIdx, rowspan, colspan);

                const defaultPadding = this._getCellDefaultPadding(
                    cell,
                    context,
                );
                const cellStyle = this._finalizeCellStyle(
                    this.getCellStyle(
                        commands,
                        rowIdx,
                        visualColIdx,
                        table.rows.length,
                        colWidths.length,
                        defaultPadding,
                    ),
                    cell,
                    defaultPadding,
                );

                const padding = {
                    left: cellStyle.leftPadding ?? defaultPadding,
                    right: cellStyle.rightPadding ?? defaultPadding,
                    top: cellStyle.topPadding ?? defaultPadding,
                    bottom: cellStyle.bottomPadding ?? defaultPadding,
                };

                let cellWidth = 0;
                for (let k = 0; k < colspan; k++) {
                    if (visualColIdx + k < colWidths.length) {
                        cellWidth += colWidths[visualColIdx + k];
                    }
                }
                cellWidth = cellWidth - padding.left - padding.right;

                let cellHeight = padding.top + padding.bottom;

                if (cell?.content) {
                    for (const flowable of cell.content) {
                        const renderer = registry?.getRenderer(flowable.type);
                        if (renderer) {
                            const styledFlowable =
                                this._applyCellStyleToFlowable(
                                    flowable,
                                    cellStyle,
                                );
                            cellHeight += renderer.calculateHeight(
                                styledFlowable,
                                cellWidth,
                                context,
                            );
                        } else {
                            cellHeight += FALLBACK_FLOWABLE_HEIGHT;
                        }
                    }
                }

                maxHeight = Math.max(maxHeight, cellHeight / rowspan);
                visualColIdx += colspan;
            }

            if (table.rowHeights?.[rowIdx]) {
                maxHeight = Math.max(maxHeight, table.rowHeights[rowIdx]);
            }

            rowHeights.push(maxHeight);
        }

        tableCache.set(cacheKey, rowHeights);
        return rowHeights;
    }

    _applyCellStyleToFlowable(flowable, cellStyle) {
        if (flowable.type !== "para") return flowable;
        const styledFlowable = { ...flowable };
        if (cellStyle.font) styledFlowable.fontName = cellStyle.font;
        if (cellStyle.fontSize) styledFlowable.fontSize = cellStyle.fontSize;
        if (cellStyle.leading) styledFlowable.leading = cellStyle.leading;
        if (cellStyle.textColor) styledFlowable.textColor = cellStyle.textColor;
        if (cellStyle.align)
            styledFlowable.alignment = cellStyle.align.toLowerCase();
        styledFlowable.spaceBefore = 0;
        styledFlowable.spaceAfter = 0;
        return styledFlowable;
    }

    _resolveStripedBackground(cmd, row, col, numRows, numCols) {
        if (!cmd.colors || cmd.colors.length === 0) return null;
        const startRow =
            cmd.start[1] < 0 ? numRows + cmd.start[1] : cmd.start[1];
        const startCol =
            cmd.start[0] < 0 ? numCols + cmd.start[0] : cmd.start[0];
        const stopRow = cmd.stop[1] < 0 ? numRows + cmd.stop[1] : cmd.stop[1];
        const stopCol = cmd.stop[0] < 0 ? numCols + cmd.stop[0] : cmd.stop[0];

        if (cmd.type === "ROWBACKGROUND") {
            if (
                row < startRow ||
                row > stopRow ||
                col < startCol ||
                col > stopCol
            )
                return null;
            return cmd.colors[(row - startRow) % cmd.colors.length];
        }

        if (cmd.type === "COLBACKGROUND") {
            if (
                col < startCol ||
                col > stopCol ||
                row < startRow ||
                row > stopRow
            )
                return null;
            return cmd.colors[(col - startCol) % cmd.colors.length];
        }

        return null;
    }

    async drawRow(
        row,
        rowIdx,
        tableX,
        y,
        colWidths,
        rowHeights,
        commands,
        numRows,
        context,
        isOccupied,
        markOccupied,
        pageRenderer = null,
    ) {
        let visualColIdx = 0;
        const registry = this._getRendererRegistry(pageRenderer);

        for (let cellIdx = 0; cellIdx < row.length; cellIdx++) {
            while (isOccupied(rowIdx, visualColIdx)) {
                visualColIdx++;
            }

            const cell = row[cellIdx];
            const colspan = cell.colspan || 1;
            const rowspan = cell.rowspan || 1;

            markOccupied(rowIdx, visualColIdx, rowspan, colspan);

            const defaultPadding = this._getCellDefaultPadding(cell, context);
            const cellStyle = this._finalizeCellStyle(
                this.getCellStyle(
                    commands,
                    rowIdx,
                    visualColIdx,
                    numRows,
                    colWidths.length,
                    defaultPadding,
                ),
                cell,
                defaultPadding,
            );

            let currentCellX = tableX;
            for (let i = 0; i < visualColIdx; i++) {
                currentCellX += colWidths[i] || 0;
            }

            let cellWidth = 0;
            for (let k = 0; k < colspan; k++) {
                if (visualColIdx + k < colWidths.length) {
                    cellWidth += colWidths[visualColIdx + k] || 0;
                }
            }

            let totalCellHeight = 0;
            for (let r = 0; r < rowspan; r++) {
                if (rowIdx + r < rowHeights.length) {
                    totalCellHeight += rowHeights[rowIdx + r];
                }
            }

            if (cellStyle.background || cell?.background) {
                const bgColor = parseColor(
                    cellStyle.background || cell.background,
                    context.colors,
                );
                this.doc.save();
                this.applyFillColor(bgColor);
                this.doc
                    .rect(currentCellX, y, cellWidth, totalCellHeight)
                    .fill();
                this.doc.restore();
            }

            if (cell?.content && cell.content.length > 0) {
                const padding = {
                    left: cellStyle.leftPadding ?? defaultPadding,
                    right: cellStyle.rightPadding ?? defaultPadding,
                    top: cellStyle.topPadding ?? defaultPadding,
                    bottom: cellStyle.bottomPadding ?? defaultPadding,
                };

                const contentX = currentCellX + padding.left;
                const contentWidth = cellWidth - padding.left - padding.right;
                const availableContentHeight =
                    totalCellHeight - padding.top - padding.bottom;

                let totalContentHeight = 0;
                for (const flowable of cell.content) {
                    const renderer = registry?.getRenderer(flowable.type);
                    if (renderer) {
                        const styledFlowable = this._applyCellStyleToFlowable(
                            flowable,
                            cellStyle,
                        );
                        totalContentHeight += renderer.calculateHeight(
                            styledFlowable,
                            contentWidth,
                            context,
                        );
                    } else {
                        totalContentHeight += FALLBACK_FLOWABLE_HEIGHT;
                    }
                }

                const valign = (cellStyle.valign || "TOP").toUpperCase();
                let contentY;
                if (valign === "MIDDLE" || valign === "BOTTOM") {
                    // For visual height calculation, we should ideally use the renderer's own logic
                    // but for simplicity we'll use totalContentHeight for now.
                    // Accurate visual height would need trailing metrics from the last flowable.
                    if (valign === "MIDDLE") {
                        contentY =
                            y +
                            padding.top +
                            Math.max(
                                0,
                                (availableContentHeight - totalContentHeight) /
                                    2,
                            );
                    } else {
                        contentY =
                            y +
                            totalCellHeight -
                            padding.bottom -
                            totalContentHeight;
                    }
                } else {
                    contentY = y + padding.top;
                }

                let flowableY = contentY;

                for (const flowable of cell.content) {
                    const renderer = registry?.getRenderer(flowable.type);
                    if (renderer) {
                        const styledFlowable = this._applyCellStyleToFlowable(
                            flowable,
                            cellStyle,
                        );
                        const height = await renderer.render(
                            styledFlowable,
                            contentX,
                            flowableY,
                            contentWidth,
                            context,
                            pageRenderer,
                        );
                        flowableY += height;
                    }
                }
            }

            visualColIdx += colspan;
        }
    }

    getCellStyle(
        commands,
        row,
        col,
        numRows,
        numCols,
        defaultPadding = DEFAULT_TABLE_PADDING,
    ) {
        const style = {
            leftPadding: defaultPadding,
            rightPadding: defaultPadding,
            topPadding: defaultPadding,
            bottomPadding: defaultPadding,
            align: "LEFT",
            valign: "TOP",
        };

        for (const cmd of commands) {
            if (!cmd.start || !cmd.stop) {
                continue;
            }
            if (
                this.cellInRange(
                    row,
                    col,
                    cmd.start,
                    cmd.stop,
                    numRows,
                    numCols,
                )
            ) {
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
                    case "ROWBACKGROUND":
                    case "COLBACKGROUND": {
                        const color = this._resolveStripedBackground(
                            cmd,
                            row,
                            col,
                            numRows,
                            numCols,
                        );
                        if (color) style.background = color;
                        break;
                    }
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

        return (
            row >= startRow &&
            row <= stopRow &&
            col >= startCol &&
            col <= stopCol
        );
    }

    drawGrid(
        commands,
        tableX,
        tableY,
        colWidths,
        rowHeights,
        numRows,
        spanRects = [],
    ) {
        const numCols = colWidths.length;
        const tableWidth = colWidths.reduce((a, b) => a + b, 0);
        const tableHeight = rowHeights.reduce((a, b) => a + b, 0);
        const outerCornerRadius = this._getOuterCornerRadius(
            commands,
            colWidths,
            rowHeights,
        );

        const gridCommands = commands.filter((c) => c.type === "GRID");

        if (gridCommands.length === 0) {
            this.doc.save();
            this.doc.strokeColor("black").lineWidth(0.5);

            let y = tableY;
            for (let row = 0; row <= numRows; row++) {
                if (row === 0 || row === numRows) {
                    if (outerCornerRadius > 0) {
                        continue;
                    }
                    this.doc
                        .moveTo(tableX, y)
                        .lineTo(tableX + tableWidth, y)
                        .stroke();
                } else {
                    const boundaryRow = row - 1;
                    this._drawBoundarySegments(
                        tableX,
                        colWidths,
                        (col) =>
                            spanRects.some(
                                (span) =>
                                    span.row <= boundaryRow &&
                                    span.row + span.rowspan - 1 > boundaryRow &&
                                    col >= span.col &&
                                    col < span.col + span.colspan,
                            ),
                        (x1, x2) =>
                            this.doc.moveTo(x1, y).lineTo(x2, y).stroke(),
                    );
                }
                if (row < numRows) y += rowHeights[row];
            }

            let x = tableX;
            for (let col = 0; col <= numCols; col++) {
                if (col === 0 || col === numCols) {
                    if (outerCornerRadius > 0) {
                        continue;
                    }
                    this.doc
                        .moveTo(x, tableY)
                        .lineTo(x, tableY + tableHeight)
                        .stroke();
                } else {
                    const boundaryCol = col - 1;
                    this._drawBoundarySegments(
                        tableY,
                        rowHeights,
                        (row) =>
                            spanRects.some(
                                (span) =>
                                    span.col <= boundaryCol &&
                                    span.col + span.colspan - 1 > boundaryCol &&
                                    row >= span.row &&
                                    row < span.row + span.rowspan,
                            ),
                        (y1, y2) =>
                            this.doc.moveTo(x, y1).lineTo(x, y2).stroke(),
                    );
                }
                if (col < numCols) x += colWidths[col];
            }

            if (outerCornerRadius > 0) {
                this.doc
                    .roundedRect(
                        tableX,
                        tableY,
                        tableWidth,
                        tableHeight,
                        outerCornerRadius,
                    )
                    .stroke();
            }

            this.doc.restore();
            return;
        }

        for (const cmd of gridCommands) {
            this.doc.save();
            const gridColor = parseColor(cmd.color || "black", {});
            this.applyStrokeColor(gridColor);
            this.doc.lineWidth(cmd.thickness || 0.5);

            const startRow =
                cmd.start[1] < 0 ? numRows + cmd.start[1] : cmd.start[1];
            const startCol =
                cmd.start[0] < 0 ? numCols + cmd.start[0] : cmd.start[0];
            const stopRow =
                cmd.stop[1] < 0 ? numRows + cmd.stop[1] : cmd.stop[1];
            const stopCol =
                cmd.stop[0] < 0 ? numCols + cmd.stop[0] : cmd.stop[0];

            const x1 =
                tableX +
                colWidths.slice(0, startCol).reduce((a, b) => a + b, 0);
            const x2 =
                tableX +
                colWidths.slice(0, stopCol + 1).reduce((a, b) => a + b, 0);
            const y1 =
                tableY +
                rowHeights.slice(0, startRow).reduce((a, b) => a + b, 0);
            const y2 =
                tableY +
                rowHeights.slice(0, stopRow + 1).reduce((a, b) => a + b, 0);

            const kind = cmd.kind || "GRID";
            const isFullTableOutline =
                startRow === 0 &&
                startCol === 0 &&
                stopRow === numRows - 1 &&
                stopCol === numCols - 1;

            if (kind === "BOX" || kind === "OUTLINE" || kind === "GRID") {
                if (outerCornerRadius > 0 && isFullTableOutline) {
                    this.doc
                        .roundedRect(
                            x1,
                            y1,
                            x2 - x1,
                            y2 - y1,
                            outerCornerRadius,
                        )
                        .stroke();
                } else {
                    this.doc.rect(x1, y1, x2 - x1, y2 - y1).stroke();
                }
            }

            if (kind === "GRID" || kind === "INNERGRID") {
                let y = y1;
                for (let row = startRow; row <= stopRow; row++) {
                    if (row > startRow && row <= stopRow) {
                        const boundaryRow = row - 1;
                        this._drawBoundarySegments(
                            x1,
                            colWidths.slice(startCol, stopCol + 1),
                            (offsetCol) => {
                                const col = startCol + offsetCol;
                                return spanRects.some(
                                    (span) =>
                                        span.row <= boundaryRow &&
                                        span.row + span.rowspan - 1 >
                                            boundaryRow &&
                                        col >= span.col &&
                                        col < span.col + span.colspan,
                                );
                            },
                            (segmentX1, segmentX2) =>
                                this.doc
                                    .moveTo(segmentX1, y)
                                    .lineTo(segmentX2, y)
                                    .stroke(),
                        );
                    }
                    if (row < numRows) y += rowHeights[row];
                }

                let x = x1;
                for (let col = startCol; col <= stopCol; col++) {
                    if (col > startCol && col <= stopCol) {
                        const boundaryCol = col - 1;
                        this._drawBoundarySegments(
                            y1,
                            rowHeights.slice(startRow, stopRow + 1),
                            (offsetRow) => {
                                const row = startRow + offsetRow;
                                return spanRects.some(
                                    (span) =>
                                        span.col <= boundaryCol &&
                                        span.col + span.colspan - 1 >
                                            boundaryCol &&
                                        row >= span.row &&
                                        row < span.row + span.rowspan,
                                );
                            },
                            (segmentY1, segmentY2) =>
                                this.doc
                                    .moveTo(x, segmentY1)
                                    .lineTo(x, segmentY2)
                                    .stroke(),
                        );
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
