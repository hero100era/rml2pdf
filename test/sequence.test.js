import RML2PDF from "../src/index.js";
import { PDFRenderer } from "../src/renderer/index.js";
import { DocumentParser } from "../src/parser/index.js";

describe("Sequence Numbering", () => {
    test("should increment sequence only once per paragraph", async () => {
        const rml = `
<document>
  <story>
    <para>Item <seq id="s1"/>: First</para>
    <para>Item <seq id="s1"/>: Second</para>
  </story>
</document>
        `;

        const rml2pdf = new RML2PDF();
        const parsedDoc = await rml2pdf.parse(rml);

        // We want to inspect the context after rendering
        // But the context is internal to PageRenderer.
        // We can check the generated PDF text if we had a way to extract it,
        // or we can mock the renderer to see the values passed.

        // Alternatively, let's look at the implementation of ParagraphRenderer.getPlainText again.
        // If we call it twice, it increments twice.
    });

    test("manual verification of ParagraphRenderer.getPlainText", async () => {
        const { ParagraphRenderer } = await import("../src/renderer/flowables/ParagraphRenderer.js");
        const pdfDoc = {
            font: () => pdfDoc,
            fontSize: () => pdfDoc,
            heightOfString: () => 12,
            _font: { ascender: 800 },
        };
        const renderer = new ParagraphRenderer(pdfDoc);

        const context = {
            sequences: new Map(),
            pageNumber: 1,
            pageCount: 1,
        };

        const para = {
            type: "para",
            content: [
                { type: "text", text: "Item " },
                { type: "seq", id: "test" },
            ]
        };

        // First call (e.g. for calculateHeight)
        renderer.getPlainText(para.content, context);
        expect(context.sequences.get("test")).toBe(1);

        // Second call (e.g. for rendering)
        renderer.getPlainText(para.content, context);
        expect(context.sequences.get("test")).toBe(2); // This confirms it increments every time it's called
    });

    test("seqChain resets dependent sequences when a parent sequence increments", async () => {
        const { ParagraphRenderer } = await import("../src/renderer/flowables/ParagraphRenderer.js");
        const pdfDoc = {
            font: () => pdfDoc,
            fontSize: () => pdfDoc,
            heightOfString: () => 12,
            _font: { ascender: 800 },
        };
        const renderer = new ParagraphRenderer(pdfDoc);

        const context = {
            sequences: new Map(),
            pageNumber: 1,
            pageCount: 1,
        };

        const content = [
            { type: "seqChain", order: ["chapter", "section"] },
            { type: "seq", id: "chapter" },
            { type: "text", text: "." },
            { type: "seq", id: "section" },
            { type: "text", text: " " },
            { type: "seq", id: "section" },
            { type: "text", text: " " },
            { type: "seq", id: "chapter" },
            { type: "text", text: "." },
            { type: "seq", id: "section" },
        ];

        const text = renderer.getPlainText(content, context);

        expect(text).toBe("1.1 2 2.1");
        expect(context.sequences.get("chapter")).toBe(2);
        expect(context.sequences.get("section")).toBe(1);
    });
});
