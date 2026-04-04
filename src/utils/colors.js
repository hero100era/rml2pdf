/**
 * Color parsing and conversion utilities
 */

// Named colors mapping
const NAMED_COLORS = {
    aliceblue: "#f0f8ff",
    antiquewhite: "#faebd7",
    aqua: "#00ffff",
    aquamarine: "#7fffd4",
    azure: "#f0ffff",
    beige: "#f5f5dc",
    bisque: "#ffe4c4",
    black: "#000000",
    blanchedalmond: "#ffebcd",
    blue: "#0000ff",
    blueviolet: "#8a2be2",
    brown: "#a52a2a",
    burlywood: "#deb887",
    cadetblue: "#5f9ea0",
    chartreuse: "#7fff00",
    chocolate: "#d2691e",
    coral: "#ff7f50",
    cornflower: "#6495ed",
    cornsilk: "#fff8dc",
    crimson: "#dc143c",
    cyan: "#00ffff",
    darkblue: "#00008b",
    darkcyan: "#008b8b",
    darkgoldenrod: "#b8860b",
    darkgray: "#a9a9a9",
    darkgreen: "#006400",
    darkkhaki: "#bdb76b",
    darkmagenta: "#8b008b",
    darkolivegreen: "#556b2f",
    darkorange: "#ff8c00",
    darkorchid: "#9932cc",
    darkred: "#8b0000",
    darksalmon: "#e9967a",
    darkseagreen: "#8fbc8b",
    darkslateblue: "#483d8b",
    darkslategray: "#2f4f4f",
    darkturquoise: "#00ced1",
    darkviolet: "#9400d3",
    deeppink: "#ff1493",
    deepskyblue: "#00bfff",
    dimgray: "#696969",
    dodgerblue: "#1e90ff",
    firebrick: "#b22222",
    floralwhite: "#fffaf0",
    forestgreen: "#228b22",
    fuchsia: "#ff00ff",
    gainsboro: "#dcdcdc",
    ghostwhite: "#f8f8ff",
    gold: "#ffd700",
    goldenrod: "#daa520",
    gray: "#808080",
    grey: "#808080",
    green: "#008000",
    greenyellow: "#adff2f",
    honeydew: "#f0fff0",
    hotpink: "#ff69b4",
    indianred: "#cd5c5c",
    indigo: "#4b0082",
    ivory: "#fffff0",
    khaki: "#f0e68c",
    lavender: "#e6e6fa",
    lavenderblush: "#fff0f5",
    lawngreen: "#7cfc00",
    lemonchiffon: "#fffacd",
    lightblue: "#add8e6",
    lightcoral: "#f08080",
    lightcyan: "#e0ffff",
    lightgoldenrodyellow: "#fafad2",
    lightgreen: "#90ee90",
    lightgrey: "#d3d3d3",
    lightgray: "#d3d3d3",
    lightpink: "#ffb6c1",
    lightsalmon: "#ffa07a",
    lightseagreen: "#20b2aa",
    lightskyblue: "#87cefa",
    lightslategray: "#778899",
    lightsteelblue: "#b0c4de",
    lightyellow: "#ffffe0",
    lime: "#00ff00",
    limegreen: "#32cd32",
    linen: "#faf0e6",
    magenta: "#ff00ff",
    maroon: "#800000",
    mediumaquamarine: "#66cdaa",
    mediumblue: "#0000cd",
    mediumorchid: "#ba55d3",
    mediumpurple: "#9370db",
    mediumseagreen: "#3cb371",
    mediumslateblue: "#7b68ee",
    mediumspringgreen: "#00fa9a",
    mediumturquoise: "#48d1cc",
    mediumvioletred: "#c71585",
    midnightblue: "#191970",
    mintcream: "#f5fffa",
    mistyrose: "#ffe4e1",
    moccasin: "#ffe4b5",
    navajowhite: "#ffdead",
    navy: "#000080",
    oldlace: "#fdf5e6",
    olive: "#808000",
    olivedrab: "#6b8e23",
    orange: "#ffa500",
    orangered: "#ff4500",
    orchid: "#da70d6",
    palegoldenrod: "#eee8aa",
    palegreen: "#98fb98",
    paleturquoise: "#afeeee",
    palevioletred: "#db7093",
    papayawhip: "#ffefd5",
    peachpuff: "#ffdab9",
    peru: "#cd853f",
    pink: "#ffc0cb",
    plum: "#dda0dd",
    powderblue: "#b0e0e6",
    purple: "#800080",
    red: "#ff0000",
    rosybrown: "#bc8f8f",
    royalblue: "#4169e1",
    saddlebrown: "#8b4513",
    salmon: "#fa8072",
    sandybrown: "#f4a460",
    seagreen: "#2e8b57",
    seashell: "#fff5ee",
    sienna: "#a0522d",
    silver: "#c0c0c0",
    skyblue: "#87ceeb",
    slateblue: "#6a5acd",
    slategray: "#708090",
    snow: "#fffafa",
    springgreen: "#00ff7f",
    steelblue: "#4682b4",
    tan: "#d2b48c",
    teal: "#008080",
    thistle: "#d8bfd8",
    tomato: "#ff6347",
    turquoise: "#40e0d0",
    violet: "#ee82ee",
    wheat: "#f5deb3",
    white: "#ffffff",
    whitesmoke: "#f5f5f5",
    yellow: "#ffff00",
    yellowgreen: "#9acd32",
    transparent: "transparent",
};

/**
 * Parse color string to format usable by PDFKit
 * @param {string} color - Color string
 * @param {Object} customColors - Custom color definitions
 * @returns {string|Object} Color value for PDFKit
 */
export function parseColor(color, customColors = {}) {
    if (!color) return null;

    const str = String(color).trim().toLowerCase();

    // Check custom colors first and parse them recursively
    // Use case-insensitive lookup
    const lowerStr = str.toLowerCase();
    const customColorKey = Object.keys(customColors).find(
        (key) => key.toLowerCase() === lowerStr,
    );
    if (customColorKey) {
        return parseColor(customColors[customColorKey], customColors);
    }

    // Check named colors
    if (NAMED_COLORS[str]) {
        return NAMED_COLORS[str];
    }

    // Already a valid hex color
    if (str.startsWith("#")) {
        const hex = str.slice(1);
        // Handle #RRGGBBAA (8-char hex with alpha)
        if (hex.length === 8) {
            const r = parseInt(hex.slice(0, 2), 16);
            const g = parseInt(hex.slice(2, 4), 16);
            const b = parseInt(hex.slice(4, 6), 16);
            const a = parseInt(hex.slice(6, 8), 16);
            const alpha = a / 255;
            return { r: r / 255, g: g / 255, b: b / 255, alpha };
        }
        // Handle #RRGGBB (6-char hex)
        if (hex.length === 6) {
            const r = parseInt(hex.slice(0, 2), 16);
            const g = parseInt(hex.slice(2, 4), 16);
            const b = parseInt(hex.slice(4, 6), 16);
            return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
        }
        return color;
    }

    // Parse space-separated RGB values like "1.0 0.0 0.0" or "255 0 0"
    if (str.includes(" ") && !str.includes("(")) {
        const parts = str.split(/\s+/).map((s) => parseFloat(s.trim()));
        if (parts.length >= 3 && parts.every((n) => !isNaN(n))) {
            const isNormalized = parts.every((n) => n >= 0 && n <= 1);
            if (isNormalized) {
                const r = Math.round(parts[0] * 255);
                const g = Math.round(parts[1] * 255);
                const b = Math.round(parts[2] * 255);
                return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
            }
        }
    }

    // Parse rgb(r, g, b) or rgba(r, g, b, a) format
    if (str.startsWith("rgb")) {
        const match = str.match(
            /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/,
        );
        if (match) {
            const rStr = match[1];
            const gStr = match[2];
            const bStr = match[3];
            const r = parseFloat(rStr);
            const g = parseFloat(gStr);
            const b = parseFloat(bStr);

            // Heuristic to check if values are 0-1 (normalized) or 0-255.
            // We check if any component has a decimal point.
            // IMPORTANT: We only check the RGB components (match[1-3]),
            // as the alpha channel in RGBA often has a decimal point.
            const hasDecimals =
                rStr.includes(".") || gStr.includes(".") || bStr.includes(".");
            const isNormalized = (r <= 1 && g <= 1 && b <= 1) || hasDecimals;

            const rVal = isNormalized ? Math.round(r * 255) : r;
            const gVal = isNormalized ? Math.round(g * 255) : g;
            const bVal = isNormalized ? Math.round(b * 255) : b;
            // Check for alpha in rgba
            if (str.startsWith("rgba")) {
                const alphaMatch = str.match(
                    /rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)/,
                );
                if (alphaMatch) {
                    const alpha = parseFloat(alphaMatch[1]);
                    return {
                        r: rVal / 255,
                        g: gVal / 255,
                        b: bVal / 255,
                        alpha,
                    };
                }
            }
            return `#${rVal.toString(16).padStart(2, "0")}${gVal.toString(16).padStart(2, "0")}${bVal.toString(16).padStart(2, "0")}`;
        }
        return color;
    }

    // Parse cmyka(c, m, y, k, a) format (CMYK with alpha) - MUST come before cmyk
    if (str.startsWith("cmyka")) {
        const match = str.match(
            /cmyka\(?\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/,
        );
        if (match) {
            const c = parseFloat(match[1]);
            const m = parseFloat(match[2]);
            const y = parseFloat(match[3]);
            const k = parseFloat(match[4]);
            const a = parseFloat(match[5]);
            const isPercentage = c > 1 || m > 1 || y > 1 || k > 1;
            const cNorm = isPercentage ? c / 100 : c;
            const mNorm = isPercentage ? m / 100 : m;
            const yNorm = isPercentage ? y / 100 : y;
            const kNorm = isPercentage ? k / 100 : k;
            const alpha = a > 1 ? a / 100 : a;
            const rgb = cmykToRgb(cNorm, mNorm, yNorm, kNorm);
            return { r: rgb.r, g: rgb.g, b: rgb.b, alpha };
        }
        return color;
    }

    // Parse pcmyka(C%, M%, Y%, K%, A%) format (percentage CMYK with alpha) - MUST come before pcmyk
    if (str.startsWith("pcmyka")) {
        const match = str.match(
            /pcmyka\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/,
        );
        if (match) {
            const c = parseFloat(match[1]) / 100;
            const m = parseFloat(match[2]) / 100;
            const y = parseFloat(match[3]) / 100;
            const k = parseFloat(match[4]) / 100;
            const a = parseFloat(match[5]) / 100;
            const rgb = cmykToRgb(c, m, y, k);
            return { r: rgb.r, g: rgb.g, b: rgb.b, alpha: a };
        }
        return color;
    }

    // Parse cmyk(c, m, y, k) format
    if (str.startsWith("cmyk")) {
        const match = str.match(
            /cmyk\(?\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/,
        );
        if (match) {
            const c = parseFloat(match[1]);
            const m = parseFloat(match[2]);
            const y = parseFloat(match[3]);
            const k = parseFloat(match[4]);
            // Check if values are percentages (0-100) or normalized (0-1)
            const isPercentage = c > 1 || m > 1 || y > 1 || k > 1;
            const cNorm = isPercentage ? c / 100 : c;
            const mNorm = isPercentage ? m / 100 : m;
            const yNorm = isPercentage ? y / 100 : y;
            const kNorm = isPercentage ? k / 100 : k;
            return cmykToHex(cNorm, mNorm, yNorm, kNorm);
        }
        return color;
    }

    // Parse pcmyk(C%, M%, Y%, K%) format (percentage CMYK)
    if (str.startsWith("pcmyk")) {
        const match = str.match(
            /pcmyk\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/,
        );
        if (match) {
            const c = parseFloat(match[1]) / 100;
            const m = parseFloat(match[2]) / 100;
            const y = parseFloat(match[3]) / 100;
            const k = parseFloat(match[4]) / 100;
            return cmykToHex(c, m, y, k);
        }
        return color;
    }

    // Try parsing RGB tuple like "0.5,0.5,0.5" or "255,0,0"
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

/**
 * Convert CMYK to RGB object (normalized 0-1)
 * @param {number} c - Cyan (0-1)
 * @param {number} m - Magenta (0-1)
 * @param {number} y - Yellow (0-1)
 * @param {number} k - Key/Black (0-1)
 * @returns {Object} RGB object with r, g, b (0-1)
 */
export function cmykToRgb(c, m, y, k) {
    return {
        r: (1 - c) * (1 - k),
        g: (1 - m) * (1 - k),
        b: (1 - y) * (1 - k),
    };
}

export { NAMED_COLORS };
