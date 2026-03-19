import { RML2PDF } from "../src/index.js";
import { toPoints, parsePageSize } from "../src/utils/units.js";
import { parseColor } from "../src/utils/colors.js";
import { fontManager } from "../src/utils/fonts.js";
import PDFDocument from "pdfkit";

describe("RML2PDF", () => {
    describe("Unit Conversion", () => {
        test("converts points", () => {
            expect(toPoints("72pt")).toBe(72);
            expect(toPoints("72")).toBe(72);
            expect(toPoints(72)).toBe(72);
        });

        test("converts inches", () => {
            expect(toPoints("1in")).toBe(72);
            expect(toPoints("2in")).toBe(144);
        });

        test("converts centimeters", () => {
            expect(toPoints("2.54cm")).toBeCloseTo(72, 1);
        });

        test("converts millimeters", () => {
            expect(toPoints("25.4mm")).toBeCloseTo(72, 1);
        });
    });

    describe("Page Size Parsing", () => {
        test("parses named sizes", () => {
            expect(parsePageSize("A4")).toEqual([595, 842]);
            expect(parsePageSize("LETTER")).toEqual([612, 792]);
        });

        test("parses dimensions", () => {
            expect(parsePageSize("612,792")).toEqual([612, 792]);
            expect(parsePageSize("8.5in,11in")).toEqual([612, 792]);
        });
    });

    describe("Color Parsing", () => {
        test("parses named colors", () => {
            expect(parseColor("black")).toBe("#000000");
            expect(parseColor("white")).toBe("#ffffff");
            expect(parseColor("red")).toBe("#ff0000");
        });

        test("passes through hex colors", () => {
            expect(parseColor("#ff0000")).toBe("#ff0000");
            expect(parseColor("#abc")).toBe("#abc");
        });
    });

    describe("Font Resolution", () => {
        test("resolves standard fonts", () => {
            expect(fontManager.resolveFont("Helvetica")).toBe("Helvetica");
            expect(fontManager.resolveFont("Helvetica", true)).toBe(
                "Helvetica-Bold",
            );
            expect(fontManager.resolveFont("Helvetica", false, true)).toBe(
                "Helvetica-Oblique",
            );
            expect(fontManager.resolveFont("Helvetica", true, true)).toBe(
                "Helvetica-BoldOblique",
            );
        });

        test("resolves font aliases", () => {
            expect(fontManager.resolveFont("arial")).toBe("Helvetica");
            expect(fontManager.resolveFont("times")).toBe("Times-Roman");
            expect(fontManager.resolveFont("courier")).toBe("Courier");
        });
    });

    describe("Basic PDF Generation", () => {
        test("generates PDF from minimal RML", async () => {
            const rml = `
        <document>
          <story>
            <para>Hello World</para>
          </story>
        </document>
      `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(buffer.length).toBeGreaterThan(0);
            expect(buffer.toString("utf-8", 0, 5)).toBe("%PDF-");
        });

        test("generates PDF with styles", async () => {
            const rml = `
        <document>
          <stylesheet>
            <paraStyle name="Title" fontName="Helvetica-Bold" fontSize="24" alignment="center"/>
          </stylesheet>
          <story>
            <para style="Title">Test Title</para>
            <para>Normal paragraph</para>
          </story>
        </document>
      `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(buffer.toString("utf-8", 0, 5)).toBe("%PDF-");
        });

        test("generates PDF with page template", async () => {
            const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <pageGraphics>
                <drawString x="72" y="800">Header</drawString>
              </pageGraphics>
              <frame id="main" x1="72" y1="72" width="451" height="700"/>
            </pageTemplate>
          </template>
          <story>
            <para>Content</para>
          </story>
        </document>
      `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
        });

        test("generates PDF with table", async () => {
            const rml = `
        <document>
          <story>
            <blockTable colWidths="100,100">
              <tr>
                <td><para>Cell 1</para></td>
                <td><para>Cell 2</para></td>
              </tr>
              <tr>
                <td><para>Cell 3</para></td>
                <td><para>Cell 4</para></td>
              </tr>
            </blockTable>
          </story>
        </document>
      `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
        });

        test("generates PDF with rich text", async () => {
            const rml = `
        <document>
          <story>
            <para>Normal <b>bold</b> <i>italic</i> <u>underline</u></para>
            <para><font color="red" size="14">Colored large text</font></para>
          </story>
        </document>
      `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
        });

        test("generates PDF with lists", async () => {
            const rml = `
        <document>
          <story>
            <ul>
              <li>Item 1</li>
              <li>Item 2</li>
            </ul>
            <ol>
              <li>First</li>
              <li>Second</li>
            </ol>
          </story>
        </document>
      `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
        });

        test("generates PDF with nested flowables inside list items", async () => {
            const rml = `
        <document>
          <story>
            <ul>
              <li>
                <para>Parent item</para>
                <ul>
                  <li>Nested item</li>
                </ul>
                <pre>code sample</pre>
              </li>
            </ul>
          </story>
        </document>
      `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(buffer.length).toBeGreaterThan(0);
        });

        test("warns when docinit font registrations are unsupported", async () => {
            const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

            try {
                const rml = `
            <document>
              <docinit>
                <registerCidFont faceName="HeiseiMin-W3"/>
              </docinit>
              <story>
                <para>Hello</para>
              </story>
            </document>
          `;

                const rml2pdf = new RML2PDF();
                const buffer = await rml2pdf.fromString(rml);

                expect(buffer).toBeInstanceOf(Buffer);
                expect(warnSpy).toHaveBeenCalledWith(
                    expect.stringContaining("font registrations are parsed but not supported")
                );
            } finally {
                warnSpy.mockRestore();
            }
        });

        test("creates named destinations for bookmarks and bookmarkPage", async () => {
            const destinationSpy = jest
                .spyOn(PDFDocument.prototype, "addNamedDestination")
                .mockImplementation(() => {});

            try {
                const rml = `
            <document>
              <story>
                <bookmark name="section1" title="Section 1"/>
                <para>Section body</para>
                <bookmarkPage name="section2" fit="XYZ" top="120" zoom="1.5"/>
              </story>
            </document>
          `;

                const rml2pdf = new RML2PDF();
                const buffer = await rml2pdf.fromString(rml);

                expect(buffer).toBeInstanceOf(Buffer);
                expect(destinationSpy).toHaveBeenCalledWith(
                    "section1",
                    "XYZ",
                    expect.any(Number),
                    expect.any(Number),
                    null,
                );
                expect(destinationSpy).toHaveBeenCalledWith(
                    "section2",
                    "XYZ",
                    expect.any(Number),
                    120,
                    1.5,
                );
            } finally {
                destinationSpy.mockRestore();
            }
        });
    });

    describe("Parser", () => {
        test("parses document structure", async () => {
            const rml = `
        <document filename="test.pdf">
          <template>
            <pageTemplate id="main">
              <frame id="content" x1="72" y1="72" width="451" height="700"/>
            </pageTemplate>
          </template>
          <stylesheet>
            <paraStyle name="Heading" fontName="Helvetica-Bold" fontSize="16"/>
          </stylesheet>
          <story>
            <para style="Heading">Title</para>
            <spacer length="12"/>
            <para>Content</para>
          </story>
        </document>
      `;

            const rml2pdf = new RML2PDF();
            const parsed = await rml2pdf.parse(rml);

            expect(parsed.filename).toBe("test.pdf");
            expect(parsed.templates).toHaveProperty("main");
            expect(parsed.templates.main.frames).toHaveLength(1);
            expect(parsed.styles).toHaveProperty("Heading");
            expect(parsed.story).toHaveLength(3);
        });
    });
});
