import { describe, test, expect } from "./helpers/test-utils.js";
import fs from "node:fs";
import { RML2PDF } from "../src/index.js";

describe("Complete Example", () => {
  test("examples/complete.rml produces a valid xref table", async () => {
    const rml = fs.readFileSync("examples/complete.rml", "utf8");
    const rml2pdf = new RML2PDF({
      compress: true,
      computePageCount: true,
      basePath: "examples",
    });
    const buffer = await rml2pdf.fromString(rml);
    const pdfText = buffer.toString("latin1");
    const objectIds = [...pdfText.matchAll(/(\d+) 0 obj/g)].map((match) => Number(match[1]));
    const duplicateIds = [
      ...new Set(objectIds.filter((id, index) => objectIds.indexOf(id) !== index)),
    ];

    expect(pdfText).not.toContain("000000null");
    expect(duplicateIds).toEqual([]);
  }, 20000);
});
