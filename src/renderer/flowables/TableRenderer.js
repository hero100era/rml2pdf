import { parseColor } from "../../utils/colors.js";
import { ColorHelper } from "../../utils/ColorHelper.js";
import { fontManager } from "../../utils/fonts.js";
import {
  DEFAULT_TABLE_PADDING,
  DEFAULT_TABLE_PADDING_LOOSE,
  DEFAULT_MIN_ROW_HEIGHT,
  DEFAULT_MIN_COL_WIDTH,
  DEFAULT_SPACER_LENGTH,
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
    this.colorHelper = new ColorHelper(pdfDoc);
    // Registry will be initialized lazily to avoid circular dependencies if any,
    // although it should be passed in context or initialized here if safe.
    this.rendererRegistry = null;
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

  render(table, x, y, width, context, pageRenderer = null) {
    if (!table.rows || table.rows.length === 0) {
      return (table.spaceBefore || 0) + (table.spaceAfter || 0);
    }

    const tableHeight = this.calculateHeight(table, width, context, pageRenderer);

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

    // Get table style
    const styleCommands = context.tableStyles?.[table.style]?.commands || [];

    // Calculate row heights
    const rowHeights = this.calculateRowHeights(table, colWidths, styleCommands, context, pageRenderer);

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
      this.drawRow(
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
        pageRenderer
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
      table.rows.length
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

    const numCols = this.getNumCols(table);
    if (numCols === 0) return (table.spaceBefore || 0) + (table.spaceAfter || 0);

    const colWidths = this.calculateColWidths(table, numCols, width);
    const styleCommands = context.tableStyles?.[table.style]?.commands || [];

    const rowHeights = this.calculateRowHeights(table, colWidths, styleCommands, context, pageRenderer);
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

    // If even the first row doesn't fit, we can't split here
    if (netAvailableHeight <= MIN_CONTENT_SPACE) return null;

    const numCols = this.getNumCols(table);
    const colWidths = this.calculateColWidths(table, numCols, width);
    const styleCommands = context.tableStyles?.[table.style]?.commands || [];
    const rowHeights = this.calculateRowHeights(table, colWidths, styleCommands, context, pageRenderer);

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
    return Math.max(...table.rows.map((r) => {
      return r.reduce((acc, cell) => acc + (cell.colspan || 1), 0);
    }), 0);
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

  calculateRowHeights(table, colWidths, commands, context, pageRenderer = null) {
    const cacheKey = JSON.stringify(colWidths);
    if (!this._heightCache.has(table)) {
      this._heightCache.set(table, new Map());
    }
    const tableCache = this._heightCache.get(table);
    if (tableCache.has(cacheKey)) {
      return tableCache.get(cacheKey);
    }

    const registry = this._getRendererRegistry(pageRenderer);
    const rowHeights = [];
    const defaultPadding = DEFAULT_TABLE_PADDING;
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

        const cellStyle = this.getCellStyle(commands, rowIdx, visualColIdx, table.rows.length, colWidths.length);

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
              const styledFlowable = this._applyCellStyleToFlowable(flowable, cellStyle);
              cellHeight += renderer.calculateHeight(styledFlowable, cellWidth, context);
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
    if (cellStyle.textColor) styledFlowable.textColor = cellStyle.textColor;
    if (cellStyle.align) styledFlowable.alignment = cellStyle.align.toLowerCase();
    styledFlowable.spaceBefore = 0;
    styledFlowable.spaceAfter = 0;
    return styledFlowable;
  }

  drawRow(row, rowIdx, tableX, y, colWidths, rowHeights, commands, numRows, context, isOccupied, markOccupied, pageRenderer = null) {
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

      const cellStyle = this.getCellStyle(commands, rowIdx, visualColIdx, numRows, colWidths.length);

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
        const bgColor = parseColor(cellStyle.background || cell.background, context.colors);
        this.doc.save();
        this.applyFillColor(bgColor);
        this.doc.rect(currentCellX, y, cellWidth, totalCellHeight).fill();
        this.doc.restore();
      }

      if (cell?.content && cell.content.length > 0) {
        const padding = {
          left: cellStyle.leftPadding ?? DEFAULT_TABLE_PADDING_LOOSE,
          right: cellStyle.rightPadding ?? DEFAULT_TABLE_PADDING_LOOSE,
          top: cellStyle.topPadding ?? DEFAULT_TABLE_PADDING_LOOSE,
          bottom: cellStyle.bottomPadding ?? DEFAULT_TABLE_PADDING_LOOSE,
        };

        const contentX = currentCellX + padding.left;
        const contentWidth = cellWidth - padding.left - padding.right;
        const availableContentHeight = totalCellHeight - padding.top - padding.bottom;

        let totalContentHeight = 0;
        for (const flowable of cell.content) {
          const renderer = registry?.getRenderer(flowable.type);
          if (renderer) {
            const styledFlowable = this._applyCellStyleToFlowable(flowable, cellStyle);
            totalContentHeight += renderer.calculateHeight(styledFlowable, contentWidth, context);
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
                contentY = y + padding.top + Math.max(0, (availableContentHeight - totalContentHeight) / 2);
            } else {
                contentY = y + totalCellHeight - padding.bottom - totalContentHeight;
            }
        } else {
          contentY = y + padding.top;
        }

        let flowableY = contentY;

        for (const flowable of cell.content) {
            const renderer = registry?.getRenderer(flowable.type);
            if (renderer) {
                const styledFlowable = this._applyCellStyleToFlowable(flowable, cellStyle);
                const height = renderer.render(
                    styledFlowable,
                    contentX,
                    flowableY,
                    contentWidth,
                    context,
                    pageRenderer
                );
                flowableY += height;
            }
        }
      }

      visualColIdx += colspan;
    }
  }

  _getParaTrailingMetrics(styledFlowable, context) {
    const style = this.paragraphRenderer.resolveStyle(styledFlowable, context);
    const fontSize = style.fontSize || 10;
    const leading = style.leading || fontSize * 1.2;
    const optionsLineGap = Math.max(0, leading - fontSize);

    try {
      this.doc.font(fontManager.resolveFont(style.fontName)).fontSize(fontSize);
    } catch (_) {
      return { trailingGap: optionsLineGap, descender: 0 };
    }

    const font = this.doc._font;
    const descender = font ? (font.descender / 1000) * fontSize : 0;
    const fontInternalLineGap = font
      ? font.lineHeight(fontSize, true) - font.lineHeight(fontSize, false)
      : 0;

    return {
      trailingGap: fontInternalLineGap + optionsLineGap,
      descender: Math.abs(descender)
    };
  }

  getCellStyle(commands, row, col, numRows, numCols) {
    const style = {
      leftPadding: DEFAULT_TABLE_PADDING,
      rightPadding: DEFAULT_TABLE_PADDING,
      topPadding: DEFAULT_TABLE_PADDING,
      bottomPadding: DEFAULT_TABLE_PADDING,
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

    if (gridCommands.length === 0) {
      this.doc.save();
      this.doc.strokeColor("black").lineWidth(0.5);

      let y = tableY;
      for (let row = 0; row <= numRows; row++) {
        this.doc.moveTo(tableX, y).lineTo(tableX + tableWidth, y).stroke();
        if (row < numRows) y += rowHeights[row];
      }

      let x = tableX;
      for (let col = 0; col <= numCols; col++) {
        this.doc.moveTo(x, tableY).lineTo(x, tableY + tableHeight).stroke();
        if (col < numCols) x += colWidths[col];
      }

      this.doc.restore();
      return;
    }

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
        let y = y1;
        for (let row = startRow; row <= stopRow; row++) {
          if (row > startRow && row <= stopRow) {
            this.doc.moveTo(x1, y).lineTo(x2, y).stroke();
          }
          if (row < numRows) y += rowHeights[row];
        }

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
