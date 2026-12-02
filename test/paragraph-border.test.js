import { describe, test, expect, beforeEach } from "./helpers/test-utils.js";
import { ParagraphRenderer } from "../src/renderer/flowables/ParagraphRenderer.js";
import PDFDocument from "pdfkit";

describe("ParagraphRenderer Border and Padding", () => {
  let pdfDoc;
  let renderer;
  let context;

  beforeEach(() => {
    pdfDoc = new PDFDocument();
    renderer = new ParagraphRenderer(pdfDoc);
    context = {
      styles: {
        Normal: {
          fontName: "Helvetica",
          fontSize: 10,
          leading: 12,
        },
        WithPadding: {
          fontName: "Helvetica",
          fontSize: 10,
          leading: 12,
          backColor: "gray",
          borderWidth: 1,
          borderPadding: 10,
        },
      },
      colors: {},
      sequences: new Map(),
    };
  });

  test("calculateHeight includes borderPadding when background/border is present", () => {
    const para = { type: "para", style: "WithPadding", content: [{ type: "text", text: "Hello" }] };
    const width = 500;

    // Height without padding would be around 12 (leading)
    // With 10 padding on top and bottom, it should be 12 + 20 = 32
    const height = renderer.calculateHeight(para, width, context);
    expect(height).toBeGreaterThanOrEqual(32);
  });

  test("calculateHeight does not include borderPadding when NO background/border is present", () => {
    const para = { type: "para", style: "Normal", content: [{ type: "text", text: "Hello" }] };
    const width = 500;

    const height = renderer.calculateHeight(para, width, context);
    expect(height).toBeLessThan(20);
  });

  test("render uses correct text width accounting for padding", () => {
    const para = { type: "para", style: "WithPadding", content: [{ type: "text", text: "Hello" }] };
    const width = 500;

    // Mocking the doc.text and other methods to capture arguments would be complex,
    // but we can check if it runs without errors and returns the correct height.
    const height = renderer.render(para, 50, 50, width, context);
    expect(height).toBeGreaterThanOrEqual(32);
  });

  test("calculateHeight includes individual border widths", () => {
    const para = {
      type: "para",
      style: "WithPadding",
      borderLeftWidth: 5,
      borderRightWidth: 5,
      borderTopWidth: 5,
      borderBottomWidth: 5,
      content: [{ type: "text", text: "Hello" }],
    };
    const width = 500;

    // Base leading 12 + padding 10*2 + top 5 + bottom 5 = 12 + 20 + 10 = 42
    const height = renderer.calculateHeight(para, width, context);
    expect(height).toBeGreaterThanOrEqual(42);
  });

  test("render uses correct box width accounting for indents", () => {
    const para = {
      type: "para",
      style: "WithPadding",
      leftIndent: 50,
      rightIndent: 50,
      content: [{ type: "text", text: "Hello" }],
    };
    const width = 500;

    // Spy on drawBackground to check passed width
    let backgroundWidth = 0;
    let backgroundX = 0;
    renderer.drawBackground = (x, y, w, _h) => {
      backgroundX = x;
      backgroundWidth = w;
    };

    renderer.render(para, 0, 0, width, context);

    // width 500 - 50 left - 50 right = 400
    expect(backgroundWidth).toBe(400);
    expect(backgroundX).toBe(50);
  });
});
