import { RML2PDF } from "../src/index.js";
import { toPoints, parsePageSize } from "../src/utils/units.js";
import { parseColor } from "../src/utils/colors.js";
import { fontManager } from "../src/utils/fonts.js";
import PDFDocument from "pdfkit";
import { PageRenderer } from "../src/renderer/PageRenderer.js";
import { ListRenderer } from "../src/renderer/flowables/ListRenderer.js";
import { ContainerRenderer } from "../src/renderer/flowables/ContainerRenderer.js";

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

        test("awaits async child flowables inside list items", async () => {
            const doc = new PDFDocument();
            const renderer = new ListRenderer(doc);
            const asyncChildRenderer = {
                calculateHeight: jest.fn(() => 24),
                render: jest.fn(async () => 24),
            };
            const pageRenderer = {
                dryRun: false,
                rendererRegistry: {
                    getRenderer: jest.fn((type) => (type === "illustration" ? asyncChildRenderer : null)),
                },
            };
            const list = {
                items: [
                    {
                        content: [{ type: "illustration" }],
                    },
                ],
                start: 1,
                spaceBefore: 0,
                spaceAfter: 0,
            };

            const height = await renderer.render(list, 0, 0, 200, { colors: {} }, pageRenderer);

            expect(height).toBe(24);
            expect(asyncChildRenderer.render).toHaveBeenCalledTimes(1);
        });

        test("parses stylesheet listStyle definitions and applies them to lists", async () => {
            const rml = `
        <document>
          <stylesheet>
            <listStyle
              name="romanList"
              bulletType="i"
              bulletFontName="Helvetica"
              bulletFontSize="11"
              leftIndent="24"
              bulletColor="red"
              spaceBefore="6"
              spaceAfter="8"
            />
          </stylesheet>
          <story>
            <ol style="romanList">
              <li>First</li>
              <li bulletColor="blue">Second</li>
            </ol>
          </story>
        </document>
      `;

            const rml2pdf = new RML2PDF();
            const parsed = await rml2pdf.parse(rml);
            const [list] = parsed.story;

            expect(parsed.listStyles.romanList).toMatchObject({
                bulletType: "i",
                bulletFontName: "Helvetica",
                bulletFontSize: 11,
                leftIndent: 24,
                bulletColor: "red",
                spaceBefore: 6,
                spaceAfter: 8,
            });
            expect(list).toMatchObject({
                type: "list",
                bulletType: "i",
                bulletFontName: "Helvetica",
                bulletFontSize: 11,
                leftIndent: 24,
                bulletColor: "red",
                spaceBefore: 6,
                spaceAfter: 8,
            });
            expect(list.items[1]).toMatchObject({
                bulletColor: "blue",
            });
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

        test("parses docinit metadata, colors, font registrations, and mappings", async () => {
            const rml = `
            <document>
              <docinit
                title="Quarterly Report"
                author="Rina"
                subject="Operations"
                keywords="shipping,report"
                creator="tests"
                producer="rml2pdf"
                creationDate="2024-02-03T04:05:06Z"
              >
                <color id="brand" RGB="0.1,0.2,0.3"/>
                <registerTTFont faceName="Body" fileName="fonts/body.ttf"/>
                <registerFontFamily name="BodyFamily" normal="Body" bold="Body-Bold"/>
                <registerCidFont faceName="HeiseiMin-W3"/>
                <addMapping faceName="BodyFamily" bold="1" italic="0" psName="Body-Bold"/>
              </docinit>
              <story>
                <para>Hello</para>
              </story>
            </document>
          `;

            const rml2pdf = new RML2PDF();
            const parsed = await rml2pdf.parse(rml);

            expect(parsed.info).toMatchObject({
                Title: "Quarterly Report",
                Author: "Rina",
                Subject: "Operations",
                Keywords: "shipping,report",
                Creator: "tests",
                Producer: "rml2pdf",
            });
            expect(parsed.info.CreationDate.toISOString()).toBe("2024-02-03T04:05:06.000Z");
            expect(parsed.colors.brand).toBe("rgb(26, 51, 77)");
            expect(parsed.fontRegistrations).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        type: "ttf",
                        faceName: "Body",
                        fileName: "fonts/body.ttf",
                    }),
                    expect.objectContaining({
                        type: "family",
                        name: "BodyFamily",
                        normal: "Body",
                        bold: "Body-Bold",
                    }),
                    expect.objectContaining({
                        type: "cid",
                        faceName: "HeiseiMin-W3",
                    }),
                ]),
            );
            expect(parsed.fontMappings).toEqual([
                {
                    faceName: "BodyFamily",
                    bold: 1,
                    italic: 0,
                    psName: "Body-Bold",
                },
            ]);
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

        test("stores indexed namedString values using indexName", async () => {
            const parsedDoc = {
                styles: {},
                tableStyles: {},
                colors: {},
                aliases: { currentKey: "chapter-1" },
                templates: {
                    default: {
                        id: "default",
                        pageSize: [595, 842],
                        rotation: 0,
                        frames: [{ id: "default", x: 72, y: 72, width: 451, height: 698 }],
                    },
                },
                defaultTemplate: "default",
            };

            const doc = new PDFDocument({ autoFirstPage: false });
            const pageRenderer = new PageRenderer(doc, parsedDoc, {});

            await pageRenderer.renderFlowable({
                type: "namedString",
                id: "chapters",
                indexName: "currentKey",
                value: "Introduction",
            });

            expect(pageRenderer.context.aliases.chapters).toEqual({
                "chapter-1": "Introduction",
            });
        });

        test("namedString with new=1 only assigns the first flat value", async () => {
            const parsedDoc = {
                styles: {},
                tableStyles: {},
                colors: {},
                aliases: {},
                templates: {
                    default: {
                        id: "default",
                        pageSize: [595, 842],
                        rotation: 0,
                        frames: [{ id: "default", x: 72, y: 72, width: 451, height: 698 }],
                    },
                },
                defaultTemplate: "default",
            };

            const doc = new PDFDocument({ autoFirstPage: false });
            const pageRenderer = new PageRenderer(doc, parsedDoc, {});

            await pageRenderer.renderFlowable({
                type: "namedString",
                id: "version",
                value: "1.0",
                newOnly: true,
            });
            await pageRenderer.renderFlowable({
                type: "namedString",
                id: "version",
                value: "2.0",
                newOnly: true,
            });

            expect(pageRenderer.context.aliases.version).toBe("1.0");
        });

        test("namedString with new=1 only assigns the first indexed value per key", async () => {
            const parsedDoc = {
                styles: {},
                tableStyles: {},
                colors: {},
                aliases: { currentKey: "chapter-1" },
                templates: {
                    default: {
                        id: "default",
                        pageSize: [595, 842],
                        rotation: 0,
                        frames: [{ id: "default", x: 72, y: 72, width: 451, height: 698 }],
                    },
                },
                defaultTemplate: "default",
            };

            const doc = new PDFDocument({ autoFirstPage: false });
            const pageRenderer = new PageRenderer(doc, parsedDoc, {});

            await pageRenderer.renderFlowable({
                type: "namedString",
                id: "chapters",
                indexName: "currentKey",
                value: "Introduction",
                newOnly: true,
            });
            await pageRenderer.renderFlowable({
                type: "namedString",
                id: "chapters",
                indexName: "currentKey",
                value: "Replacement",
                newOnly: true,
            });

            expect(pageRenderer.context.aliases.chapters).toEqual({
                "chapter-1": "Introduction",
            });
        });

        test("namedString evaluates nested string-form content at render time", async () => {
            const parsedDoc = {
                styles: {
                    Normal: {
                        fontName: "Helvetica",
                        fontSize: 10,
                        leading: 12,
                        textColor: "black",
                    },
                },
                tableStyles: {},
                colors: {},
                aliases: {},
                templates: {
                    default: {
                        id: "default",
                        pageSize: [595, 842],
                        rotation: 0,
                        frames: [{ id: "default", x: 72, y: 72, width: 451, height: 698 }],
                    },
                },
                defaultTemplate: "default",
            };

            const doc = new PDFDocument({ autoFirstPage: false });
            const pageRenderer = new PageRenderer(doc, parsedDoc, {});
            pageRenderer.context.pageNumber = 3;

            await pageRenderer.renderFlowable({
                type: "namedString",
                id: "intro",
                content: [
                    { type: "text", text: "Starts on " },
                    { type: "pageNumber" },
                ],
                value: "Starts on 3",
            });

            expect(pageRenderer.context.aliases.intro).toBe("Starts on 3");
        });

        test("warns when namedString discard=1 is parsed without distinct renderer behavior", async () => {
            const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

            try {
                const rml = `
            <document>
              <story>
                <namedString id="chapter" discard="1">Intro</namedString>
                <para><getName id="chapter"/></para>
              </story>
            </document>
          `;

                const rml2pdf = new RML2PDF();
                const buffer = await rml2pdf.fromString(rml);

                expect(buffer).toBeInstanceOf(Buffer);
                expect(warnSpy).toHaveBeenCalledWith(
                    expect.stringContaining("namedString discard")
                );
            } finally {
                warnSpy.mockRestore();
            }
        });

        test("namedString can resolve nested getName references before storing", async () => {
            const rml = `
            <document>
              <story>
                <namedString id="chapterTitle">Overview</namedString>
                <namedString id="header">Chapter: <getName id="chapterTitle"/></namedString>
                <para><getName id="header"/></para>
              </story>
            </document>
          `;

            const rml2pdf = new RML2PDF();
            const parsed = await rml2pdf.parse(rml);
            const headerString = parsed.story.find((element) => element.type === "namedString" && element.id === "header");

            expect(headerString.content).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ type: "getName", id: "chapterTitle" }),
                ])
            );
        });

        test("warns when showIndex is parsed but unsupported", async () => {
            const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

            try {
                const rml = `
            <document>
              <story>
                <showIndex name="topics" dot="." style="Normal"/>
              </story>
            </document>
          `;

                const rml2pdf = new RML2PDF();
                const parsed = await rml2pdf.parse(rml);
                expect(parsed.story).toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({ type: "showIndex", name: "topics" }),
                    ])
                );

                const buffer = await rml2pdf.fromString(rml);
                expect(buffer).toBeInstanceOf(Buffer);
                expect(warnSpy).toHaveBeenCalledWith(
                    expect.stringContaining("showIndex")
                );
            } finally {
                warnSpy.mockRestore();
            }
        });

        test("story-level name defines an alias for later getName use", async () => {
            const rml = `
            <document>
              <story>
                <name id="chapterTitle" value="Overview"/>
                <para><getName id="chapterTitle"/></para>
              </story>
            </document>
          `;

            const rml2pdf = new RML2PDF();
            const parsed = await rml2pdf.parse(rml);

            expect(parsed.story).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        type: "name",
                        id: "chapterTitle",
                        value: "Overview",
                    }),
                ])
            );

            const buffer = await rml2pdf.fromString(rml);
            expect(buffer).toBeInstanceOf(Buffer);
        });

        test("warns when an unsupported top-level story flowable is ignored", async () => {
            const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

            try {
                const rml = `
            <document>
              <story>
                <switchTemplate name="alt"/>
                <para>Hello</para>
              </story>
            </document>
          `;

                const rml2pdf = new RML2PDF();
                const parsed = await rml2pdf.parse(rml);
                expect(parsed.story).toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({ type: "para" }),
                    ])
                );
                expect(parsed.story).not.toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({ type: "switchTemplate" }),
                    ])
                );
                expect(warnSpy).toHaveBeenCalledWith(
                    expect.stringContaining("<switchTemplate>")
                );
            } finally {
                warnSpy.mockRestore();
            }
        });

        test("warns when an unsupported nested story flowable is ignored", async () => {
            const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

            try {
                const rml = `
            <document>
              <story>
                <keepTogether>
                  <para>One</para>
                  <switchTemplate name="alt"/>
                </keepTogether>
              </story>
            </document>
          `;

                const rml2pdf = new RML2PDF();
                const parsed = await rml2pdf.parse(rml);
                const keepTogether = parsed.story.find((element) => element.type === "keepTogether");

                expect(keepTogether).toBeDefined();
                expect(keepTogether.children).toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({ type: "para" }),
                    ])
                );
                expect(keepTogether.children).not.toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({ type: "switchTemplate" }),
                    ])
                );
                expect(warnSpy).toHaveBeenCalledWith(
                    expect.stringContaining("<switchTemplate>")
                );
            } finally {
                warnSpy.mockRestore();
            }
        });

        test("story-level seqReset and setName are parsed as supported control flowables", async () => {
            const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

            try {
                const rml = `
            <document>
              <story>
                <setName id="greeting" value="Hello"/>
                <seqReset id="section"/>
                <para><getName id="greeting"/> <seq id="section"/></para>
              </story>
            </document>
          `;

                const rml2pdf = new RML2PDF();
                const parsed = await rml2pdf.parse(rml);

                expect(parsed.story).toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({ type: "setName", id: "greeting", value: "Hello" }),
                        expect.objectContaining({ type: "seqReset", id: "section" }),
                    ])
                );
                expect(warnSpy).not.toHaveBeenCalledWith(
                    expect.stringContaining("<setName>")
                );
                expect(warnSpy).not.toHaveBeenCalledWith(
                    expect.stringContaining("<seqReset>")
                );

                const buffer = await rml2pdf.fromString(rml);
                expect(buffer).toBeInstanceOf(Buffer);
            } finally {
                warnSpy.mockRestore();
            }
        });

        test("applies keepWithNext by batching flowables into keepTogether", async () => {
            const keepTogetherSpy = jest
                .spyOn(ContainerRenderer.prototype, "_renderKeepTogether");

            try {
                const rml = `
            <document>
              <stylesheet>
                <paraStyle name="Heading" fontName="Helvetica-Bold" keepWithNext="1"/>
              </stylesheet>
              <story>
                <para style="Heading">Heading</para>
                <para>Body paragraph</para>
              </story>
            </document>
          `;

                const rml2pdf = new RML2PDF();
                const buffer = await rml2pdf.fromString(rml);

                expect(buffer).toBeInstanceOf(Buffer);
                expect(keepTogetherSpy).toHaveBeenCalledWith(
                    expect.objectContaining({
                        type: "keepTogether",
                        children: expect.arrayContaining([
                            expect.objectContaining({ style: "Heading" }),
                            expect.objectContaining({ type: "para" }),
                        ]),
                    }),
                    expect.any(Number),
                    expect.any(Number),
                    expect.any(Number),
                    expect.any(Object),
                    expect.any(Object)
                );
            } finally {
                keepTogetherSpy.mockRestore();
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

        test("maps h4-h6 to distinct default heading styles", async () => {
            const rml = `
        <document>
          <story>
            <h4>Heading Four</h4>
            <h5>Heading Five</h5>
            <h6>Heading Six</h6>
          </story>
        </document>
      `;

            const rml2pdf = new RML2PDF();
            const parsed = await rml2pdf.parse(rml);

            expect(parsed.story[0].style).toBe("Heading4");
            expect(parsed.story[1].style).toBe("Heading5");
            expect(parsed.story[2].style).toBe("Heading6");
            expect(parsed.styles.Heading4.fontSize).toBeGreaterThan(parsed.styles.Heading5.fontSize);
            expect(parsed.styles.Heading5.fontSize).toBeGreaterThan(parsed.styles.Heading6.fontSize);
        });

        test("parses container flowables in document order", async () => {
            const rml = `
        <document>
          <story>
            <keepTogether>
              <para>First</para>
              <spacer length="12"/>
              <para>Second</para>
            </keepTogether>
          </story>
        </document>
      `;

            const rml2pdf = new RML2PDF();
            const parsed = await rml2pdf.parse(rml);

            expect(parsed.story).toHaveLength(1);
            expect(parsed.story[0]).toMatchObject({
                type: "keepTogether",
                children: [
                    expect.objectContaining({ type: "para" }),
                    expect.objectContaining({ type: "spacer", length: 12 }),
                    expect.objectContaining({ type: "para" }),
                ],
            });
        });
    });
});
