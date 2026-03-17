import { describe, test, expect } from "bun:test";
import { ColorHelper } from "../src/utils/ColorHelper.js";

describe("ColorHelper", () => {
    describe("applyFillColor", () => {
        test("applies hex string color", () => {
            let calledWith = null;
            const mockDoc = {
                fillColor: (c) => { calledWith = c; }
            };
            const colorHelper = new ColorHelper(mockDoc);
            colorHelper.applyFillColor("#FF0000");
            expect(calledWith).toBe("#FF0000");
        });

        test("applies object color without alpha", () => {
            let calledWith = null;
            const mockDoc = {
                fillColor: (c) => { calledWith = c; }
            };
            const colorHelper = new ColorHelper(mockDoc);
            colorHelper.applyFillColor({ r: 1, g: 0, b: 0 });
            expect(calledWith).toEqual({ r: 1, g: 0, b: 0 });
        });

        test("applies object color with alpha", () => {
            let calledWith = null;
            let calledWithAlpha = null;
            const mockDoc = {
                fillColor: (c, a) => { calledWith = c; calledWithAlpha = a; }
            };
            const colorHelper = new ColorHelper(mockDoc);
            colorHelper.applyFillColor({ r: 1, g: 0, b: 0, alpha: 0.5 });
            expect(calledWith).toEqual({ r: 1, g: 0, b: 0, alpha: 0.5 });
            expect(calledWithAlpha).toBe(0.5);
        });

        test("applies null color", () => {
            let calledWith = null;
            const mockDoc = {
                fillColor: (c) => { calledWith = c; }
            };
            const colorHelper = new ColorHelper(mockDoc);
            colorHelper.applyFillColor(null);
            expect(calledWith).toBeNull();
        });
    });

    describe("applyStrokeColor", () => {
        test("applies hex string color", () => {
            let calledWith = null;
            const mockDoc = {
                strokeColor: (c) => { calledWith = c; }
            };
            const colorHelper = new ColorHelper(mockDoc);
            colorHelper.applyStrokeColor("#FF0000");
            expect(calledWith).toBe("#FF0000");
        });

        test("applies object color without alpha", () => {
            let calledWith = null;
            const mockDoc = {
                strokeColor: (c) => { calledWith = c; }
            };
            const colorHelper = new ColorHelper(mockDoc);
            colorHelper.applyStrokeColor({ r: 1, g: 0, b: 0 });
            expect(calledWith).toEqual({ r: 1, g: 0, b: 0 });
        });

        test("applies object color with alpha", () => {
            let calledWith = null;
            let calledWithAlpha = null;
            const mockDoc = {
                strokeColor: (c, a) => { calledWith = c; calledWithAlpha = a; }
            };
            const colorHelper = new ColorHelper(mockDoc);
            colorHelper.applyStrokeColor({ r: 1, g: 0, b: 0, alpha: 0.5 });
            expect(calledWith).toEqual({ r: 1, g: 0, b: 0, alpha: 0.5 });
            expect(calledWithAlpha).toBe(0.5);
        });
    });
});
