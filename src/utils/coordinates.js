/**
 * Coordinate transformation utilities for RML to PDF conversion
 *
 * RML (ReportLab) uses bottom-left origin where Y increases upward.
 * PDFKit uses top-left origin where Y increases downward.
 *
 * This module provides centralized utilities to handle coordinate transformations
 * consistently across all renderers.
 */

/**
 * Conversion constants
 */
export const POINTS_TO_MM = 0.3528;
export const MM_TO_POINTS = 2.83464567;

/**
 * Transform Y coordinate from RML (bottom-left origin) to PDF (top-left origin)
 * @param {number} rmlY - Y position in RML coordinates (from bottom)
 * @param {number} pageHeight - Page height in points
 * @returns {number} Y position in PDF coordinates (from top)
 */
export function rmlToPdfY(rmlY, pageHeight) {
    return pageHeight - rmlY;
}

/**
 * Transform a rectangle from RML to PDF coordinate system
 * @param {number} x - X position in points
 * @param {number} rmlY - Y position in RML coordinates (bottom of rectangle)
 * @param {number} width - Width in points
 * @param {number} height - Height in points
 * @param {number} pageHeight - Page height in points
 * @returns {{x: number, y: number, width: number, height: number}} Rectangle in PDF coordinates
 */
export function transformRect(x, rmlY, width, height, pageHeight) {
    return {
        x: x,
        y: rmlToPdfY(rmlY + height, pageHeight),
        width: width,
        height: height,
    };
}

/**
 * Create a Y-coordinate transformer function for a given page height.
 * Convenience wrapper around rmlToPdfY for bulk point transforms.
 * @param {number} pageHeight - Page height in points
 * @returns {function(number): number} Transformer function that takes rmlY and returns pdfY
 */
export function createYTransformer(pageHeight) {
    return (rmlY) => rmlToPdfY(rmlY, pageHeight);
}
