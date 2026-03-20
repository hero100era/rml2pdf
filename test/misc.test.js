import fs from "fs";
import { RML2PDF } from "../src/index.js";
import { PageRenderer } from "../src/renderer/PageRenderer.js";
import { ImageRenderer } from "../src/renderer/flowables/ImageRenderer.js";
import PDFDocument from "pdfkit";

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

    test("renders fixedSize and imageAndFlowables containers", async () => {
        const rml = `
        <document>
          <story>
            <fixedSize width="240" height="80">
              <para>Fixed-size content block.</para>
            </fixedSize>
            <imageAndFlowables imageName="examples/example1.jpg" imageWidth="72" imageSide="left"
                               imageLeftPadding="6" imageRightPadding="12" imageBottomPadding="6">
              <para>This paragraph should render alongside the image before normal flow resumes.</para>
              <para>Additional wrapped content.</para>
            </imageAndFlowables>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        const buffer = await rml2pdf.fromString(rml);
        expect(buffer).toBeInstanceOf(Buffer);
        expect(buffer.length).toBeGreaterThan(0);
    });

    test("keepInFrame with onOverflow=error throws for oversized content", async () => {
        const rml = `
        <document>
          <story>
            <keepInFrame maxHeight="24" onOverflow="error">
              <para>Line one</para>
              <para>Line two</para>
              <para>Line three</para>
            </keepInFrame>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        await expect(rml2pdf.fromString(rml)).rejects.toThrow(/keepInFrame overflow/);
    });

    test("keepInFrame rejects nested flow-control elements", async () => {
        const rml = `
        <document>
          <story>
            <keepInFrame maxHeight="100">
              <para>Before</para>
              <nextFrame/>
            </keepInFrame>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        await expect(rml2pdf.fromString(rml)).rejects.toThrow(/keepInFrame does not support nested frameBreak flowables/);
    });

    test("keepInFrame truncate does not advance to the next frame", async () => {
        const nextFrameSpy = jest
            .spyOn(PageRenderer.prototype, "nextFrame")
            .mockResolvedValue(undefined);

        try {
            const rml = `
            <document>
              <story>
                <keepInFrame maxHeight="24" onOverflow="truncate">
                  <para>Line one</para>
                  <para>Line two</para>
                  <para>Line three</para>
                </keepInFrame>
              </story>
            </document>
            `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(nextFrameSpy).not.toHaveBeenCalled();
        } finally {
            nextFrameSpy.mockRestore();
        }
    });

    test("keepInFrame shrink scales mixed content without advancing frames", async () => {
        const nextFrameSpy = jest
            .spyOn(PageRenderer.prototype, "nextFrame")
            .mockResolvedValue(undefined);

        try {
            const rml = `
            <document>
              <story>
                <keepInFrame maxHeight="72" onOverflow="shrink">
                  <para>Large paragraph one with enough text to need scaling.</para>
                  <pre>alpha
beta
gamma
delta</pre>
                  <image file="examples/example1.jpg" width="120"/>
                </keepInFrame>
              </story>
            </document>
            `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(buffer.length).toBeGreaterThan(0);
            expect(nextFrameSpy).not.toHaveBeenCalled();
        } finally {
            nextFrameSpy.mockRestore();
            }
        });

    test("keepInFrame mergeSpace collapses adjacent flowable spacing", async () => {
        const oversizedRml = `
        <document>
          <story>
            <keepInFrame maxHeight="40" onOverflow="error">
              <para spaceAfter="12">First line</para>
              <para spaceBefore="12">Second line</para>
            </keepInFrame>
          </story>
        </document>
        `;

        const mergedRml = `
        <document>
          <story>
            <keepInFrame maxHeight="40" onOverflow="error" mergeSpace="true">
              <para spaceAfter="12">First line</para>
              <para spaceBefore="12">Second line</para>
            </keepInFrame>
          </story>
        </document>
        `;

        const rml2pdf = new RML2PDF();
        await expect(rml2pdf.fromString(oversizedRml)).rejects.toThrow(/keepInFrame overflow/);

        const buffer = await rml2pdf.fromString(mergedRml);
        expect(buffer).toBeInstanceOf(Buffer);
        expect(buffer.length).toBeGreaterThan(0);
    });

    test("link wrapper annotations use rendered child bounds", async () => {
        const linkSpy = jest
            .spyOn(PDFDocument.prototype, "link")
            .mockImplementation(() => {});

        try {
            const rml = `
        <document>
          <story>
            <link url="https://example.com" boxStrokeWidth="1" boxStrokeColor="blue">
              <fixedSize width="120">
                <para>Bounded link area</para>
              </fixedSize>
            </link>
          </story>
        </document>
        `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(linkSpy).toHaveBeenCalledWith(
                expect.any(Number),
                expect.any(Number),
                120,
                expect.any(Number),
                "https://example.com",
            );
        } finally {
            linkSpy.mockRestore();
        }
    });

    test("fixedSize clips oversized content without advancing frames", async () => {
        const nextFrameSpy = jest
            .spyOn(PageRenderer.prototype, "nextFrame")
            .mockResolvedValue(undefined);

        try {
            const rml = `
        <document>
          <story>
            <fixedSize width="180" height="24">
              <para>Line one</para>
              <para>Line two</para>
              <para>Line three</para>
            </fixedSize>
          </story>
        </document>
        `;

            const rml2pdf = new RML2PDF();
            const buffer = await rml2pdf.fromString(rml);

            expect(buffer).toBeInstanceOf(Buffer);
            expect(nextFrameSpy).not.toHaveBeenCalled();
            } finally {
                nextFrameSpy.mockRestore();
            }
        });

    test("scaleDown keeps images within maxHeight when requested", async () => {
        const existsSpy = jest.spyOn(fs, "existsSync").mockReturnValue(true);
        const openImageSpy = jest
            .spyOn(PDFDocument.prototype, "openImage")
            .mockReturnValue({ width: 200, height: 300 });

        try {
            const renderer = new ImageRenderer(new PDFDocument({ autoFirstPage: false }));
            const height = renderer.calculateHeight(
                {
                    file: "logo.png",
                    scaleDown: true,
                    maxWidth: 80,
                    maxHeight: 40,
                    spaceBefore: 0,
                    spaceAfter: 0,
                },
                200,
                { basePath: process.cwd() }
            );

            expect(height).toBeLessThanOrEqual(40);
        } finally {
            existsSpy.mockRestore();
            openImageSpy.mockRestore();
        }
    });
});
