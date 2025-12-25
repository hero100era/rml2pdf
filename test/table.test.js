import { RML2PDF } from "../src/index.js";

describe("Table Rendering", () => {
    test("renders table with automatic and fixed column widths", async () => {
        const rml = `
        <document>
          <story>
            <blockTable colWidths="50,auto,*">
              <tr>
                <td><para>Fixed</para></td>
                <td><para>Auto</para></td>
                <td><para>Remaining</para></td>
              </tr>
            </blockTable>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
        expect(buffer.length).toBeGreaterThan(0);
    });

    test("renders table with percentage column widths", async () => {
        const rml = `
        <document>
          <story>
            <blockTable colWidths="20%,80%">
              <tr>
                <td><para>20%</para></td>
                <td><para>80%</para></td>
              </tr>
            </blockTable>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
    });

    test("renders table with horizontal alignment", async () => {
        const rml = `
        <document>
          <story>
            <blockTable colWidths="100,100" hAlign="RIGHT">
              <tr>
                <td><para>Right</para></td>
                <td><para>Aligned</para></td>
              </tr>
            </blockTable>
            <blockTable colWidths="100,100" hAlign="CENTER">
              <tr>
                <td><para>Center</para></td>
                <td><para>Aligned</para></td>
              </tr>
            </blockTable>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
    });

    test("applies table styles correctly", async () => {
        const rml = `
        <document>
          <stylesheet>
            <blockTableStyle id="testStyle">
              <blockFont name="Helvetica-Bold" size="12" start="0,0" stop="-1,0"/>
              <blockBackground colorName="lightgrey" start="0,0" stop="-1,0"/>
              <blockAlignment value="CENTER" start="0,0" stop="-1,-1"/>
              <blockValign value="MIDDLE" start="0,0" stop="-1,-1"/>
              <blockGrid thickness="1" colorName="black" start="0,0" stop="-1,-1"/>
            </blockTableStyle>
          </stylesheet>
          <story>
            <blockTable style="testStyle" colWidths="100,100">
              <tr>
                <td>Header 1</td>
                <td>Header 2</td>
              </tr>
              <tr>
                <td><para>Data 1</para></td>
                <td><para>Data 2</para></td>
              </tr>
            </blockTable>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
    });

    test("handles various grid styles", async () => {
        const rml = `
        <document>
          <stylesheet>
            <blockTableStyle id="gridStyle">
              <blockBox thickness="2" colorName="red" start="0,0" stop="-1,-1"/>
              <blockOutline thickness="1" colorName="blue" start="0,0" stop="-1,-1"/>
              <lineAbove thickness="0.5" colorName="green" start="0,0" stop="-1,0"/>
              <lineBelow thickness="0.5" colorName="green" start="0,-1" stop="-1,-1"/>
            </blockTableStyle>
          </stylesheet>
          <story>
            <blockTable style="gridStyle">
              <tr><td>1</td><td>2</td></tr>
              <tr><td>3</td><td>4</td></tr>
            </blockTable>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
    });

    test("handles cell padding", async () => {
        const rml = `
        <document>
          <stylesheet>
            <blockTableStyle id="paddingStyle">
              <blockLeftPadding value="20" start="0,0" stop="-1,-1"/>
              <blockRightPadding value="20" start="0,0" stop="-1,-1"/>
              <blockTopPadding value="10" start="0,0" stop="-1,-1"/>
              <blockBottomPadding value="10" start="0,0" stop="-1,-1"/>
            </blockTableStyle>
          </stylesheet>
          <story>
            <blockTable style="paddingStyle">
              <tr><td>Padded Cell</td></tr>
            </blockTable>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
    });
});
