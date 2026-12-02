import { describe, test, expect, jest } from "./helpers/test-utils.js";
import { RML2PDF } from "../src/index.js";
import path from "path";
import fs from "fs";
import os from "os";
import { fontManager } from "../src/utils/fonts.js";

describe("Recommendations Implementation", () => {
  describe("Performance Optimization: computePageCount", () => {
    test("computePageCount: true renders page count correctly", async () => {
      const rml = `
        <document>
          <story>
            <para>Page {{pageNumber}} of {{pageCount}}</para>
          </story>
        </document>
      `;
      const rml2pdf = new RML2PDF({ computePageCount: true });
      const buffer = await rml2pdf.fromString(rml);
      // We can't easily check the PDF content, but we can verify it doesn't crash
      expect(buffer).toBeInstanceOf(Buffer);
    });

    test("computePageCount: false renders ? for page count", async () => {
      const rml = `
        <document>
          <story>
            <para>Page {{pageNumber}} of {{pageCount}}</para>
          </story>
        </document>
      `;
      const rml2pdf = new RML2PDF({ computePageCount: false });
      const buffer = await rml2pdf.fromString(rml);
      expect(buffer).toBeInstanceOf(Buffer);
    });
  });

  describe("Security: Path Confinement", () => {
    test("prevents loading story images from absolute paths outside basePath", async () => {
      const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <frame id="first" x1="72" y1="72" width="451" height="698"/>
            </pageTemplate>
          </template>
          <story>
            <image file="/etc/passwd" width="100" height="100"/>
          </story>
        </document>
      `;
      const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
      const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});

      try {
        const rml2pdf = new RML2PDF({ basePath: process.cwd(), debug: true });
        await rml2pdf.fromString(rml);

        const securityWarning = warnSpy.mock.calls.find((call) =>
          call.some(
            (arg) =>
              typeof arg === "string" &&
              arg.includes("Security Warning") &&
              arg.includes("/etc/passwd"),
          ),
        );
        expect(securityWarning).toBeDefined();
      } finally {
        warnSpy.mockRestore();
        logSpy.mockRestore();
      }
    });

    test("prevents loading images outside basePath", async () => {
      const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <frame id="first" x1="72" y1="72" width="451" height="698"/>
            </pageTemplate>
          </template>
          <story>
            <image file="../../../etc/passwd" width="100" height="100"/>
          </story>
        </document>
      `;
      const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
      const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});

      try {
        const rml2pdf = new RML2PDF({ basePath: process.cwd(), debug: true });
        await rml2pdf.fromString(rml);

        // Should have logged a security warning
        const securityWarning = warnSpy.mock.calls.find((call) =>
          call.some(
            (arg) =>
              typeof arg === "string" &&
              arg.includes("Security Warning") &&
              arg.includes("outside the base path"),
          ),
        );
        expect(securityWarning).toBeDefined();
      } finally {
        warnSpy.mockRestore();
        logSpy.mockRestore();
      }
    });

    test("prevents loading pageGraphics images from absolute paths outside basePath", async () => {
      const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <pageGraphics>
                <image file="/etc/passwd" x="72" y="700" width="100" height="100"/>
              </pageGraphics>
              <frame id="first" x1="72" y1="72" width="451" height="698"/>
            </pageTemplate>
          </template>
          <story>
            <para>Absolute page graphics image should be blocked.</para>
          </story>
        </document>
      `;
      const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

      try {
        const rml2pdf = new RML2PDF({ basePath: process.cwd(), debug: true });
        await rml2pdf.fromString(rml);

        const securityWarning = warnSpy.mock.calls.find((call) =>
          call.some(
            (arg) =>
              typeof arg === "string" &&
              arg.includes("Security Warning") &&
              arg.includes("/etc/passwd"),
          ),
        );
        expect(securityWarning).toBeDefined();
      } finally {
        warnSpy.mockRestore();
      }
    });

    test("prevents loading fonts outside basePath", async () => {
      const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <frame id="first" x1="72" y1="72" width="451" height="698"/>
            </pageTemplate>
          </template>
          <stylesheet>
            <registerFont name="Evil" file="../../../usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"/>
          </stylesheet>
          <story>
            <para fontName="Evil">Hello</para>
          </story>
        </document>
      `;
      const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

      try {
        const rml2pdf = new RML2PDF({ basePath: process.cwd(), debug: true });
        await rml2pdf.fromString(rml);

        const securityWarning = warnSpy.mock.calls.find((call) =>
          call.some(
            (arg) =>
              typeof arg === "string" &&
              arg.includes("Security") &&
              arg.includes("outside base path"),
          ),
        );
        expect(securityWarning).toBeDefined();
      } finally {
        warnSpy.mockRestore();
      }
    });
  });

  describe("Validation: Document Structure", () => {
    test("throws error for missing <story> section", async () => {
      const rml = `
        <document>
          <template>
            <pageTemplate id="main">
              <frame id="first" x1="72" y1="72" width="451" height="698"/>
            </pageTemplate>
          </template>
        </document>
      `;
      const rml2pdf = new RML2PDF();
      await expect(rml2pdf.fromString(rml)).rejects.toThrow(
        "Invalid RML: missing or empty <story> section",
      );
    });
  });

  describe("State Isolation and Diagnostics", () => {
    test("does not leak registered fonts into the global font manager", async () => {
      const before = fontManager.resolveFont("ScopedFont");
      expect(before).toBe("Helvetica");

      const rml = `
        <document>
          <docinit>
            <registerTTFont faceName="ScopedFont" fileName="examples/fonts/TrebuchetMS.ttf"/>
          </docinit>
          <story>
            <para fontName="ScopedFont">Scoped font</para>
          </story>
        </document>
      `;

      const rml2pdf = new RML2PDF({ basePath: process.cwd() });
      const buffer = await rml2pdf.fromString(rml);

      expect(buffer).toBeInstanceOf(Buffer);
      expect(fontManager.resolveFont("ScopedFont")).toBe("Helvetica");
    });

    test("keeps instance default basePath stable across fromFile and fromString calls", async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "rml2pdf-"));
      const inputPath = path.join(tempDir, "input.rml");
      fs.writeFileSync(
        inputPath,
        `
        <document>
          <story>
            <para>Temporary input</para>
          </story>
        </document>
      `,
      );

      try {
        const rml2pdf = new RML2PDF({ basePath: process.cwd() });
        await rml2pdf.fromFile(inputPath);

        expect(rml2pdf.defaultOptions.basePath).toBe(process.cwd());

        const secondBuffer = await rml2pdf.fromString(`
          <document>
            <story>
              <para>Second render after fromFile</para>
            </story>
          </document>
        `);
        expect(secondBuffer).toBeInstanceOf(Buffer);
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    test("routes parser warnings through the diagnostics interface", async () => {
      const warnings = [];
      const diagnostics = {
        debug() {},
        warn(message) {
          warnings.push(String(message));
        },
      };

      const rml2pdf = new RML2PDF({ diagnostics });
      const buffer = await rml2pdf.fromString(`
        <document>
          <story>
            <unsupportedThing />
            <para>Hello</para>
          </story>
        </document>
      `);

      expect(buffer).toBeInstanceOf(Buffer);
      expect(warnings.some((message) => message.includes("unsupportedThing"))).toBe(true);
    });
  });
});
