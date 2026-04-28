import { describe, test, expect } from "bun:test";
import { applyFillColor, applyStrokeColor } from "../src/utils/helpers.js";

describe("applyFillColor", () => {
    test("applies hex string color", () => {
        let calledWith = null;
        const mockDoc = {
            fillColor: (c) => { calledWith = c; }
        };
        applyFillColor(mockDoc, "#FF0000");
        expect(calledWith).toBe("#FF0000");
    });

    test("applies object color without alpha", () => {
        let calledWith = null;
        const mockDoc = {
            fillColor: (c) => { calledWith = c; }
        };
        applyFillColor(mockDoc, { r: 1, g: 0, b: 0 });
        expect(calledWith).toEqual({ r: 1, g: 0, b: 0 });
    });

    test("applies object color with alpha", () => {
        let calledWith = null;
        let calledWithAlpha = null;
        const mockDoc = {
            fillColor: (c, a) => { calledWith = c; calledWithAlpha = a; }
        };
        applyFillColor(mockDoc, { r: 1, g: 0, b: 0, alpha: 0.5 });
        expect(calledWith).toEqual({ r: 1, g: 0, b: 0, alpha: 0.5 });
        expect(calledWithAlpha).toBe(0.5);
    });

    test("applies null color", () => {
        let calledWith = null;
        const mockDoc = {
            fillColor: (c) => { calledWith = c; }
        };
        applyFillColor(mockDoc, null);
        expect(calledWith).toBeNull();
    });
});

describe("applyStrokeColor", () => {
    test("applies hex string color", () => {
        let calledWith = null;
        const mockDoc = {
            strokeColor: (c) => { calledWith = c; }
        };
        applyStrokeColor(mockDoc, "#FF0000");
        expect(calledWith).toBe("#FF0000");
    });

    test("applies object color without alpha", () => {
        let calledWith = null;
        const mockDoc = {
            strokeColor: (c) => { calledWith = c; }
        };
        applyStrokeColor(mockDoc, { r: 1, g: 0, b: 0 });
        expect(calledWith).toEqual({ r: 1, g: 0, b: 0 });
    });

    test("applies object color with alpha", () => {
        let calledWith = null;
        let calledWithAlpha = null;
        const mockDoc = {
            strokeColor: (c, a) => { calledWith = c; calledWithAlpha = a; }
        };
        applyStrokeColor(mockDoc, { r: 1, g: 0, b: 0, alpha: 0.5 });
        expect(calledWith).toEqual({ r: 1, g: 0, b: 0, alpha: 0.5 });
        expect(calledWithAlpha).toBe(0.5);
    });
});
