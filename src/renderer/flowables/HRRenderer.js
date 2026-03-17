import { parseColor } from "../../utils/colors.js";
import { ColorHelper } from "../../utils/ColorHelper.js";
import { parseWidth } from "../../utils/units.js";

/**
 * Render horizontal rule flowables
 */
export class HRRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this.colorHelper = new ColorHelper(pdfDoc);
    }

    applyStrokeColor(color) {
        this.colorHelper.applyStrokeColor(color);
    }

    render(hr, x, y, width, context, pageRenderer = null) {
        const height = (hr.spaceBefore || 6) + (hr.thickness || 1) + (hr.spaceAfter || 6);

        if (pageRenderer && pageRenderer.dryRun) {
            return height;
        }

        let currentY = y + (hr.spaceBefore || 6);

        // Calculate line width
        let lineWidth;
        if (typeof hr.width === "string" && hr.width.endsWith("%")) {
            lineWidth = (parseFloat(hr.width) / 100) * width;
        } else {
            lineWidth = parseWidth(hr.width, width) || width;
        }

        // Calculate X position
        let lineX = x;
        const align = (hr.align || "center").toLowerCase();
        if (align === "center") {
            lineX = x + (width - lineWidth) / 2;
        } else if (align === "right") {
            lineX = x + width - lineWidth;
        }

        // Draw line
        this.doc.save();
        const hrColor = parseColor(hr.color || "black", context.colors);
        this.applyStrokeColor(hrColor);
        this.doc.lineWidth(hr.thickness || 1);

        if (hr.dash) {
            const parts = String(hr.dash)
                .split(/[\s,]+/)
                .map(parseFloat)
                .filter((n) => !isNaN(n));
            if (parts.length > 0) {
                this.doc.dash(parts[0], { space: parts[1] || parts[0] });
            }
        }

        const lineY = currentY + (hr.thickness || 1) / 2;
        this.doc
            .moveTo(lineX, lineY)
            .lineTo(lineX + lineWidth, lineY)
            .stroke();
        this.doc.restore();

        return (hr.spaceBefore || 6) + (hr.thickness || 1) + (hr.spaceAfter || 6);
    }

    calculateHeight(hr, _width, _context) {
        return (hr.spaceBefore || 6) + (hr.thickness || 1) + (hr.spaceAfter || 6);
    }
}
