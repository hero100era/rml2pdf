import { describe, test, expect } from "./helpers/test-utils.js";
import { RML2PDF } from "../src/index.js";
import PDFDocument from "pdfkit";
import { PreRenderer } from "../src/renderer/flowables/PreRenderer.js";

describe("Preformatted Text Overflow", () => {
  test("triggers frame break when pre block exceeds available height", async () => {
    const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <frame id="first" x1="50" y1="50" width="500" height="100" showBoundary="true"/>
              <frame id="second" x1="50" y1="200" width="500" height="400" showBoundary="true"/>
            </pageTemplate>
          </template>
          <story>
            <spacer length="80"/>
            <pre>
              Line 1
              Line 2
              Line 3
              Line 4
            </pre>
          </story>
        </document>
        `;

    const rml2pdf = new RML2PDF();
    const buffer = await rml2pdf.fromString(rml);

    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.toString("utf-8", 0, 5)).toBe("%PDF-");
  });

  test("scaleDown clamps pre blocks to maxHeight", async () => {
    const lines = Array.from({ length: 15 }, (_, index) => `Line ${index + 1}`).join("\n");
    const rml = `
        <document>
          <story>
            <pre scaleDown="true" maxHeight="72">
${lines}
            </pre>
          </story>
        </document>
        `;

    const rml2pdf = new RML2PDF();
    const parsed = await rml2pdf.parse(rml);
    const pre = parsed.story[0];
    const renderer = new PreRenderer(new PDFDocument({ autoFirstPage: false }));
    const height = renderer.calculateHeight(pre, 400, parsed);

    expect(height).toBeLessThanOrEqual(72);
  });
});
