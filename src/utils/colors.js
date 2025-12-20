/**
 * Color parsing and conversion utilities
 */

// Named colors mapping
const NAMED_COLORS = {
    black: "#000000",
    white: "#ffffff",
    red: "#ff0000",
    green: "#008000",
    blue: "#0000ff",
    yellow: "#ffff00",
    cyan: "#00ffff",
    magenta: "#ff00ff",
    orange: "#ffa500",
    pink: "#ffc0cb",
    purple: "#800080",
    brown: "#a52a2a",
    grey: "#808080",
    gray: "#808080",
    lightgrey: "#d3d3d3",
    lightgray: "#d3d3d3",
    darkgrey: "#404040",
    darkgray: "#404040",
    silver: "#c0c0c0",
    navy: "#000080",
    teal: "#008080",
    olive: "#808000",
    maroon: "#800000",
    lime: "#00ff00",
    aqua: "#00ffff",
    fuchsia: "#ff00ff",
    coral: "#ff7f50",
    gold: "#ffd700",
    indigo: "#4b0082",
    ivory: "#fffff0",
    khaki: "#f0e68c",
    lavender: "#e6e6fa",
    salmon: "#fa8072",
    tan: "#d2b48c",
    violet: "#ee82ee",
    wheat: "#f5deb3",
    transparent: "transparent",
};

/**
 * Parse color string to format usable by PDFKit
 * @param {string} color - Color string
 * @param {Object} customColors - Custom color definitions
 * @returns {string} Color value for PDFKit
 */
export function parseColor(color, customColors = {}) {
    if (!color) return null;

    const str = String(color).trim().toLowerCase();

    // Check custom colors first
    if (customColors[str]) {
        return customColors[str];
    }

    // Check named colors
    if (NAMED_COLORS[str]) {
        return NAMED_COLORS[str];
    }

    // Already a valid color format
    if (str.startsWith("#") || str.startsWith("rgb")) {
        return color;
    }

    // Try parsing RGB tuple like "0.5,0.5,0.5"
    if (str.includes(",")) {
        const parts = str.split(",").map((s) => parseFloat(s.trim()));
        if (parts.length >= 3 && parts.every((n) => !isNaN(n))) {
            // Check if values are 0-1 or 0-255
            const isNormalized = parts.every((n) => n >= 0 && n <= 1);
            if (isNormalized) {
                const r = Math.round(parts[0] * 255);
                const g = Math.round(parts[1] * 255);
                const b = Math.round(parts[2] * 255);
                return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
            }
        }
    }

    return color;
}

/**
 * Convert CMYK to RGB hex
 * @param {number} c - Cyan (0-1)
 * @param {number} m - Magenta (0-1)
 * @param {number} y - Yellow (0-1)
 * @param {number} k - Key/Black (0-1)
 * @returns {string} Hex color
 */
export function cmykToHex(c, m, y, k) {
    const r = Math.round(255 * (1 - c) * (1 - k));
    const g = Math.round(255 * (1 - m) * (1 - k));
    const b = Math.round(255 * (1 - y) * (1 - k));
    return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

export { NAMED_COLORS };
