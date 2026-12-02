/**
 * Unit conversion utilities
 */

// Conversion factors to points
const UNIT_FACTORS = {
  pt: 1,
  point: 1,
  points: 1,
  in: 72,
  inch: 72,
  inches: 72,
  cm: 72 / 2.54,
  mm: 72 / 25.4,
  px: 0.75,
  pc: 12,
  pica: 12,
  em: 12,
};

// Standard page sizes in points [width, height]
export const PAGE_SIZES = {
  A0: [2384, 3371],
  A1: [1685, 2384],
  A2: [1190, 1684],
  A3: [842, 1190],
  A4: [595, 842],
  A5: [420, 595],
  A6: [297, 420],
  B0: [2835, 4008],
  B1: [2004, 2835],
  B2: [1417, 2004],
  B3: [1001, 1417],
  B4: [709, 1001],
  B5: [499, 709],
  B6: [354, 499],
  LETTER: [612, 792],
  LEGAL: [612, 1008],
  TABLOID: [792, 1224],
  LEDGER: [1224, 792],
  ELEVENSEVENTEEN: [792, 1224],
  EXECUTIVE: [522, 756],
};

/**
 * Convert value with unit to points
 * @param {string|number} value - Value with optional unit
 * @returns {number} Value in points
 */
export function toPoints(value) {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;

  const str = String(value).trim().toLowerCase();
  if (!str) return 0;

  // Match number with optional sign and unit
  const match = str.match(/^([+-]?\d*\.?\d+)\s*([a-z]*)?$/);
  if (!match) {
    const parsed = parseFloat(str);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  const num = parseFloat(match[1]);
  const unit = match[2] || "pt";
  const factor = Object.hasOwn(UNIT_FACTORS, unit) ? UNIT_FACTORS[unit] : 1;

  return num * factor;
}

/**
 * Parse page size from string or array
 * @param {string|Array} size - Page size name or [width, height]
 * @returns {[number, number]} [width, height] in points
 */
export function parsePageSize(size) {
  if (!size) return [...PAGE_SIZES.A4];

  if (Array.isArray(size)) {
    return [toPoints(size[0]), toPoints(size[1])];
  }

  const upper = String(size).toUpperCase().replace(/\s+/g, "");
  if (Object.hasOwn(PAGE_SIZES, upper)) {
    return [...PAGE_SIZES[upper]];
  }

  // Try parsing as "width,height" or "widthxheight" or "(width, height)"
  const cleanStr = String(size).replace(/[()\s]/g, "");
  const parts = cleanStr.includes(",") ? cleanStr.split(",") : cleanStr.split(/(?:×|(?<!p)x)/i);
  if (parts.length === 2) {
    return [toPoints(parts[0].trim()), toPoints(parts[1].trim())];
  }

  return [...PAGE_SIZES.A4];
}

/**
 * Parse width that might be percentage or absolute
 * @param {string|number} value - Width value
 * @param {number} containerWidth - Container width for percentage calculation
 * @returns {number} Width in points
 */
export function parseWidth(value, containerWidth) {
  if (value === null || value === undefined || value === "") return null;

  const str = String(value).trim();
  if (str.endsWith("%")) {
    return (parseFloat(str) / 100) * containerWidth;
  }

  if (str === "*" || str === "auto") {
    return null; // Auto width
  }

  return toPoints(value);
}
