import { describe, test, expect } from "./helpers/test-utils.js";
import { RML2PDF } from "../src/index.js";
import { GraphicsParser } from "../src/parser/index.js";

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

  test("renders interactive AcroForm fields from section 8.11", async () => {
    const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <pageGraphics>
                <textField name="full_name" x="72" y="700" width="180" height="24" value="Jane Doe" tooltip="Full name"/>
                <checkboxField name="terms" x="72" y="660" size="18" checked="1" tooltip="Accept terms"/>
                <radioField name="contact" value="email" x="72" y="620" size="18" selected="1"/>
                <radioField name="contact" value="phone" x="110" y="620" size="18"/>
                <choiceField name="country" x="72" y="580" width="140" height="22" value="US">
                  <choice label="United States" value="US"/>
                  <choice label="Canada" value="CA"/>
                </choiceField>
                <listboxField name="roles" x="72" y="520" width="140" height="50" value="admin,user" fieldFlags="multiSelect">
                  <choice label="Admin" value="admin"/>
                  <choice label="User" value="user"/>
                  <choice label="Viewer" value="viewer"/>
                </listboxField>
              </pageGraphics>
              <frame id="main" x1="72" y1="72" width="451" height="300"/>
            </pageTemplate>
          </template>
          <story>
            <para>Interactive form field test</para>
          </story>
        </document>
        `;

    const rml2pdf = new RML2PDF({ compress: false, computePageCount: false });
    const buffer = await rml2pdf.fromString(rml);
    const pdfText = buffer.toString("latin1");

    expect(buffer).toBeInstanceOf(Buffer);
    expect(pdfText).toContain("/AcroForm");
    expect(pdfText).toContain("/FT /Tx");
    expect(pdfText).toContain("/FT /Btn");
    expect(pdfText).toContain("/FT /Ch");
    expect(pdfText).toContain("/T (full_name)");
    expect(pdfText).toContain("/T (terms)");
    expect(pdfText).toContain("/T (country)");
    expect(pdfText).toContain("/T (roles)");
    expect(pdfText).toContain("/TU (Full name)");
    expect(pdfText).toContain("/Opt [[(US) (United States)] [(CA) (Canada)]]");
    expect(pdfText).toContain("/Opt [[(admin) (Admin)] [(user) (User)] [(viewer) (Viewer)]]");
    expect(pdfText).toContain("/I [0 1]");
  });

  test("interactive AcroForm output has a valid xref structure", async () => {
    const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <pageGraphics>
                <textField name="full_name" x="72" y="700" width="180" height="24" value="Jane Doe"/>
                <checkboxField name="terms" x="72" y="660" size="18" checked="1"/>
                <radioField name="contact" value="email" x="72" y="620" size="18" selected="1"/>
                <radioField name="contact" value="phone" x="110" y="620" size="18"/>
                <choiceField name="country" x="72" y="580" width="140" height="22" value="US">
                  <choice label="United States" value="US"/>
                  <choice label="Canada" value="CA"/>
                </choiceField>
                <listboxField name="roles" x="72" y="520" width="140" height="50" value="admin,user" fieldFlags="multiSelect">
                  <choice label="Admin" value="admin"/>
                  <choice label="User" value="user"/>
                  <choice label="Viewer" value="viewer"/>
                </listboxField>
              </pageGraphics>
              <frame id="main" x1="72" y1="72" width="451" height="300"/>
            </pageTemplate>
          </template>
          <story>
            <para>Interactive form field test</para>
          </story>
        </document>
        `;

    const rml2pdf = new RML2PDF({ compress: false, computePageCount: false });
    const buffer = await rml2pdf.fromString(rml);
    const pdfText = buffer.toString("latin1");
    const objectIds = [...pdfText.matchAll(/(\d+) 0 obj/g)].map((match) => Number(match[1]));
    const duplicateIds = [
      ...new Set(objectIds.filter((id, index) => objectIds.indexOf(id) !== index)),
    ];

    expect(pdfText).not.toContain("000000null");
    expect(duplicateIds).toEqual([]);
  });

  test("interactive AcroForm output stays valid when page count is computed", async () => {
    const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <pageGraphics>
                <textField name="full_name" x="72" y="700" width="180" height="24" value="Jane Doe"/>
                <checkboxField name="terms" x="72" y="660" size="18" checked="1"/>
                <radioField name="contact" value="email" x="72" y="620" size="18" selected="1"/>
                <radioField name="contact" value="phone" x="110" y="620" size="18"/>
                <choiceField name="country" x="72" y="580" width="140" height="22" value="US">
                  <choice label="United States" value="US"/>
                  <choice label="Canada" value="CA"/>
                </choiceField>
                <listboxField name="roles" x="72" y="520" width="140" height="50" value="admin,user" fieldFlags="multiSelect">
                  <choice label="Admin" value="admin"/>
                  <choice label="User" value="user"/>
                  <choice label="Viewer" value="viewer"/>
                </listboxField>
              </pageGraphics>
              <frame id="main" x1="72" y1="72" width="451" height="300"/>
            </pageTemplate>
          </template>
          <story>
            <para>Interactive form field test</para>
          </story>
        </document>
        `;

    const rml2pdf = new RML2PDF({ compress: false, computePageCount: true });
    const buffer = await rml2pdf.fromString(rml);
    const pdfText = buffer.toString("latin1");
    const objectIds = [...pdfText.matchAll(/(\d+) 0 obj/g)].map((match) => Number(match[1]));
    const duplicateIds = [
      ...new Set(objectIds.filter((id, index) => objectIds.indexOf(id) !== index)),
    ];

    expect(pdfText).not.toContain("000000null");
    expect(duplicateIds).toEqual([]);
  });

  test("textField defaults to single-line unless multiline is enabled", () => {
    const parser = new GraphicsParser();

    const [singleLine] = parser.parse({
      $$: [{ "#name": "textField", $: { name: "single", x: "10", y: "20" } }],
    });
    const [multiline] = parser.parse({
      $$: [{ "#name": "textField", $: { name: "multi", x: "10", y: "20", multiline: "1" } }],
    });

    expect(singleLine.multiline).toBe(false);
    expect(multiline.multiline).toBe(true);
  });

  test("positions interactive fields inside illustration relative to the illustration origin", async () => {
    const rml = `
        <document>
          <template pageSize="(595,842)">
            <pageTemplate id="main">
              <frame id="main" x1="72" y1="72" width="451" height="698"/>
            </pageTemplate>
          </template>
          <story>
            <spacer length="100"/>
            <illustration width="300" height="200" align="left">
              <translate dx="20" dy="10"/>
              <textField name="illust_abs" x="50" y="150" width="120" height="20"/>
              <textField name="illust_rel" x="50" y="150" width="120" height="20" relative="1"/>
            </illustration>
          </story>
        </document>
        `;

    const rml2pdf = new RML2PDF({ compress: false, computePageCount: false });
    const buffer = await rml2pdf.fromString(rml);
    const pdfText = buffer.toString("latin1");

    const absMatch = pdfText.match(/\/T \(illust_abs\)[\s\S]*?\/Rect \[([^\]]+)\]/);
    const relMatch = pdfText.match(/\/T \(illust_rel\)[\s\S]*?\/Rect \[([^\]]+)\]/);

    expect(absMatch).toBeDefined();
    expect(relMatch).toBeDefined();

    // Frame top is y=770 (72+698); after 100pt spacer, illustration spans y=470..670 at x=72
    const absRect = absMatch[1].trim().split(/\s+/).map(Number);
    const relRect = relMatch[1].trim().split(/\s+/).map(Number);

    expect(absRect).toEqual([122, 620, 242, 640]);
    expect(relRect).toEqual([142, 630, 262, 650]);
  });
});
