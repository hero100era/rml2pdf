import fs from "fs";
import path from "path";
import { createLogger, isPathInside } from "../../utils/helpers.js";
import { DedupWarner } from "../../utils/DedupWarner.js";
import {
    DEFAULT_IMAGE_HEIGHT,
    DEFAULT_IMAGE_WIDTH_PERCENT,
} from "../../utils/constants.js";

/**
 * Render image flowables
 */
export class ImageRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this.log = createLogger("ImageRenderer", options.debug, options);
        this.warner = new DedupWarner(options.renderContext?.diagnostics || options.diagnostics || null);
    }

    /**
     * Resolve image path based on context
     * @param {string} imagePath
     * @param {Object} context
     * @returns {string}
     */
    resolveImagePath(imagePath, context) {
        if (imagePath.startsWith("data:")) {
            return imagePath;
        }

        const basePath = context.basePath || process.cwd();
        const resolved = path.isAbsolute(imagePath)
            ? path.resolve(imagePath)
            : path.resolve(basePath, imagePath);

        if (!isPathInside(basePath, resolved)) {
            this.log(
                `Security Warning: Image path ${resolved} is outside the base path and will be skipped.`,
            );
            return "/invalid/security/restricted/path";
        }

        return resolved;
    }

    /**
     * Calculate image dimensions based on RML attributes and actual image size
     * @param {Object} image - Image element with width/height attributes
     * @param {number} frameWidth - Width available in frame
     * @param {Object} pdfImage - Opened PDF image object
     * @returns {Object} {width, height} Calculated dimensions
     * @private
     */
    _calculateDimensions(image, frameWidth, pdfImage) {
        let imgWidth = image.width;
        let imgHeight = image.height;

        const actualWidth = pdfImage.width;
        const actualHeight = pdfImage.height;

        if (!imgWidth && !imgHeight) {
            // No dimensions specified: default to 80% of frame width
            imgWidth = frameWidth * DEFAULT_IMAGE_WIDTH_PERCENT;
            imgHeight = (imgWidth / actualWidth) * actualHeight;
        } else if (imgWidth && !imgHeight) {
            // Width specified, calculate height preserving aspect ratio
            imgHeight = (imgWidth / actualWidth) * actualHeight;
        } else if (!imgWidth && imgHeight) {
            // Height specified, calculate width preserving aspect ratio
            imgWidth = (imgHeight / actualHeight) * actualWidth;
        }
        // Both specified: use as-is

        let finalWidth = imgWidth;
        let finalHeight = imgHeight;

        if (image.scaleDown) {
            let scaleFactor = 1;
            const widthLimit = image.maxWidth || frameWidth;
            if (widthLimit && finalWidth > widthLimit) {
                scaleFactor = Math.min(scaleFactor, widthLimit / finalWidth);
            }
            if (frameWidth && finalWidth > frameWidth) {
                scaleFactor = Math.min(scaleFactor, frameWidth / finalWidth);
            }
            if (image.maxHeight && finalHeight > image.maxHeight) {
                scaleFactor = Math.min(
                    scaleFactor,
                    image.maxHeight / finalHeight,
                );
            }
            scaleFactor = Math.min(scaleFactor, 1);
            finalWidth *= scaleFactor;
            finalHeight *= scaleFactor;
        }

        return { width: finalWidth, height: finalHeight };
    }

    /**
     * Calculate height that will be consumed by the image
     * @param {Object} image - Image element
     * @param {number} width - Width available in frame
     * @param {Object} context - Rendering context
     * @returns {number}
     */
    calculateHeight(image, width, context) {
        try {
            const imagePath = this.resolveImagePath(image.file, context);

            if (!fs.existsSync(imagePath) && !imagePath.startsWith("data:")) {
                return (
                    (image.spaceBefore || 0) +
                    DEFAULT_IMAGE_HEIGHT +
                    (image.spaceAfter || 0)
                );
            }

            const pdfImage = this.doc.openImage(imagePath);
            const dimensions = this._calculateDimensions(
                image,
                width,
                pdfImage,
            );

            return (
                (image.spaceBefore || 0) +
                dimensions.height +
                (image.spaceAfter || 0)
            );
        } catch (e) {
            this.warner.warn(
                `image-height:${image.file}`,
                `[ImageRenderer] Failed to calculate image height for ${image.file}: ${e.message}`,
            );
            return (
                (image.spaceBefore || 0) +
                DEFAULT_IMAGE_HEIGHT +
                (image.spaceAfter || 0)
            );
        }
    }

    /**
     * Render an image
     * @returns {number} Height consumed
     */
    render(image, x, y, width, context, pageRenderer = null) {
        const currentY = y + (image.spaceBefore || 0);

        try {
            const imagePath = this.resolveImagePath(image.file, context);

            // Check if file exists
            if (!fs.existsSync(imagePath) && !imagePath.startsWith("data:")) {
                this.log(`Image not found: ${imagePath}`);
                return (
                    (image.spaceBefore || 0) +
                    DEFAULT_IMAGE_HEIGHT +
                    (image.spaceAfter || 0)
                );
            }

            // Get image and calculate dimensions
            const pdfImage = this.doc.openImage(imagePath);
            const dimensions = this._calculateDimensions(
                image,
                width,
                pdfImage,
            );

            const consumedHeight =
                (image.spaceBefore || 0) +
                dimensions.height +
                (image.spaceAfter || 0);
            if (pageRenderer && pageRenderer.dryRun) {
                return consumedHeight;
            }

            // Build options for PDFKit
            const options = {};
            if (image.preserveAspectRatio) {
                options.fit = [dimensions.width, dimensions.height];
            } else {
                options.width = dimensions.width;
                options.height = dimensions.height;
            }

            // Calculate X position based on alignment
            let imgX = x;
            const align = (image.align || "left").toLowerCase();
            if (align === "center") {
                imgX = x + (width - dimensions.width) / 2;
            } else if (align === "right") {
                imgX = x + width - dimensions.width;
            }

            // Draw image
            this.doc.image(imagePath, imgX, currentY, options);

            return consumedHeight;
        } catch (e) {
            this.warner.warn(
                `image-render:${image.file}`,
                `[ImageRenderer] Failed to render image ${image.file}: ${e.message}`,
            );
            return (
                (image.spaceBefore || 0) +
                DEFAULT_IMAGE_HEIGHT +
                (image.spaceAfter || 0)
            );
        }
    }
}
