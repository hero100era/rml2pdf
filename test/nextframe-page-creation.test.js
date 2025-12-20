import PDFDocument from "pdfkit";
import { PageRenderer } from "../src/renderer/PageRenderer.js";

describe("nextFrame-triggered page creation", () => {
  test("creates a new page when nextFrame causes a page transition during rendering", async () => {
    const doc = new PDFDocument({ autoFirstPage: false });
    const addPageSpy = jest.spyOn(doc, "addPage");

    const parsedDoc = {
      templates: {
        main: {
          pageSize: [200, 300],
          frames: [
            {
              id: "frame1",
              x: 10,
              y: 10,
              width: 180,
              height: 100,
              leftPadding: 0,
              rightPadding: 0,
              topPadding: 0,
              bottomPadding: 0,
              showBoundary: false,
            },
          ],
        },
      },
      defaultTemplate: "main",
      styles: {},
      tableStyles: {},
      colors: {},
      aliases: {},
      fonts: {},
    };

    const pageRenderer = new PageRenderer(doc, parsedDoc);

    // Start the document/page (marks a pending page - will be added on first render)
    pageRenderer.startNewPage();

    // 1) Render a small spacer to force the initial page to be created and consume some space.
    await pageRenderer._renderSpacer({ type: "spacer", length: 50 });

    // The initial call to render should have created the first page
    expect(addPageSpy).toHaveBeenCalledTimes(1);

    // 2) Render a large spacer that will not fit in the remaining space of the current frame.
    // This should trigger nextFrame() inside the render function and (with the fix)
    // ensure the new page is created immediately (doc.addPage called again).
    await pageRenderer._renderSpacer({ type: "spacer", length: 200 });

    // addPage should have been called a second time when the large spacer triggered a new page
    expect(addPageSpy).toHaveBeenCalledTimes(2);

    // After the operation, there should be no pending page left
    expect(pageRenderer.pendingPage).toBe(false);

    // Clean up the PDF document stream
    doc.end();
  });
});
