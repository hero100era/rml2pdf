import { RML2PDF } from "../src/index.js";

describe("Miscellaneous Flowables", () => {
    test("renders spacer and horizontal rule", async () => {
        const rml = `
        <document>
          <story>
            <para>Above Spacer</para>
            <spacer length="36"/>
            <para>Below Spacer</para>
            <hr color="red" thickness="2" width="80%" align="center" spaceBefore="12" spaceAfter="12"/>
            <para>Below HR</para>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
        expect(buffer.length).toBeGreaterThan(0);
    });

    test("renders preformatted text with dedent and styles", async () => {
        const rml = `
        <document>
          <stylesheet>
            <paraStyle name="Code" 
                       fontName="Courier" 
                       fontSize="10" 
                       backColor="lightgrey" 
                       borderColor="black" 
                       borderWidth="0.5" 
                       borderPadding="10"/>
          </stylesheet>
          <story>
            <pre style="Code" dedent="yes">
                def hello_world():
                    print("Hello, world!")
                    return True
            </pre>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
    });
});
