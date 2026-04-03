import { RML2PDF } from "../src/index.js";
import { TableRenderer } from "../src/renderer/flowables/TableRenderer.js";
import PDFDocument from "pdfkit";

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

    test("applies alternating row and column backgrounds", async () => {
        const rml = `
        <document>
          <stylesheet>
            <blockTableStyle id="striped">
              <blockRowBackground start="0,0" stop="-1,-1" colorNames="lightgrey white"/>
              <blockColBackground start="0,0" stop="-1,-1" colorNames="white smoke"/>
            </blockTableStyle>
          </stylesheet>
          <story>
            <blockTable style="striped" colWidths="100,100">
              <tr><td>R1C1</td><td>R1C2</td></tr>
              <tr><td>R2C1</td><td>R2C2</td></tr>
            </blockTable>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
        expect(buffer.length).toBeGreaterThan(0);
    });

    test("applies blockSpan commands to the table model", () => {
        const renderer = new TableRenderer({});
        const table = {
            rows: [
                [
                    { content: [{ type: "para", content: [{ type: "text", text: "A" }], style: "Normal" }], colspan: 1, rowspan: 1 },
                    { content: [], colspan: 1, rowspan: 1 },
                    { content: [{ type: "para", content: [{ type: "text", text: "B" }], style: "Normal" }], colspan: 1, rowspan: 1 },
                ],
                [
                    { content: [{ type: "para", content: [{ type: "text", text: "C" }], style: "Normal" }], colspan: 1, rowspan: 1 },
                    { content: [{ type: "para", content: [{ type: "text", text: "D" }], style: "Normal" }], colspan: 1, rowspan: 1 },
                    { content: [{ type: "para", content: [{ type: "text", text: "E" }], style: "Normal" }], colspan: 1, rowspan: 1 },
                ],
            ],
        };
        const commands = [{ type: "SPAN", start: [0, 0], stop: [1, 0] }];

        const processed = renderer._getProcessedTable(table, commands);

        expect(processed.rows[0]).toHaveLength(2);
        expect(processed.rows[0][0].colspan).toBe(2);
        expect(processed.rows[0][0].rowspan).toBe(1);
        expect(processed.rows[1]).toHaveLength(3);
    });

    test("renders tables with blockSpan styling", async () => {
        const rml = `
        <document>
          <stylesheet>
            <blockTableStyle id="spanStyle">
              <lineStyle kind="GRID" colorName="black" thickness="0.5" start="0,0" stop="-1,-1"/>
              <blockAlignment value="CENTER" start="0,0" stop="-1,-1"/>
              <blockSpan start="0,0" stop="1,0"/>
              <blockSpan start="0,2" stop="2,2"/>
            </blockTableStyle>
          </stylesheet>
          <story>
            <blockTable style="spanStyle" colWidths="100,100,100">
              <tr>
                <td>Header A</td>
                <td></td>
                <td>Header B</td>
              </tr>
              <tr>
                <td>A1</td>
                <td>A2</td>
                <td>B1</td>
              </tr>
              <tr>
                <td>Footer</td>
                <td></td>
                <td></td>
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

    test("renders tables with inline blockTableStyle commands", async () => {
        const rml = `
        <document>
          <story>
            <blockTable colWidths="100,100,100">
              <blockTableStyle id="inlineStyle">
                <lineStyle kind="GRID" colorName="black" thickness="0.5" start="0,0" stop="-1,-1"/>
                <blockBackground start="0,0" stop="-1,0" colorName="lightgrey"/>
                <blockSpan start="0,1" stop="1,1"/>
              </blockTableStyle>
              <tr>
                <td>Header 1</td>
                <td>Header 2</td>
                <td>Header 3</td>
              </tr>
              <tr>
                <td>Merged</td>
                <td></td>
                <td>Tail</td>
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

    test("blockNosplit prevents splitting inside protected row ranges", async () => {
        const renderer = new TableRenderer({});
        const table = {
            rows: [
                [{ content: [{ type: "para", content: [{ type: "text", text: "R1" }], style: "Normal" }], colspan: 1, rowspan: 1 }],
                [{ content: [{ type: "para", content: [{ type: "text", text: "R2" }], style: "Normal" }], colspan: 1, rowspan: 1 }],
                [{ content: [{ type: "para", content: [{ type: "text", text: "R3" }], style: "Normal" }], colspan: 1, rowspan: 1 }],
                [{ content: [{ type: "para", content: [{ type: "text", text: "R4" }], style: "Normal" }], colspan: 1, rowspan: 1 }],
            ],
            style: "nosplitStyle",
            repeatRows: 0,
            spaceBefore: 0,
            spaceAfter: 0,
        };
        const context = {
            styles: {
                Normal: { fontName: "Helvetica", fontSize: 10, leading: 12, spaceBefore: 0, spaceAfter: 0 },
            },
            tableStyles: {
                nosplitStyle: {
                    commands: [{ type: "NOSPLIT", start: [0, 1], stop: [0, 2] }],
                },
            },
        };

        const split = await renderer.split(table, 200, 30, context, null);

        expect(split).not.toBeNull();
        expect(split[0].rows).toHaveLength(1);
        expect(split[1].rows).toHaveLength(3);
    });

    test("roundedCorners uses rounded outer table borders", async () => {
        const roundedRectSpy = jest
            .spyOn(PDFDocument.prototype, "roundedRect");

        try {
            const rml = `
        <document>
          <stylesheet>
            <blockTableStyle id="roundedStyle">
              <lineStyle kind="BOX" colorName="black" thickness="1" start="0,0" stop="-1,-1"/>
              <roundedCorners radii="8,8,8,8"/>
            </blockTableStyle>
          </stylesheet>
          <story>
            <blockTable style="roundedStyle" colWidths="100,100">
              <tr><td>A</td><td>B</td></tr>
              <tr><td>C</td><td>D</td></tr>
            </blockTable>
          </story>
        </document>
        `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(roundedRectSpy).toHaveBeenCalledWith(
                expect.any(Number),
                expect.any(Number),
                expect.any(Number),
                expect.any(Number),
                8,
            );
        } finally {
            roundedRectSpy.mockRestore();
        }
    });

    test("warns when blockDirection and blockShaping are parsed but unsupported", async () => {
        const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

        try {
            const rml = `
        <document>
          <stylesheet>
            <blockTableStyle id="directionalStyle">
              <blockDirection start="0,0" stop="-1,-1" direction="RTL"/>
              <blockShaping start="0,0" stop="-1,-1" shaping="arabic"/>
            </blockTableStyle>
          </stylesheet>
          <story>
            <blockTable style="directionalStyle" colWidths="100,100">
              <tr><td>A</td><td>B</td></tr>
            </blockTable>
          </story>
        </document>
        `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining("table style command DIRECTION")
            );
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining("table style command SHAPING")
            );
        } finally {
            warnSpy.mockRestore();
        }
    });

    test("renders checkboxField inside a table cell", async () => {
        const rml = `
        <document>
          <story>
            <blockTable colWidths="120,200">
              <tr>
                <td>
                  <checkboxField name="table_terms" size="18" checked="1" tooltip="Table checkbox"/>
                </td>
                <td><para>Accept terms</para></td>
              </tr>
            </blockTable>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF({ compress: false, computePageCount: false });
        const buffer = await rml2pdf.fromString(rml);
        const pdfText = buffer.toString("latin1");
        const fieldIndex = pdfText.indexOf("/T (table_terms)");
        const rectMatch = fieldIndex >= 0
            ? pdfText.slice(fieldIndex).match(/\/Rect \[([^\]]+)\]/)
            : null;

        expect(buffer).toBeInstanceOf(Buffer);
        expect(pdfText).toContain("/AcroForm");
        expect(pdfText).toContain("/FT /Btn");
        expect(pdfText).toContain("/T (table_terms)");
        expect(pdfText).toContain("/TU (Table checkbox)");
        expect(rectMatch).not.toBeNull();
        expect(rectMatch[1]).not.toMatch(/^\S+\s+0\s+\S+\s+\S+$/);
    });

    test("renders interactive form fields inside table cells", async () => {
        const rml = `
        <document>
          <story>
            <blockTable colWidths="180,180">
              <tr>
                <td>
                  <textField name="table_name" width="120" height="22" value="Jane Doe" tooltip="Table name"/>
                </td>
                <td>
                  <checkboxField name="table_opt_in" size="18" checked="1" tooltip="Table opt in"/>
                </td>
              </tr>
              <tr>
                <td>
                  <radioField name="table_contact" value="email" size="18" selected="1" tooltip="Email option"/>
                </td>
                <td>
                  <radioField name="table_contact" value="phone" size="18" tooltip="Phone option"/>
                </td>
              </tr>
              <tr>
                <td>
                  <choiceField name="table_country" width="120" height="22" value="US" tooltip="Country">
                    <choice label="United States" value="US"/>
                    <choice label="Canada" value="CA"/>
                  </choiceField>
                </td>
                <td>
                  <listboxField name="table_roles" width="120" height="44" value="admin,user" fieldFlags="multiSelect" tooltip="Roles">
                    <choice label="Admin" value="admin"/>
                    <choice label="User" value="user"/>
                    <choice label="Viewer" value="viewer"/>
                  </listboxField>
                </td>
              </tr>
            </blockTable>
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
        expect(pdfText).toContain("/T (table_name)");
        expect(pdfText).toContain("/T (table_opt_in)");
        expect(pdfText).toContain("/T (table_contact)");
        expect(pdfText).toContain("/T (table_country)");
        expect(pdfText).toContain("/T (table_roles)");
        expect(pdfText).toContain("/TU (Table name)");
        expect(pdfText).toContain("/TU (Country)");
    });

    test("renders multiple radioField widgets inside a single table cell", async () => {
        const rml = `
        <document>
          <story>
            <blockTable colWidths="220">
              <tr>
                <td>
                  <radioField name="contact" value="email" x="0" y="0" size="16" selected="1"/>
                  <radioField name="contact" value="phone" x="40" y="0" size="16"/>
                </td>
              </tr>
            </blockTable>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF({ compress: false, computePageCount: false });
        const buffer = await rml2pdf.fromString(rml);
        const pdfText = buffer.toString("latin1");
        const contactSection = pdfText.slice(pdfText.indexOf("/T (contact)"));

        expect(buffer).toBeInstanceOf(Buffer);
        expect(pdfText).toContain("/T (contact)");
        expect(contactSection).toContain("/email");
        expect(contactSection).toContain("/phone");
        expect((contactSection.match(/\/Subtype \/Widget/g) || []).length).toBeGreaterThanOrEqual(2);
    });

    test("nested table wrapper cells default to zero padding", () => {
        const renderer = new TableRenderer({});
        const nestedTableHeight = 30;
        const calculateHeight = jest.fn().mockReturnValue(nestedTableHeight);
        const pageRenderer = {
            rendererRegistry: {
                getRenderer(type) {
                    if (type === "table") {
                        return { calculateHeight };
                    }
                    return null;
                },
            },
        };
        const table = {
            rows: [[{
                content: [{ type: "table", rows: [] }],
                colspan: 1,
                rowspan: 1,
            }]],
        };

        const rowHeights = renderer.calculateRowHeights(table, [100], [], {}, pageRenderer);

        expect(rowHeights).toEqual([30]);
        expect(calculateHeight).toHaveBeenCalledWith(
            expect.objectContaining({ type: "table" }),
            100,
            expect.any(Object)
        );
    });

    test("nested tables keep normal cell padding by default", () => {
        const renderer = new TableRenderer({});
        const pageRenderer = {
            rendererRegistry: {
                getRenderer() {
                    return {
                        calculateHeight() {
                            return 30;
                        },
                    };
                },
            },
        };
        const nestedTable = {
            rows: [[{
                content: [{ type: "mock" }],
                colspan: 1,
                rowspan: 1,
            }]],
        };

        const topLevelHeights = renderer.calculateRowHeights(nestedTable, [100], [], {}, pageRenderer);

        expect(topLevelHeights).toEqual([34]);
    });

    test("nested table wrapper cells ignore broad style padding by default", () => {
        const renderer = new TableRenderer({});
        const cell = {
            content: [{ type: "table", rows: [] }],
            colspan: 1,
            rowspan: 1,
        };

        const cellStyle = renderer._finalizeCellStyle(
            renderer.getCellStyle(
                [
                    { type: "LEFTPADDING", value: 6, start: [0, 0], stop: [0, 0] },
                    { type: "RIGHTPADDING", value: 6, start: [0, 0], stop: [0, 0] },
                    { type: "TOPPADDING", value: 4, start: [0, 0], stop: [0, 0] },
                    { type: "BOTTOMPADDING", value: 4, start: [0, 0], stop: [0, 0] },
                ],
                0,
                0,
                1,
                1,
                0
            ),
            cell,
            0
        );

        expect(cellStyle.leftPadding).toBe(0);
        expect(cellStyle.rightPadding).toBe(0);
        expect(cellStyle.topPadding).toBe(0);
        expect(cellStyle.bottomPadding).toBe(0);
    });

    test("td padding overrides nested table auto-collapse", () => {
        const renderer = new TableRenderer({});
        const cell = {
            content: [{ type: "table", rows: [] }],
            colspan: 1,
            rowspan: 1,
            leftPadding: 3,
            rightPadding: 5,
            topPadding: 7,
            bottomPadding: 9,
        };

        const cellStyle = renderer._finalizeCellStyle(
            renderer.getCellStyle([], 0, 0, 1, 1, 0),
            cell,
            0
        );

        expect(cellStyle.leftPadding).toBe(3);
        expect(cellStyle.rightPadding).toBe(5);
        expect(cellStyle.topPadding).toBe(7);
        expect(cellStyle.bottomPadding).toBe(9);
    });
});
