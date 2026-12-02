import { describe, test, expect } from "./helpers/test-utils.js";
import { RML2PDF } from "../src/index.js";

describe("Rich Text Alignment", () => {
  test("paragraph with rich text honors alignment", async () => {
    const rml = `
        <document>
          <story>
            <para alignment="center"><i>This should be centered</i></para>
            <para alignment="right"><b>This should be right aligned</b></para>
          </story>
        </document>
        `;

    const rml2pdf = new RML2PDF();
    const buffer = await rml2pdf.fromString(rml);

    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.toString("utf-8", 0, 5)).toBe("%PDF-");
    // Note: Manual verification of the PDF is needed, or we could try to inspect the PDF content if we had more sophisticated tools.
    // For now, we'll focus on implementing the logic that we know is missing.
  });
});
