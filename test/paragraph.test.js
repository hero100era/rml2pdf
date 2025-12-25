import { RML2PDF } from "../src/index.js";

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
});
