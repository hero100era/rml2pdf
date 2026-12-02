import { describe, test, expect } from "./helpers/test-utils.js";
import { parsePageSize } from "../src/utils/units.js";
import { PageRenderer } from "../src/renderer/PageRenderer.js";
import PDFDocument from "pdfkit";

describe("Page Size and Template Switching", () => {
  test("parsePageSize handles RML tuple format", () => {
    const size = "(792, 612)";
    const parsed = parsePageSize(size);
    expect(parsed).toEqual([792, 612]);
  });

  test("parsePageSize handles RML tuple with spaces", () => {
    const size = " ( 792 , 612 ) ";
    const parsed = parsePageSize(size);
    expect(parsed).toEqual([792, 612]);
  });

  test("PageRenderer defers addPage and handles template switch", () => {
    const doc = new PDFDocument({ autoFirstPage: false });
    const parsedDoc = {
      templates: {
        main: {
          id: "main",
          pageSize: [595, 842],
          frames: [{ id: "f1", x: 0, y: 0, width: 500, height: 700 }],
        },
        landscape: {
          id: "landscape",
          pageSize: [842, 595],
          frames: [{ id: "f1", x: 0, y: 0, width: 700, height: 500 }],
        },
      },
      defaultTemplate: "main",
      styles: {},
      colors: {},
    };
    const renderer = new PageRenderer(doc, parsedDoc);

    // Start first page (pending)
    renderer.startNewPage();
    expect(renderer.pendingPage).toBe(true);
    expect(doc.bufferedPageRange().count).toBe(0);

    // Switch template while pending
    renderer.renderFlowable({ type: "setNextTemplate", name: "landscape" });
    expect(renderer.currentTemplate.id).toBe("landscape");
    expect(renderer.pendingPage).toBe(true);

    // Render something to trigger page creation
    renderer.renderFlowable({ type: "para", content: [{ type: "text", text: "test" }] });

    expect(doc._pages.length).toBe(1);
    expect(doc.page.width).toBe(842);
    expect(doc.page.height).toBe(595);
  });

  test("PageRenderer applies pageTemplate rotation to the page dictionary", async () => {
    const doc = new PDFDocument({ autoFirstPage: false });
    const parsedDoc = {
      templates: {
        rotated: {
          id: "rotated",
          pageSize: [595, 842],
          rotation: 270,
          frames: [{ id: "f1", x: 0, y: 0, width: 500, height: 700 }],
        },
      },
      defaultTemplate: "rotated",
      styles: {},
      colors: {},
    };

    const renderer = new PageRenderer(doc, parsedDoc);
    await renderer.startNewPage();
    await renderer._ensurePage();

    expect(doc.page.dictionary.data.Rotate).toBe(270);
  });

  test("PageRenderer awaits frame rollover into a new page", async () => {
    const doc = new PDFDocument({ autoFirstPage: false });
    const parsedDoc = {
      templates: {
        main: {
          id: "main",
          pageSize: [595, 842],
          frames: [{ id: "f1", x: 0, y: 0, width: 500, height: 700 }],
        },
      },
      defaultTemplate: "main",
      styles: {},
      colors: {},
    };

    const renderer = new PageRenderer(doc, parsedDoc);
    await renderer.startNewPage();
    await renderer._ensurePage();

    expect(renderer.pageNumber).toBe(1);

    await renderer.setCurrentFrame(99);

    expect(renderer.pageNumber).toBe(2);
    expect(renderer.pendingPage).toBe(true);
    expect(renderer.currentFrameIndex).toBe(0);
  });
});
