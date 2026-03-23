import { RML2PDF } from "../src/index.js";
import PDFDocument from "pdfkit";
import { ParagraphRenderer } from "../src/renderer/flowables/ParagraphRenderer.js";

describe("Paragraph Rendering", () => {
    test("renders rich text formatting tags", async () => {
        const rml = `
        <document>
          <story>
            <para>
              <b>Bold</b>, <i>Italic</i>, <u>Underline</u>, <strike>Strike</strike>,
              <font face="Helvetica-Bold" size="14" color="red">Custom Font</font>,
              <span backColor="yellow">Span with background</span>,
              Superscript<sup>1</sup>, Subscript<sub>2</sub>,
              <link destination="https://example.com" color="blue">Link</link>,
              <br/>Line Break
            </para>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
        expect(buffer.length).toBeGreaterThan(0);
    });

    test("renders dynamic content and sequences", async () => {
        const rml = `
        <document>
          <story>
            <para>Page <pageNumber/> of <pageCount/></para>
            <para>Sequence: <seq id="test"/></para>
            <para>Sequence: <seq id="test"/></para>
            <seqReset id="test"/>
            <para>Reset Sequence: <seq id="test"/></para>
            <setName id="testVar" value="Hello Var"/>
            <para>Variable: <getName id="testVar"/></para>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
    });

    test("seqDefault initializes named sequences without output", async () => {
        const rml = `
        <document>
          <story>
            <para><seqDefault id="chapter"/>Chapter <seq id="chapter"/></para>
            <para>Next <seq id="chapter"/></para>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);

        expect(buffer).toBeInstanceOf(Buffer);
        expect(buffer.length).toBeGreaterThan(0);
    });

    test("renders setLink as an inline hyperlink", async () => {
        const linkSpy = jest
            .spyOn(PDFDocument.prototype, "link")
            .mockImplementation(() => {});

        try {
            const rml = `
        <document>
          <story>
            <para>Before <setLink destination="https://example.com">Example</setLink> After</para>
          </story>
        </document>
        `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(linkSpy).toHaveBeenCalledWith(
                expect.any(Number),
                expect.any(Number),
                expect.any(Number),
                expect.any(Number),
                "https://example.com",
            );
        } finally {
            linkSpy.mockRestore();
        }
    });

    test("renders greek inline runs with the Symbol font", async () => {
        const fontSpy = jest
            .spyOn(PDFDocument.prototype, "font");

        try {
            const rml = `
        <document>
          <story>
            <para>Formula <greek>abgd</greek></para>
          </story>
        </document>
        `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(fontSpy).toHaveBeenCalledWith("Symbol");
        } finally {
            fontSpy.mockRestore();
        }
    });

    test("nobr keeps inline content as a no-break segment", async () => {
        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(`
        <document>
          <story>
            <para>Prefix <nobr>alpha beta</nobr> suffix</para>
          </story>
        </document>
        `);

        const para = parsed.story[0];
        const doc = new PDFDocument({ autoFirstPage: false });
        const renderer = new ParagraphRenderer(doc);
        const style = renderer.resolveStyle(para, parsed);
        const lines = renderer.textLayouter.layoutLines(para.content, 40, style, {
            ...parsed,
            pageNumber: 1,
            pageCount: 1,
            sequences: new Map(),
            aliases: {},
        });

        const noBreakSegment = lines
            .flatMap((line) => line.segments)
            .find((segment) => segment.text === "alpha beta");

        expect(noBreakSegment).toBeDefined();
        expect(noBreakSegment.noBreak).toBe(true);
    });

    test("warns when inline onDraw is parsed but unsupported", async () => {
        const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

        try {
            const rml = `
        <document>
          <story>
            <para>Before <onDraw name="marker" label="x"/> After</para>
          </story>
        </document>
        `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining("inline onDraw")
            );
        } finally {
            warnSpy.mockRestore();
        }
    });

    test("supports inline name definitions with nested text content", async () => {
        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(`
        <document>
          <story>
            <para>The project <name id="version">1.2.0</name> is ready.</para>
            <para>Version: <getName id="version"/></para>
          </story>
        </document>
        `);

        const para = parsed.story[0];
        const doc = new PDFDocument({ autoFirstPage: false });
        const renderer = new ParagraphRenderer(doc);
        const style = renderer.resolveStyle(para, parsed);
        const context = {
            ...parsed,
            pageNumber: 1,
            pageCount: 1,
            sequences: new Map(),
            aliases: {},
        };

        renderer.textLayouter.layoutLines(para.content, 300, style, context);

        expect(context.aliases.version).toBe("1.2.0");
    });

    test("getName uses its default value when no alias exists", async () => {
        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(`
        <document>
          <story>
            <para>Value: <getName id="missing" default="fallback"/></para>
          </story>
        </document>
        `);

        const para = parsed.story[0];
        const doc = new PDFDocument({ autoFirstPage: false });
        const renderer = new ParagraphRenderer(doc);
        const style = renderer.resolveStyle(para, parsed);
        const lines = renderer.textLayouter.layoutLines(para.content, 300, style, {
            ...parsed,
            pageNumber: 1,
            pageCount: 1,
            sequences: new Map(),
            aliases: {},
        });

        const text = lines
            .flatMap((line) => line.segments)
            .filter((segment) => segment.type === "text")
            .map((segment) => segment.text)
            .join("");

        expect(text).toContain("fallback");
    });

    test("getName resolves indexed named values via indexName", async () => {
        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(`
        <document>
          <story>
            <para>Value: <getName id="chapters" indexName="currentChapter" default="missing"/></para>
          </story>
        </document>
        `);

        const para = parsed.story[0];
        const doc = new PDFDocument({ autoFirstPage: false });
        const renderer = new ParagraphRenderer(doc);
        const style = renderer.resolveStyle(para, parsed);
        const lines = renderer.textLayouter.layoutLines(para.content, 300, style, {
            ...parsed,
            pageNumber: 1,
            pageCount: 1,
            sequences: new Map(),
            aliases: {
                currentChapter: "2",
                chapters: {
                    1: "Intro",
                    2: "Methods",
                },
            },
        });

        const text = lines
            .flatMap((line) => line.segments)
            .filter((segment) => segment.type === "text")
            .map((segment) => segment.text)
            .join("");

        expect(text).toContain("Methods");
    });

    test("evalString evaluates nested inline paragraph content", async () => {
        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(`
        <document>
          <story>
            <para>Result: <evalString default="XXXX"><pageNumber/> + 2</evalString></para>
          </story>
        </document>
        `);

        const para = parsed.story[0];
        const doc = new PDFDocument({ autoFirstPage: false });
        const renderer = new ParagraphRenderer(doc);
        const style = renderer.resolveStyle(para, parsed);
        const lines = renderer.textLayouter.layoutLines(para.content, 300, style, {
            ...parsed,
            pageNumber: 3,
            pageCount: 10,
            sequences: new Map(),
            aliases: {},
        });

        const text = lines
            .flatMap((line) => line.segments)
            .filter((segment) => segment.type === "text")
            .map((segment) => segment.text)
            .join("");

        expect(text).toContain("Result: 5");
    });

    test("unichar resolves numeric code points and named entities", async () => {
        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(`
        <document>
          <story>
            <para>A<unichar code="0x2013"/>B<unichar name="nbsp"/>C</para>
          </story>
        </document>
        `);

        const para = parsed.story[0];
        const doc = new PDFDocument({ autoFirstPage: false });
        const renderer = new ParagraphRenderer(doc);
        const style = renderer.resolveStyle(para, parsed);
        const lines = renderer.textLayouter.layoutLines(para.content, 300, style, {
            ...parsed,
            pageNumber: 1,
            pageCount: 1,
            sequences: new Map(),
            aliases: {},
        });

        const text = lines
            .flatMap((line) => line.segments)
            .filter((segment) => segment.type === "text")
            .map((segment) => segment.text)
            .join("");

        expect(text).toContain("A\u2013B");
        expect(text).toContain("B\u00A0C");
    });

    test("seqFormat applies roman and alphabetic numbering", async () => {
        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(`
        <document>
          <story>
            <para>
              <seqFormat id="roman" value="i"/>
              <seqFormat id="alpha" value="A"/>
              <seq id="roman"/> <seq id="roman"/> <seq id="alpha"/> <seq id="alpha"/>
            </para>
          </story>
        </document>
        `);

        const para = parsed.story[0];
        const doc = new PDFDocument({ autoFirstPage: false });
        const renderer = new ParagraphRenderer(doc);
        const style = renderer.resolveStyle(para, parsed);
        const lines = renderer.textLayouter.layoutLines(para.content, 300, style, {
            ...parsed,
            pageNumber: 1,
            pageCount: 1,
            sequences: new Map(),
            aliases: {},
        });

        const text = lines
            .flatMap((line) => line.segments)
            .filter((segment) => segment.type === "text")
            .map((segment) => segment.text)
            .join("");

        expect(text).toContain("ii");
        expect(text).toContain("A");
        expect(text).toContain("B");
    });

    test("warns when inline bullet, img, and index are parsed but unsupported", async () => {
        const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

        try {
            const rml = `
        <document>
          <story>
            <para>
              Before
              <bullet bulletColor="blue"/>
              <img src="example.png" width="12" height="12"/>
              <index name="topics" format="ABC"/>
              After
            </para>
          </story>
        </document>
        `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining("inline bullet")
            );
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining("inline img")
            );
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining("inline index")
            );
        } finally {
            warnSpy.mockRestore();
        }
    });

    test("color inline runs preserve their text color in layout", async () => {
        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(`
        <document>
          <story>
            <para>Normal <color value="red">Alert</color></para>
          </story>
        </document>
        `);

        const para = parsed.story[0];
        const doc = new PDFDocument({ autoFirstPage: false });
        const renderer = new ParagraphRenderer(doc);
        const style = renderer.resolveStyle(para, parsed);
        const lines = renderer.textLayouter.layoutLines(para.content, 300, style, {
            ...parsed,
            pageNumber: 1,
            pageCount: 1,
            sequences: new Map(),
            aliases: {},
        });

        const colorSegment = lines
            .flatMap((line) => line.segments)
            .find((segment) => segment.text === "Alert");

        expect(colorSegment).toBeDefined();
        expect(colorSegment.color).toBe("red");
    });

    test("link inline runs preserve link-specific style overrides", async () => {
        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(`
        <document>
          <story>
            <para>
              <link destination="https://example.com" color="green" fontName="Courier" fontSize="14" underline="no" backColor="yellow">
                Styled Link
              </link>
            </para>
          </story>
        </document>
        `);

        const para = parsed.story[0];
        const doc = new PDFDocument({ autoFirstPage: false });
        const renderer = new ParagraphRenderer(doc);
        const style = renderer.resolveStyle(para, parsed);
        const lines = renderer.textLayouter.layoutLines(para.content, 300, style, {
            ...parsed,
            pageNumber: 1,
            pageCount: 1,
            sequences: new Map(),
            aliases: {},
        });

        const linkSegment = lines
            .flatMap((line) => line.segments)
            .find((segment) => segment.text.includes("Styled Link"));

        expect(linkSegment).toBeDefined();
        expect(linkSegment.color).toBe("green");
        expect(linkSegment.fontName).toBe("Courier");
        expect(linkSegment.fontSize).toBe("14");
        expect(linkSegment.underline).toBe(false);
        expect(linkSegment.backColor).toBe("yellow");
        expect(linkSegment.link).toBe("https://example.com");
    });

    test("inline background colors are rendered for rich text segments", async () => {
        const fillSpy = jest
            .spyOn(PDFDocument.prototype, "fill")
            .mockImplementation(function () { return this; });

        try {
            const rml = `
        <document>
          <story>
            <para><span backColor="yellow">Highlight</span></para>
          </story>
        </document>
        `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(fillSpy).toHaveBeenCalled();
        } finally {
            fillSpy.mockRestore();
        }
    });

    test("underline inline runs preserve underline styling attributes", async () => {
        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(`
        <document>
          <story>
            <para><u color="red" offset="3" width="2">Marked</u></para>
          </story>
        </document>
        `);

        const para = parsed.story[0];
        const doc = new PDFDocument({ autoFirstPage: false });
        const renderer = new ParagraphRenderer(doc);
        const style = renderer.resolveStyle(para, parsed);
        const lines = renderer.textLayouter.layoutLines(para.content, 300, style, {
            ...parsed,
            pageNumber: 1,
            pageCount: 1,
            sequences: new Map(),
            aliases: {},
        });

        const underlineSegment = lines
            .flatMap((line) => line.segments)
            .find((segment) => segment.text === "Marked");

        expect(underlineSegment).toBeDefined();
        expect(underlineSegment.underline).toBe(true);
        expect(underlineSegment.underlineColor).toBe("red");
        expect(underlineSegment.underlineOffset).toBe(3);
        expect(underlineSegment.underlineWidth).toBe(2);
    });

    test("superscript and subscript honor explicit rise and size attributes", async () => {
        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(`
        <document>
          <story>
            <para>Base<sup rise="5" size="6">Up</sup><sub rise="4" size="7">Down</sub></para>
          </story>
        </document>
        `);

        const para = parsed.story[0];
        const doc = new PDFDocument({ autoFirstPage: false });
        const renderer = new ParagraphRenderer(doc);
        const style = renderer.resolveStyle(para, parsed);
        const lines = renderer.textLayouter.layoutLines(para.content, 300, style, {
            ...parsed,
            pageNumber: 1,
            pageCount: 1,
            sequences: new Map(),
            aliases: {},
        });

        const segments = lines.flatMap((line) => line.segments);
        const superscriptSegment = segments.find((segment) => segment.text === "Up");
        const subscriptSegment = segments.find((segment) => segment.text === "Down");

        expect(superscriptSegment).toBeDefined();
        expect(superscriptSegment.fontSize).toBe(6);
        expect(superscriptSegment.rise).toBe(-5);

        expect(subscriptSegment).toBeDefined();
        expect(subscriptSegment.fontSize).toBe(7);
        expect(subscriptSegment.rise).toBe(4);
    });

    test("applies paragraph styles", async () => {
        const rml = `
        <document>
          <stylesheet>
            <paraStyle name="Custom" 
                       fontName="Helvetica-Bold" 
                       fontSize="12" 
                       leading="15" 
                       leftIndent="36" 
                       rightIndent="36" 
                       firstLineIndent="18" 
                       alignment="center"
                       spaceBefore="12"
                       spaceAfter="12"
                       backColor="lightgrey"
                       borderColor="black"
                       borderWidth="1"
                       borderPadding="5"
                       borderRadius="5"/>
          </stylesheet>
          <story>
            <para style="Custom">Styled paragraph with indentation, alignment, and border.</para>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
    });

    test("renders bullets", async () => {
        const rml = `
        <document>
          <stylesheet>
            <paraStyle name="List" bulletFontName="Helvetica" bulletFontSize="10" bulletIndent="18" leftIndent="36"/>
          </stylesheet>
          <story>
            <para style="List" bulletText="•">Bullet Item 1</para>
            <para style="List" bulletText="•">Bullet Item 2</para>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
    });

    test("scaleDown respects maxHeight on tall paragraphs", async () => {
        const repeated = Array.from({ length: 20 }, () => "Scaling line").join("\n");
        const rml = `
        <document>
          <story>
            <para scaleDown="true" maxHeight="72">
${repeated}
            </para>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const parsed = await rml2pdf.parse(rml);
        const para = parsed.story[0];
        const renderer = new ParagraphRenderer(new PDFDocument({ autoFirstPage: false }));
        const height = renderer.calculateHeight(para, 400, parsed);

        expect(height).toBeLessThanOrEqual(72);
    });
});
