import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";
import { Writable } from "stream";
import { setImmediate } from "timers/promises";
import { PageRenderer } from "./PageRenderer.js";
import { createLogger, isPathInside } from "../utils/helpers.js";
import { getRenderContext } from "../runtime/RenderContext.js";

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
        this.renderContext = getRenderContext(this.options);
        this.options.renderContext = this.renderContext;
        this.log = createLogger(
            "PDFRenderer",
            this.options.debug,
            this.options,
        );
    }

    /**
     * Render to PDF buffer
     */
    async render() {
        try {
            const chunks = [];
            const doc = this.createDocument();
            const result = new Promise((resolve, reject) => {
                const output = new Writable({
                    write(chunk, _encoding, callback) {
                        chunks.push(Buffer.from(chunk));
                        callback();
                    },
                });

                output.on("finish", () => resolve(Buffer.concat(chunks)));
                output.on("error", reject);
                doc.on("error", reject);
                doc.pipe(output);
            });

            await this._renderDocument(doc);
            return await result;
        } catch (error) {
            this.log("Render error:", error);
            throw error;
        }
    }

    /**
     * Render to stream. The caller must attach error listeners and pipe synchronously.
     * @returns {PDFDocument} The PDF stream
     */
    renderStream() {
        // Create the document immediately in this tick
        const doc = this.createDocument();

        // Start processing. setImmediate allows the caller to attach 'error' and 'pipe' listeners
        // before any actual writing happens on the stream.
        setImmediate(() => {
            this._renderDocument(doc).catch((error) => {
                if (doc.listenerCount("error") > 0) {
                    doc.emit("error", error);
                } else {
                    this.log("Unhandled streaming render error:", error);
                }
            });
        });

        return doc;
    }

    /**
     * Common rendering logic for buffer and stream
     * @private
     * @param {PDFDocument} doc - The document instance to render into
     * @returns {Promise<PDFDocument>}
     */
    async _renderDocument(doc) {
        if (!doc) {
            throw new Error("_renderDocument requires a doc instance");
        }

        // Register custom fonts
        this.registerFonts(doc);

        // Create page renderer
        const pageRenderer = new PageRenderer(
            doc,
            this.parsedDoc,
            this.options,
        );

        // Calculate exact page count if requested
        if (this.options.computePageCount) {
            const pageCount = await this.calculatePageCount();
            pageRenderer.setPageCount(pageCount);
        } else {
            pageRenderer.setPageCount(null);
        }

        // Inform pageRenderer that we will draw foreground graphics separately in post-processing
        // to avoid double-drawing during the story render pass.
        pageRenderer._suppressInlineForeground = true;

        // Start first page
        await pageRenderer.startNewPage();

        // Render all story elements
        for (const element of this._buildStoryFlowables(this.parsedDoc.story)) {
            await pageRenderer.renderFlowable(element);
        }

        // Update actual page count
        pageRenderer.setPageCount(pageRenderer.pageNumber);

        // Post-process pages to fill in pageCount placeholders and draw foreground graphics
        const range = doc.bufferedPageRange();
        for (let i = range.start; i < range.start + range.count; i++) {
            doc.switchToPage(i);
            pageRenderer.context.pageNumber = i + 1;
            await pageRenderer._drawForegroundGraphics();
        }

        this._finalizeDocument(doc);

        await pageRenderer.cleanup();

        return doc;
    }

    _finalizeDocument(doc) {
        doc.end();
    }

    /**
     * Calculate exact page count by performing a dry run
     */
    async calculatePageCount() {
        // Create a dummy document for layout calculation
        const dummyDoc = this.createDocument();
        this.registerFonts(dummyDoc);

        const pageRenderer = new PageRenderer(dummyDoc, this.parsedDoc, {
            ...this.options,
            dryRun: true,
        });

        // Start first page
        await pageRenderer.startNewPage();

        // Render all story elements in dry run mode
        for (const element of this._buildStoryFlowables(this.parsedDoc.story)) {
            await pageRenderer.renderFlowable(element);
        }

        const count = pageRenderer.pageNumber;
        await pageRenderer.cleanup();
        dummyDoc.end();

        return count;
    }

    createDocument() {
        // Check for firstPageTemplate from story options
        let defaultTemplateName = this.parsedDoc.defaultTemplate;
        if (this.parsedDoc.storyOptions?.firstPageTemplate) {
            defaultTemplateName = this.parsedDoc.storyOptions.firstPageTemplate;
        }

        const template = this.parsedDoc.templates[defaultTemplateName];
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

    _flowableKeepWithNext(element) {
        if (!element) return false;
        if (
            element.keepWithNext !== undefined &&
            element.keepWithNext !== null
        ) {
            return Boolean(element.keepWithNext);
        }

        if (element.type === "para") {
            const styleName = element.style || "Normal";
            const style = this.parsedDoc.styles?.[styleName];
            return Boolean(style?.keepWithNext);
        }

        return false;
    }

    _buildStoryFlowables(story = []) {
        const batched = [];

        for (let i = 0; i < story.length; i++) {
            const group = [story[i]];

            while (
                i < story.length - 1 &&
                this._flowableKeepWithNext(story[i])
            ) {
                group.push(story[++i]);
            }

            batched.push(
                group.length === 1
                    ? group[0]
                    : { type: "keepTogether", children: group },
            );
        }

        return batched;
    }

    registerFonts(doc) {
        const missingFonts = [];
        const unsupportedRegistrations = [];
        const { fontRegistry, diagnostics } = this.renderContext;

        // Register fonts from stylesheet
        for (const [name, fontInfo] of Object.entries(this.parsedDoc.fonts)) {
            try {
                let fontPath = fontInfo.file;
                if (!path.isAbsolute(fontPath)) {
                    fontPath = path.join(this.options.basePath, fontPath);
                }

                // Check for path confinement
                if (!isPathInside(this.options.basePath, fontPath)) {
                    this.log(
                        `Security Warning: Font path ${fontPath} is outside the base path and will be skipped.`,
                    );
                    missingFonts.push({
                        name,
                        path: fontPath,
                        source: "stylesheet (restricted)",
                    });
                    continue;
                }

                if (fs.existsSync(fontPath)) {
                    doc.registerFont(name, fontPath);
                    fontRegistry.registerFont(name, fontPath);
                } else {
                    missingFonts.push({
                        name,
                        path: fontPath,
                        source: "stylesheet",
                    });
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
                            fontPath = path.join(
                                this.options.basePath,
                                fontPath,
                            );
                        }

                        // Check for path confinement
                        if (!isPathInside(this.options.basePath, fontPath)) {
                            this.log(
                                `Security Warning: Font path ${fontPath} is outside the base path and will be skipped.`,
                            );
                            missingFonts.push({
                                name: reg.faceName,
                                path: fontPath,
                                source: "docinit (restricted)",
                            });
                            continue;
                        }

                        if (fs.existsSync(fontPath)) {
                            doc.registerFont(reg.faceName, fontPath);
                            fontRegistry.registerFont(reg.faceName, fontPath);
                        } else {
                            missingFonts.push({
                                name: reg.faceName,
                                path: fontPath,
                                source: "docinit",
                            });
                        }
                    } else if (reg.type === "family" && reg.name) {
                        // Register font family with variants
                        const variants = {};
                        for (const variant of [
                            "normal",
                            "bold",
                            "italic",
                            "boldItalic",
                        ]) {
                            if (reg[variant]) {
                                let variantPath = reg[variant];
                                if (!path.isAbsolute(variantPath)) {
                                    variantPath = path.join(
                                        this.options.basePath,
                                        variantPath,
                                    );
                                }

                                // Check for path confinement
                                if (
                                    !isPathInside(
                                        this.options.basePath,
                                        variantPath,
                                    )
                                ) {
                                    this.log(
                                        `Security Warning: Font variant path ${variantPath} is outside the base path and will be skipped.`,
                                    );
                                    missingFonts.push({
                                        name: `${reg.name} (${variant})`,
                                        path: variantPath,
                                        source: "docinit family (restricted)",
                                    });
                                    continue;
                                }

                                if (fs.existsSync(variantPath)) {
                                    const variantSuffix =
                                        variant === "boldItalic"
                                            ? "BoldItalic"
                                            : variant.charAt(0).toUpperCase() +
                                            variant.slice(1);
                                    const variantName =
                                        variant === "normal"
                                            ? reg.name
                                            : `${reg.name}-${variantSuffix}`;
                                    doc.registerFont(variantName, variantPath);
                                    variants[variant] = variantPath;
                                } else {
                                    missingFonts.push({
                                        name: `${reg.name} (${variant})`,
                                        path: variantPath,
                                        source: "docinit family",
                                    });
                                }
                            }
                        }
                        if (Object.keys(variants).length > 0) {
                            fontRegistry.registerFontFamily(reg.name, variants);
                        }
                    } else if (reg.type) {
                        unsupportedRegistrations.push(reg);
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
                    fontRegistry.registerFont(
                        mapping.psName,
                        null,
                        mapping.faceName,
                        {
                            bold: mapping.bold === 1,
                            italic: mapping.italic === 1,
                        },
                    );
                } catch (e) {
                    this.log("Error in font mapping:", e);
                }
            }
        }

        // Log missing fonts as a group if any
        if (missingFonts.length > 0) {
            const fontList = missingFonts
                .map((f) => `  - ${f.name}: ${f.path} (from ${f.source})`)
                .join("\n");
            diagnostics.warn(
                `[PDFRenderer] Warning: The following custom fonts were not found and will fall back to defaults:\n${fontList}`,
            );
        }

        if (unsupportedRegistrations.length > 0) {
            const registrationList = unsupportedRegistrations
                .map((reg) => `  - ${reg.type}: ${JSON.stringify(reg)}`)
                .join("\n");
            diagnostics.warn(
                `[PDFRenderer] Warning: The following font registrations are parsed but not supported by this renderer:\n${registrationList}`,
            );
        }
    }
}
