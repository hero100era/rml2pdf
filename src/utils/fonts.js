/**
 * Font management utilities
 */

// Standard PDF fonts
export const STANDARD_FONTS = [
    "Helvetica",
    "Helvetica-Bold",
    "Helvetica-Oblique",
    "Helvetica-BoldOblique",
    "Times-Roman",
    "Times-Bold",
    "Times-Italic",
    "Times-BoldItalic",
    "Courier",
    "Courier-Bold",
    "Courier-Oblique",
    "Courier-BoldOblique",
    "Symbol",
    "ZapfDingbats",
];

// Font family aliases
const FONT_ALIASES = {
    helvetica: "Helvetica",
    arial: "Helvetica",
    "sans-serif": "Helvetica",
    times: "Times-Roman",
    "times new roman": "Times-Roman",
    "times-roman": "Times-Roman",
    serif: "Times-Roman",
    courier: "Courier",
    "courier new": "Courier",
    monospace: "Courier",
};

// Font variant mappings
const FONT_VARIANTS = {
    Helvetica: {
        normal: "Helvetica",
        bold: "Helvetica-Bold",
        italic: "Helvetica-Oblique",
        boldItalic: "Helvetica-BoldOblique",
    },
    "Times-Roman": {
        normal: "Times-Roman",
        bold: "Times-Bold",
        italic: "Times-Italic",
        boldItalic: "Times-BoldItalic",
    },
    Courier: {
        normal: "Courier",
        bold: "Courier-Bold",
        italic: "Courier-Oblique",
        boldItalic: "Courier-BoldOblique",
    },
};

/**
 * Font manager class
 */
export class FontManager {
    constructor() {
        this.customFonts = new Map();
        this.fontFamilies = new Map();
    }

    /**
     * Register a custom font
     */
    registerFont(name, filePath, family = null, options = {}) {
        this.customFonts.set(name, { filePath, family, ...options });

        if (family) {
            if (!this.fontFamilies.has(family)) {
                this.fontFamilies.set(family, {});
            }
            const familyEntry = this.fontFamilies.get(family);
            const key = this.getVariantKey(options.bold, options.italic);
            familyEntry[key] = name;
        }
    }

    /**
     * Register a font family with variants
     */
    registerFontFamily(familyName, variants) {
        const entry = {};
        if (variants.normal) {
            this.customFonts.set(familyName, {
                filePath: variants.normal,
                family: familyName,
                bold: false,
                italic: false,
            });
            entry.normal = familyName;
        }
        if (variants.bold) {
            const name = `${familyName}-Bold`;
            this.customFonts.set(name, {
                filePath: variants.bold,
                family: familyName,
                bold: true,
                italic: false,
            });
            entry.bold = name;
        }
        if (variants.italic) {
            const name = `${familyName}-Italic`;
            this.customFonts.set(name, {
                filePath: variants.italic,
                family: familyName,
                bold: false,
                italic: true,
            });
            entry.italic = name;
        }
        if (variants.boldItalic) {
            const name = `${familyName}-BoldItalic`;
            this.customFonts.set(name, {
                filePath: variants.boldItalic,
                family: familyName,
                bold: true,
                italic: true,
            });
            entry.boldItalic = name;
        }
        this.fontFamilies.set(familyName, entry);
    }

    getVariantKey(bold, italic) {
        if (bold && italic) return "boldItalic";
        if (bold) return "bold";
        if (italic) return "italic";
        return "normal";
    }

    /**
     * Resolve font name with variant
     */
    resolveFont(fontName, bold = false, italic = false) {
        if (!fontName) fontName = "Helvetica";

        // Check if exact font name exists
        if (STANDARD_FONTS.includes(fontName)) {
            return this.getStandardVariant(fontName, bold, italic);
        }

        if (this.customFonts.has(fontName)) {
            // Check if family has variant
            const fontInfo = this.customFonts.get(fontName);
            if (fontInfo.family && this.fontFamilies.has(fontInfo.family)) {
                const variant = this.fontFamilies.get(fontInfo.family)[
                    this.getVariantKey(bold, italic)
                ];
                if (variant) return variant;
            }
            return fontName;
        }

        // Check aliases
        const lower = fontName.toLowerCase();
        if (FONT_ALIASES[lower]) {
            return this.getStandardVariant(FONT_ALIASES[lower], bold, italic);
        }

        // Check custom families
        if (this.fontFamilies.has(fontName)) {
            const variant =
                this.fontFamilies.get(fontName)[
                this.getVariantKey(bold, italic)
                ];
            if (variant) return variant;
        }

        // Default to Helvetica
        return this.getStandardVariant("Helvetica", bold, italic);
    }

    getStandardVariant(baseFontName, bold, italic) {
        if (!bold && !italic) return baseFontName;

        // Normalize base name to family
        let baseFamily = baseFontName;
        if (baseFontName.includes("-")) {
            baseFamily = baseFontName.split("-")[0];
        }

        // Handle Times special case
        if (baseFamily === "Times") baseFamily = "Times-Roman";

        const variants = FONT_VARIANTS[baseFamily] || FONT_VARIANTS.Helvetica;

        // If the base font already implies some variants, we should probably
        // combine them, but for now let's just use the requested ones.
        return variants[this.getVariantKey(bold, italic)] || variants.normal;
    }

    /**
     * Get font file path for registration
     */
    getFontPath(fontName) {
        const info = this.customFonts.get(fontName);
        return info?.filePath || null;
    }

    /**
     * Check if font is standard PDF font
     */
    isStandardFont(fontName) {
        return STANDARD_FONTS.includes(fontName);
    }

    /**
     * Register all known custom fonts with a PDFKit document.
     */
    registerDocumentFonts(doc, diagnostics = null) {
        for (const [name, info] of this.customFonts.entries()) {
            if (info.filePath) {
                try {
                    doc.registerFont(name, info.filePath);
                } catch (error) {
                    if (diagnostics?.warn) {
                        diagnostics.warn(
                            `[FontManager] Warning: failed to register font "${name}" on measurement document:`,
                            error.message,
                        );
                    } else {
                        console.warn(
                            `[FontManager] Warning: failed to register font "${name}" on measurement document:`,
                            error.message,
                        );
                    }
                }
            }
        }
    }
}

// Singleton instance
export const fontManager = new FontManager();
