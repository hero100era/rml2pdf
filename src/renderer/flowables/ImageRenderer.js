import fs from "fs";
import path from "path";
import { createLogger } from "../../utils/helpers.js";

/**
 * Render image flowables
 */
export class ImageRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this.log = createLogger("ImageRenderer", options.debug);
    }

    /**
     * Resolve image path based on context
     * @param {string} imagePath
     * @param {Object} context
     * @returns {string}
     */
    resolveImagePath(imagePath, context) {
        if (!path.isAbsolute(imagePath) && !imagePath.startsWith("data:")) {
            return path.join(context.basePath || process.cwd(), imagePath);
        }
        return imagePath;
    }

    /**
     * Calculate height that will be consumed by the image
     * @param {Object} image - Image element
     * @param {number} availableWidth - Width available in frame
     * @param {Object} context - Rendering context
     * @returns {number}
     */
    calculateHeight(image, availableWidth, context) {
        let height = 0;
        try {
            const imagePath = this.resolveImagePath(image.file, context);

            if (!fs.existsSync(imagePath) && !imagePath.startsWith("data:")) {
                return (image.spaceBefore || 0) + 20 + (image.spaceAfter || 0);
            }

            let imgWidth = image.width; // Explicit width from RML
            let imgHeight = image.height; // Explicit height from RML

            if (!imgWidth && !imgHeight) {
                imgWidth = availableWidth * 0.8;
            }

            // If we have one dimension but not the other, or neither, get actual dimensions
            if (!imgWidth || !imgHeight) {
                const img = this.doc.openImage(imagePath);
                const actualWidth = img.width;
                const actualHeight = img.height;

                if (!imgWidth && !imgHeight) {
                    // Both missing: scale to imgWidth (80% frame) preserving ratio
                    imgHeight = (imgWidth / actualWidth) * actualHeight;
                } else if (imgWidth && !imgHeight) {
                    // Width provided, height missing: preserve ratio
                    imgHeight = (imgWidth / actualWidth) * actualHeight;
                } else if (!imgWidth && imgHeight) {
                    // Height provided, width missing: preserve ratio (actually width doesn't affect height consumed as much)
                    // but we calculate it for consistency if needed.
                }
            }

            height = (image.spaceBefore || 0) + (imgHeight || 20) + (image.spaceAfter || 0);
        } catch (e) {
            this.log(`Failed to calculate image height: ${image.file}`, e.message);
            height = (image.spaceBefore || 0) + 20 + (image.spaceAfter || 0);
        }
        return height;
    }

    /**
     * Render an image
     * @returns {number} Height consumed
     */
    render(image, x, y, width, context, pageRenderer = null) {
        let currentY = y + (image.spaceBefore || 0);

        try {
            const imagePath = this.resolveImagePath(image.file, context);

            // Check if file exists
            if (!fs.existsSync(imagePath) && !imagePath.startsWith("data:")) {
                this.log(`Image not found: ${imagePath}`);
                return (image.spaceBefore || 0) + 20 + (image.spaceAfter || 0);
            }

            // Determine dimensions
            let imgWidth = image.width;
            let imgHeight = image.height;

            const pdfImage = this.doc.openImage(imagePath);
            const actualWidth = pdfImage.width;
            const actualHeight = pdfImage.height;

            if (!imgWidth && !imgHeight) {
                imgWidth = width * 0.8;
                imgHeight = (imgWidth / actualWidth) * actualHeight;
            } else if (imgWidth && !imgHeight) {
                imgHeight = (imgWidth / actualWidth) * actualHeight;
            } else if (!imgWidth && imgHeight) {
                imgWidth = (imgHeight / actualHeight) * actualWidth;
            }

            const consumedHeight = (image.spaceBefore || 0) + imgHeight + (image.spaceAfter || 0);
            if (pageRenderer && pageRenderer.dryRun) {
                return consumedHeight;
            }

            // Build options
            const options = {};
            if (imgWidth && imgHeight) {
                if (image.preserveAspectRatio) {
                    options.fit = [imgWidth, imgHeight];
                } else {
                    options.width = imgWidth;
                    options.height = imgHeight;
                }
            } else if (imgWidth) {
                options.width = imgWidth;
            } else if (imgHeight) {
                options.height = imgHeight;
            }

            // Calculate X position based on alignment
            let imgX = x;
            const displayWidth = imgWidth || 100;

            const align = (image.align || "left").toLowerCase();
            if (align === "center") {
                imgX = x + (width - displayWidth) / 2;
            } else if (align === "right") {
                imgX = x + width - displayWidth;
            }

            // Draw image
            this.doc.image(imagePath, imgX, currentY, options);

            return (image.spaceBefore || 0) + imgHeight + (image.spaceAfter || 0);
        } catch (e) {
            this.log(`Failed to render image: ${image.file}`, e.message);
            return (image.spaceBefore || 0) + 20 + (image.spaceAfter || 0);
        }
    }
}
