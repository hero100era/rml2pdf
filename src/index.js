import { DocumentParser } from "./parser/index.js";
import { PDFRenderer } from "./renderer/index.js";
import fs from "fs";
import path from "path";

/**
 * RML2PDF - Convert RML (Report Markup Language) to PDF
 *
 * @example
 * const rml2pdf = new RML2PDF();
 * const pdfBuffer = await rml2pdf.fromString(rmlString);
 *
 * @example
 * const rml2pdf = new RML2PDF({ debug: true });
 * await rml2pdf.toFile(rmlString, "output.pdf");
 */
export class RML2PDF {
    constructor(options = {}) {
        this.options = {
            debug: false,
            compress: true,
            computePageCount: true,
            basePath: process.cwd(),
            ...options,
        };

        this.parser = new DocumentParser(this.options);
    }

    /**
     * Generate PDF from RML string
     * @param {string} rmlString - RML document as string
     * @returns {Promise<Buffer>} - PDF as buffer
     */
    async fromString(rmlString) {
        const parsedDoc = await this.parser.parse(rmlString);
        const renderer = new PDFRenderer(parsedDoc, this.options);
        return renderer.render();
    }

    /**
     * Generate PDF from RML file
     * @param {string} filePath - Path to RML file
     * @returns {Promise<Buffer>} - PDF as buffer
     */
    async fromFile(filePath) {
        const absolutePath = path.resolve(filePath);
        this.options.basePath = path.dirname(absolutePath);

        const rmlString = fs.readFileSync(absolutePath, "utf-8");
        return this.fromString(rmlString);
    }

    /**
     * Generate PDF and save to file
     * @param {string} rmlString - RML document as string
     * @param {string} outputPath - Output file path
     * @returns {Promise<string>} - Output path
     */
    async toFile(rmlString, outputPath) {
        const pdfBuffer = await this.fromString(rmlString);
        fs.writeFileSync(outputPath, pdfBuffer);
        return outputPath;
    }

    /**
     * Generate PDF from file and save to file
     * @param {string} inputPath - Input RML file path
     * @param {string} outputPath - Output PDF file path
     * @returns {Promise<string>} - Output path
     */
    async fileToFile(inputPath, outputPath) {
        const pdfBuffer = await this.fromFile(inputPath);
        fs.writeFileSync(outputPath, pdfBuffer);
        return outputPath;
    }

    /**
     * Generate PDF stream from RML string
     * @param {string} rmlString - RML document as string
     * @returns {Promise<PDFDocument>} - PDFKit document stream
     */
    async toStream(rmlString) {
        const parsedDoc = await this.parser.parse(rmlString);
        const renderer = new PDFRenderer(parsedDoc, this.options);
        return renderer.renderStream();
    }

    /**
     * Parse RML without generating PDF (for debugging)
     * @param {string} rmlString - RML document as string
     * @returns {Promise<Object>} - Parsed document structure
     */
    async parse(rmlString) {
        return this.parser.parse(rmlString);
    }
}

// Export classes for advanced usage
export { DocumentParser } from "./parser/index.js";
export { PDFRenderer } from "./renderer/index.js";
export * from "./utils/index.js";

// Default export
export default RML2PDF;
