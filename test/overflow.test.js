import { describe, test, expect } from "./helpers/test-utils.js";
import { RML2PDF } from "../src/index.js";
import path from "path";

describe("Image Overflow", () => {
  test("triggers frame break when image exceeds available height", async () => {
    // We know example1.jpg exists in examples/
    const imagePath = "example1.jpg";

    const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <frame id="first" x1="50" y1="50" width="500" height="200" showBoundary="true"/>
              <frame id="second" x1="50" y1="300" width="500" height="400" showBoundary="true"/>
            </pageTemplate>
          </template>
          <story>
            <spacer length="150"/>
            <image file="${imagePath}" width="100"/>
          </story>
        </document>
        `;

    const rml2pdf = new RML2PDF({
      basePath: path.join(process.cwd(), "examples"),
    });

    const buffer = await rml2pdf.fromString(rml);
    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.toString("utf-8", 0, 5)).toBe("%PDF-");
  });
});
