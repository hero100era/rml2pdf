import { parseColor } from "../../utils/colors.js";
import { ColorHelper } from "../../utils/ColorHelper.js";
import { parseWidth } from "../../utils/units.js";
import {
    DEFAULT_HR_SPACE_BEFORE,
    DEFAULT_HR_SPACE_AFTER,
    DEFAULT_HR_THICKNESS,
} from "../../utils/constants.js";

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
        const height =
            (hr.spaceBefore || DEFAULT_HR_SPACE_BEFORE) +
            (hr.thickness || DEFAULT_HR_THICKNESS) +
            (hr.spaceAfter || DEFAULT_HR_SPACE_AFTER);

        if (pageRenderer && pageRenderer.dryRun) {
            return height;
        }

        let currentY = y + (hr.spaceBefore || DEFAULT_HR_SPACE_BEFORE);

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
        this.doc.lineWidth(hr.thickness || DEFAULT_HR_THICKNESS);

        if (hr.dash) {
            const parts = String(hr.dash)
                .split(/[\s,]+/)
                .map(parseFloat)
                .filter((n) => !isNaN(n));
            if (parts.length > 0) {
                this.doc.dash(parts[0], { space: parts[1] || parts[0] });
            }
        }

        const lineY = currentY + (hr.thickness || DEFAULT_HR_THICKNESS) / 2;
        this.doc
            .moveTo(lineX, lineY)
            .lineTo(lineX + lineWidth, lineY)
            .stroke();
        this.doc.restore();

        return (
            (hr.spaceBefore || DEFAULT_HR_SPACE_BEFORE) +
            (hr.thickness || DEFAULT_HR_THICKNESS) +
            (hr.spaceAfter || DEFAULT_HR_SPACE_AFTER)
        );
    }

    calculateHeight(hr, _width, _context) {
        return (
            (hr.spaceBefore || DEFAULT_HR_SPACE_BEFORE) +
            (hr.thickness || DEFAULT_HR_THICKNESS) +
            (hr.spaceAfter || DEFAULT_HR_SPACE_AFTER)
        );
    }
}
