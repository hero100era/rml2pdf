import { describe, test, expect } from "bun:test";
import { parseColor, cmykToHex, cmykToRgb, NAMED_COLORS } from "../src/utils/colors.js";

describe("parseColor", () => {
    describe("custom colors", () => {
        test("resolves custom color by id", () => {
            const customColors = { myRed: "#FF0000" };
            expect(parseColor("myRed", customColors)).toBe("#ff0000");
        });

        test("resolves custom color case-insensitively", () => {
            const customColors = { myRed: "#FF0000" };
            expect(parseColor("MYRED", customColors)).toBe("#ff0000");
            expect(parseColor("myred", customColors)).toBe("#ff0000");
        });

        test("resolves custom color with hex value", () => {
            const customColors = { hexRed: "#FF0000" };
            expect(parseColor("hexRed", customColors)).toBe("#ff0000");
        });

        test("resolves custom color with hex alpha", () => {
            const customColors = { hexRedTransparent: "#FF000080" };
            const result = parseColor("hexRedTransparent", customColors);
            expect(result).toEqual({ r: 1, g: 0, b: 0, alpha: 0.5019607843137255 });
        });

        test("resolves custom color with space-separated RGB", () => {
            const customColors = { rgbBrightRed: "1.0 0.0 0.0" };
            expect(parseColor("rgbBrightRed", customColors)).toBe("#ff0000");
        });

        test("resolves custom color with cmyk", () => {
            const customColors = { cmykPureYellow: "cmyk(0.0, 0.0, 1.0, 0.0)" };
            expect(parseColor("cmykPureYellow", customColors)).toBe("#ffff00");
        });

        test("resolves custom color with cmyka", () => {
            const customColors = { cmykaCyanTrans: "cmyka(1.0, 0.0, 0.0, 0.0, 0.5)" };
            const result = parseColor("cmykaCyanTrans", customColors);
            expect(result).toEqual({ r: 0, g: 1, b: 1, alpha: 0.5 });
        });

        test("resolves custom color with pcmyk", () => {
            const customColors = { pcmykSkyBlue: "pcmyk(40, 0, 0, 0)" };
            expect(parseColor("pcmykSkyBlue", customColors)).toBe("#99ffff");
        });

        test("resolves custom color with pcmyka", () => {
            const customColors = { pcmykaSemiRed: "pcmyka(0, 100, 100, 0, 50)" };
            const result = parseColor("pcmykaSemiRed", customColors);
            expect(result).toEqual({ r: 1, g: 0, b: 0, alpha: 0.5 });
        });

        test("resolves nested custom colors", () => {
            const customColors = {
                baseRed: "#FF0000",
                aliasRed: "baseRed"
            };
            expect(parseColor("aliasRed", customColors)).toBe("#ff0000");
        });

        test("returns null for null input", () => {
            expect(parseColor(null)).toBeNull();
        });

        test("returns null for undefined input", () => {
            expect(parseColor(undefined)).toBeNull();
        });
    });

    describe("named colors", () => {
        test("resolves named colors", () => {
            expect(parseColor("red")).toBe("#ff0000");
            expect(parseColor("blue")).toBe("#0000ff");
            expect(parseColor("green")).toBe("#008000");
        });

        test("resolves named color case-insensitively", () => {
            expect(parseColor("RED")).toBe("#ff0000");
            expect(parseColor("Red")).toBe("#ff0000");
        });

        test("resolves transparent", () => {
            expect(parseColor("transparent")).toBe("transparent");
        });
    });

    describe("hex colors", () => {
        test("parses 6-character hex", () => {
            expect(parseColor("#FF0000")).toBe("#ff0000");
            expect(parseColor("#00FF00")).toBe("#00ff00");
            expect(parseColor("#0000FF")).toBe("#0000ff");
        });

        test("parses 6-character hex lowercase", () => {
            expect(parseColor("#ff0000")).toBe("#ff0000");
        });

        test("parses 8-character hex with alpha", () => {
            const result = parseColor("#FF000080");
            expect(result).toEqual({ r: 1, g: 0, b: 0, alpha: 0.5019607843137255 });
        });

        test("returns invalid hex as-is", () => {
            expect(parseColor("#GGG")).toBe("#GGG");
            expect(parseColor("#12")).toBe("#12");
        });
    });

    describe("space-separated RGB", () => {
        test("parses normalized values (0-1)", () => {
            expect(parseColor("1.0 0.0 0.0")).toBe("#ff0000");
            expect(parseColor("0.0 1.0 0.0")).toBe("#00ff00");
            expect(parseColor("0.0 0.0 1.0")).toBe("#0000ff");
        });

        test("returns invalid (non-normalized) as-is", () => {
            expect(parseColor("255 0 0")).toBe("255 0 0");
        });

        test("returns invalid as-is", () => {
            expect(parseColor("1.0 2.0 3.0")).toBe("1.0 2.0 3.0");
        });
    });

    describe("rgb/rgba colors", () => {
        test("parses rgb with 0-1 values", () => {
            expect(parseColor("rgb(1, 0, 0)")).toBe("#ff0000");
            expect(parseColor("rgb(0, 1, 0)")).toBe("#00ff00");
        });

        test("parses rgb with 0-255 values", () => {
            expect(parseColor("rgb(255, 0, 0)")).toBe("#ff0000");
        });

        test("parses rgb with normalized floats", () => {
            expect(parseColor("rgb(1.0, 0.0, 0.0)")).toBe("#ff0000");
        });

        test("parses rgba with alpha", () => {
            const result = parseColor("rgba(1.0, 0.0, 0.0, 0.5)");
            expect(result).toEqual({ r: 1, g: 0, b: 0, alpha: 0.5 });
        });

        test("parses rgba with 0-255 values", () => {
            const result = parseColor("rgba(255, 0, 0, 0.5)");
            expect(result).toEqual({ r: 1, g: 0, b: 0, alpha: 0.5 });
        });
    });

    describe("cmyk colors", () => {
        test("parses cmyk with normalized values", () => {
            expect(parseColor("cmyk(0, 0, 1, 0)")).toBe("#ffff00");
            expect(parseColor("cmyk(1, 0, 0, 0)")).toBe("#00ffff");
            expect(parseColor("cmyk(0, 1, 0, 0)")).toBe("#ff00ff");
            expect(parseColor("cmyk(0, 0, 0, 1)")).toBe("#000000");
        });

        test("parses cmyk with percentage values", () => {
            expect(parseColor("cmyk(0, 0, 100, 0)")).toBe("#ffff00");
        });

        test("parses cmyka with alpha", () => {
            const result = parseColor("cmyka(1, 0, 0, 0, 0.5)");
            expect(result).toEqual({ r: 0, g: 1, b: 1, alpha: 0.5 });
        });

        test("parses pcmyk", () => {
            expect(parseColor("pcmyk(40, 0, 0, 0)")).toBe("#99ffff");
        });

        test("parses pcmyka", () => {
            const result = parseColor("pcmyka(0, 100, 100, 0, 50)");
            expect(result).toEqual({ r: 1, g: 0, b: 0, alpha: 0.5 });
        });
    });

    describe("comma-separated RGB", () => {
        test("parses normalized values", () => {
            expect(parseColor("1, 0, 0")).toBe("#ff0000");
        });

        test("returns invalid (non-normalized) as-is", () => {
            expect(parseColor("255, 0, 0")).toBe("255, 0, 0");
        });

        test("returns invalid as-is", () => {
            expect(parseColor("256, 0, 0")).toBe("256, 0, 0");
        });
    });
});

describe("cmykToHex", () => {
    test("converts pure colors", () => {
        expect(cmykToHex(0, 0, 0, 0)).toBe("#ffffff");
        expect(cmykToHex(0, 0, 0, 1)).toBe("#000000");
        expect(cmykToHex(0, 0, 1, 0)).toBe("#ffff00");
        expect(cmykToHex(1, 0, 0, 0)).toBe("#00ffff");
        expect(cmykToHex(0, 1, 0, 0)).toBe("#ff00ff");
    });

    test("converts mixed colors", () => {
        expect(cmykToHex(0.5, 0.5, 0.5, 0.5)).toBe("#404040");
    });
});

describe("cmykToRgb", () => {
    test("converts pure colors", () => {
        expect(cmykToRgb(0, 0, 0, 0)).toEqual({ r: 1, g: 1, b: 1 });
        expect(cmykToRgb(0, 0, 0, 1)).toEqual({ r: 0, g: 0, b: 0 });
    });

    test("converts cyan", () => {
        expect(cmykToRgb(1, 0, 0, 0)).toEqual({ r: 0, g: 1, b: 1 });
    });
});

describe("NAMED_COLORS", () => {
    test("contains common colors", () => {
        expect(NAMED_COLORS.red).toBe("#ff0000");
        expect(NAMED_COLORS.green).toBe("#008000");
        expect(NAMED_COLORS.blue).toBe("#0000ff");
        expect(NAMED_COLORS.white).toBe("#ffffff");
        expect(NAMED_COLORS.black).toBe("#000000");
    });
});
