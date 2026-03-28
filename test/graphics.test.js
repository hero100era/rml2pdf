import { RML2PDF } from "../src/index.js";
import { DocumentParser } from "../src/parser/index.js";

describe("Graphics Rendering", () => {
    test("renders basic shapes and text in pageGraphics", async () => {
        const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <pageGraphics>
                <fill color="red"/>
                <rect x="72" y="700" width="100" height="50" fill="yes" stroke="no"/>
                <stroke color="blue"/>
                <circle x="200" y="725" radius="25" fill="no" stroke="yes"/>
                <ellipse x="300" y="725" width="50" height="30" fill="no" stroke="yes"/>
                <line x1="72" y1="650" x2="523" y2="650"/>
                <grid xs="72,172,272" ys="600,625,650"/>
                <setFont name="Helvetica-Bold" size="12"/>
                <drawString x="72" y="580">Left String</drawString>
                <drawCenteredString x="300" y="580">Centered String</drawCenteredString>
                <drawRightString x="523" y="580">Right String</drawRightString>
              </pageGraphics>
              <frame id="main" x1="72" y1="72" width="451" height="500"/>
            </pageTemplate>
          </template>
          <story>
            <para>Story content</para>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
        expect(buffer.length).toBeGreaterThan(0);
    });

    test("renders illustrations with nested graphics", async () => {
        const rml = `
        <document>
          <story>
            <illustration width="200" height="100" borderStrokeWidth="1" borderStrokeColor="black" align="center">
              <fill color="green"/>
              <rect x="10" y="10" width="180" height="80" fill="yes"/>
              <fill color="white"/>
              <drawString x="50" y="45">Illustration Text</drawString>
            </illustration>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
    });

    test("renders elements within place tag", async () => {
        const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <pageGraphics>
                <place x="100" y="400" width="200" height="100">
                  <para>This text is placed at absolute coordinates within pageGraphics.</para>
                </place>
              </pageGraphics>
              <frame id="main" x1="72" y1="72" width="451" height="700"/>
            </pageTemplate>
          </template>
          <story>
            <para>Story content</para>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
    });

    test("parses nested place flowables from pageGraphics", async () => {
        const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <pageGraphics>
                <place x="100" y="400" width="200" height="100">
                  <para>Placed paragraph</para>
                </place>
              </pageGraphics>
              <frame id="main" x1="72" y1="72" width="451" height="700"/>
            </pageTemplate>
          </template>
          <story>
            <para>Story content</para>
          </story>
        </document>
        `;

        const parser = new DocumentParser();
        const parsed = await parser.parse(rml);
        const [place] = parsed.templates.main.pageGraphicsBackground;

        expect(place.type).toBe("place");
        expect(place.flowables).toHaveLength(1);
        expect(place.flowables[0].type).toBe("para");
    });
});
