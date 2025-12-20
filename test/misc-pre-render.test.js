import PDFDocument from "pdfkit";
import { MiscRenderer } from "../src/renderer/flowables/MiscRenderer.js";

describe("MiscRenderer.renderPre background box alignment", () => {
  test("draws background rect using left/right indents", () => {
    const doc = new PDFDocument({ autoFirstPage: false });

    // Replace rect with a spy implementation that returns an object with fill/stroke
    const fillMock = jest.fn();
    const strokeMock = jest.fn();
    const rectMock = jest.fn(() => ({ fill: fillMock, stroke: strokeMock }));
    doc.rect = rectMock;

    const renderer = new MiscRenderer(doc);

    const style = {
      Code: {
        fontName: "Courier",
        fontSize: 9,
        leading: 11,
        backColor: "#f4f4f4",
        leftIndent: 10,
        rightIndent: 15,
        borderPadding: 6,
        borderWidth: 1,
      },
    };

    const context = { styles: style, colors: {} };

    const pre = {
      type: "pre",
      text: "line1\nline2\nline3",
      style: "Code",
    };

    const x = 50;
    const y = 100;
    const width = 300;

    renderer.renderPre(pre, x, y, width, context);

    // Border box should be drawn at x + leftIndent and with width - leftIndent - rightIndent
    const expectedX = x + style.Code.leftIndent;
    const expectedWidth =
      width - style.Code.leftIndent - style.Code.rightIndent;

    expect(rectMock).toHaveBeenCalled();
    // background rect usually drawn first
    const firstCallArgs = rectMock.mock.calls[0];
    expect(firstCallArgs[0]).toBe(expectedX);
    expect(firstCallArgs[2]).toBe(expectedWidth);

    // Should have filled the background
    expect(fillMock).toHaveBeenCalled();

    // The border stroke is drawn after; verify it was invoked as well
    // (rect should have been called at least twice: fill then stroke)
    expect(rectMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    const secondCallArgs = rectMock.mock.calls[1];
    expect(secondCallArgs[0]).toBe(expectedX);
    expect(secondCallArgs[2]).toBe(expectedWidth);
    expect(strokeMock).toHaveBeenCalled();
  });
});
