import { RML2PDF } from "../src/index.js";

describe("Form Fields Rendering", () => {
    test("renders checkBox, textBox and letterBoxes in pageGraphics", async () => {
        const rml = `
        <document>
          <stylesheet>
            <boxStyle name="custom"
              fontName="Helvetica-Bold"
              fontSize="12"
              backColor="yellow"
              strokeColor="red"
              strokeWidth="2"
              textColor="blue"
            />
          </stylesheet>
          <template>
            <pageTemplate id="main">
              <pageGraphics>
                <checkBox x="72" y="700" checked="1" label="Checked Box" boxStyle="custom"/>
                <checkBox x="72" y="670" checked="0" label="Unchecked Box"/>
                
                <textBox x="72" y="600" width="200" height="30" boxStyle="custom" label="Text Box">Sample Text</textBox>
                <textBox x="72" y="550" width="200" height="30" shrinkToFit="1">This is a long text that should shrink to fit if it was longer than the box width but it's not quite enough yet so let's add more.</textBox>
                
                <letterBoxes x="72" y="450" width="120" height="20" count="10" boxStyle="custom">HELLO</letterBoxes>
                <letterBoxes x="72" y="400" width="120" height="20" count="10" combHeight="0.5">WORLD</letterBoxes>
              </pageGraphics>
              <frame id="main" x1="72" y1="72" width="451" height="300"/>
            </pageTemplate>
          </template>
          <story>
            <para>Form Fields Test</para>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
        expect(buffer.length).toBeGreaterThan(0);
    });

    test("renders form fields in illustration", async () => {
        const rml = `
        <document>
          <story>
            <illustration width="200" height="200" borderStrokeWidth="1">
              <checkBox x="10" y="170" checked="1" label="Illust. Check"/>
              <textBox x="10" y="100" width="100" height="30">Illust. Text</textBox>
              <letterBoxes x="10" y="50" width="100" height="20" count="5">ABCD</letterBoxes>
            </illustration>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
        expect(buffer.length).toBeGreaterThan(0);
    });
});
