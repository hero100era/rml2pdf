import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";
import { PageRenderer } from "./PageRenderer.js";
import { fontManager } from "../utils/fonts.js";
import { createLogger } from "../utils/helpers.js";

/**
 * Main PDF renderer - orchestrates document generation
 */
export class PDFRenderer {
    constructor(parsedDoc, options = {}) {
        this.parsedDoc = parsedDoc;
        this.options = {
            compress: true,
            basePath: process.cwd(),
            ...options,
        };
        this.log = createLogger("PDFRenderer", this.options.debug);
    }

    /**
     * Render to PDF buffer
     */
    render() {
        return new Promise(async (resolve, reject) => {
            try {
                const chunks = [];

                // Create PDF document
                const doc = this.createDocument();

                // Register custom fonts
                this.registerFonts(doc);

                doc.on("data", (chunk) => chunks.push(chunk));
                doc.on("end", () => resolve(Buffer.concat(chunks)));
                doc.on("error", reject);

                // Create page renderer
                const pageRenderer = new PageRenderer(
                    doc,
                    this.parsedDoc,
                    this.options,
                );

                // Calculate exact page count
                const pageCount = await this.calculatePageCount();
                pageRenderer.setPageCount(pageCount);

                // Start first page
                await pageRenderer.startNewPage();

                // Render all story elements
                for (const element of this.parsedDoc.story) {
                    await pageRenderer.renderFlowable(element);
                }

                // Update actual page count
                pageRenderer.setPageCount(pageRenderer.pageNumber);

                // Post-process pages to fill in pageCount placeholders
                const range = doc.bufferedPageRange();
                for (let i = range.start; i < range.start + range.count; i++) {
                    doc.switchToPage(i);
                    pageRenderer.context.pageNumber = i + 1;
                    await pageRenderer._drawForegroundGraphics();
                }

                // End document
                doc.end();
            } catch (error) {
                this.log("Render error:", error);
                reject(error);
            }
        });
    }

    /**
     * Render to stream
     */
    async renderStream() {
        const doc = this.createDocument();
        this.registerFonts(doc);

        const pageRenderer = new PageRenderer(
            doc,
            this.parsedDoc,
            this.options,
        );
        const pageCount = await this.calculatePageCount();
        pageRenderer.setPageCount(pageCount);
        await pageRenderer.startNewPage();

        for (const element of this.parsedDoc.story) {
            await pageRenderer.renderFlowable(element);
        }

        // Update actual page count
        pageRenderer.setPageCount(pageRenderer.pageNumber);

        // Post-process pages
        const range = doc.bufferedPageRange();
        for (let i = range.start; i < range.start + range.count; i++) {
            doc.switchToPage(i);
            pageRenderer.context.pageNumber = i + 1;
            await pageRenderer._drawForegroundGraphics();
        }

        doc.end();
        return doc;
    }

    /**
     * Calculate exact page count by performing a dry run
     */
    async calculatePageCount() {
        // Create a dummy document for layout calculation
        const dummyDoc = this.createDocument();
        this.registerFonts(dummyDoc);

        const pageRenderer = new PageRenderer(
            dummyDoc,
            this.parsedDoc,
            { ...this.options, dryRun: true },
        );

        // Start first page
        await pageRenderer.startNewPage();

        // Render all story elements in dry run mode
        for (const element of this.parsedDoc.story) {
            await pageRenderer.renderFlowable(element);
        }

        return pageRenderer.pageNumber;
    }

    createDocument() {
        // Check for firstPageTemplate from story options
        let defaultTemplateName = this.parsedDoc.defaultTemplate;
        if (this.parsedDoc.storyOptions?.firstPageTemplate) {
            defaultTemplateName = this.parsedDoc.storyOptions.firstPageTemplate;
        }

        const template =
            this.parsedDoc.templates[defaultTemplateName];
        const pageSize = template?.pageSize || [595, 842];

        const options = {
            size: pageSize,
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
            autoFirstPage: false,
            bufferPages: true,
            compress: this.options.compress,
            info: this.parsedDoc.info || {},
        };

        if (this.parsedDoc.encryption) {
            options.userPassword = this.parsedDoc.encryption.userPassword;
            options.ownerPassword = this.parsedDoc.encryption.ownerPassword;
            options.permissions = this.parsedDoc.encryption.permissions;
        }

        return new PDFDocument(options);
    }

    registerFonts(doc) {
        // Register fonts from stylesheet
        for (const [name, fontInfo] of Object.entries(this.parsedDoc.fonts)) {
            try {
                let fontPath = fontInfo.file;
                if (!path.isAbsolute(fontPath)) {
                    fontPath = path.join(this.options.basePath, fontPath);
                }
                if (fs.existsSync(fontPath)) {
                    doc.registerFont(name, fontPath);
                    fontManager.registerFont(name, fontPath);
                } else {
                    this.log(`Font file not found: ${fontPath}`);
                }
            } catch (e) {
                this.log(`Error registering font ${name}:`, e);
            }
        }

        // Register fonts from docinit
        if (this.parsedDoc.fontRegistrations) {
            for (const reg of this.parsedDoc.fontRegistrations) {
                try {
                    if (reg.type === "ttf" && reg.faceName && reg.fileName) {
                        let fontPath = reg.fileName;
                        if (!path.isAbsolute(fontPath)) {
                            fontPath = path.join(this.options.basePath, fontPath);
                        }
                        if (fs.existsSync(fontPath)) {
                            doc.registerFont(reg.faceName, fontPath);
                            fontManager.registerFont(reg.faceName, fontPath);
                        } else {
                            this.log(`TTF font file not found: ${fontPath}`);
                        }
                    } else if (reg.type === "family" && reg.name) {
                        // Register font family with variants
                        const variants = {};
                        for (const variant of ["normal", "bold", "italic", "boldItalic"]) {
                            if (reg[variant]) {
                                let variantPath = reg[variant];
                                if (!path.isAbsolute(variantPath)) {
                                    variantPath = path.join(this.options.basePath, variantPath);
                                }
                                if (fs.existsSync(variantPath)) {
                                    const variantName =
                                        variant === "normal" ? reg.name : `${reg.name}-${variant}`;
                                    doc.registerFont(variantName, variantPath);
                                    variants[variant] = variantPath;
                                } else {
                                    this.log(`Font variant file not found: ${variantPath}`);
                                }
                            }
                        }
                        if (Object.keys(variants).length > 0) {
                            fontManager.registerFontFamily(reg.name, variants);
                        }
                    }
                } catch (e) {
                    this.log("Error in font registration loop:", e);
                }
            }
        }

        // Process font mappings for bold/italic variants
        if (this.parsedDoc.fontMappings) {
            for (const mapping of this.parsedDoc.fontMappings) {
                try {
                    fontManager.registerFont(mapping.psName, null, mapping.faceName, {
                        bold: mapping.bold === 1,
                        italic: mapping.italic === 1,
                    });
                } catch (e) {
                    this.log("Error in font mapping:", e);
                }
            }
        }
    }
}
