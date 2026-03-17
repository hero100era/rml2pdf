import { parseColor } from "../../utils/colors.js";
import { fontManager } from "../../utils/fonts.js";
import { deepMerge, replacePlaceholders, normalizeWhitespace } from "../../utils/helpers.js";

/**
 * Render paragraph flowables with rich text support
 */
export class ParagraphRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
        this._heightCache = new WeakMap();
    }

    applyFillColor(color) {
        if (color && typeof color === 'object' && color.alpha !== undefined) {
            this.doc.fillColor(color, color.alpha);
        } else {
            this.doc.fillColor(color);
        }
    }

    applyStrokeColor(color) {
        if (color && typeof color === 'object' && color.alpha !== undefined) {
            this.doc.strokeColor(color, color.alpha);
        } else {
            this.doc.strokeColor(color);
        }
    }

    /**
     * Render a paragraph
     * @returns {number} Height consumed
     */
    render(para, x, y, width, context) {
        const style = this.resolveStyle(para, context);
        const textHeight = this.calculateHeight(para, width, context);
        const drawHeight = textHeight - (style.spaceBefore || 0) - (style.spaceAfter || 0);

        // Space before
        let currentY = y + (style.spaceBefore || 0);

        const padding = style.borderPadding || 0;
        const borderWidth = style.borderWidth || 0;
        const borderTopWidth = style.borderTopWidth !== undefined ? style.borderTopWidth : borderWidth;
        const borderBottomWidth = style.borderBottomWidth !== undefined ? style.borderBottomWidth : borderWidth;
        const borderLeftWidth = style.borderLeftWidth !== undefined ? style.borderLeftWidth : borderWidth;
        const borderRightWidth = style.borderRightWidth !== undefined ? style.borderRightWidth : borderWidth;

        const borderBoxX = x + (style.leftIndent || 0);
        const borderBoxWidth = width - (style.leftIndent || 0) - (style.rightIndent || 0);
        const borderBoxHeight = drawHeight;

        // Draw background
        if (style.backColor) {
            this.drawBackground(borderBoxX, currentY, borderBoxWidth, borderBoxHeight, style, context);
        }

        // Draw border
        if (borderWidth > 0 || borderTopWidth > 0 || borderBottomWidth > 0 || borderLeftWidth > 0 || borderRightWidth > 0) {
            this.drawBorder(borderBoxX, currentY, borderBoxWidth, borderBoxHeight, style, context);
        }

        // Draw bullet
        if (para.bulletText) {
            this.drawBullet(para, x, currentY, style, context);
        }

        // Set up text options
        const textWidth = width - (style.leftIndent || 0) - (style.rightIndent || 0) - (padding * 2) - borderLeftWidth - borderRightWidth;
        const textOptions = {
            width: textWidth,
            align: style.alignment || "left",
            lineGap: (style.leading || style.fontSize * 1.2) - style.fontSize,
            indent: style.firstLineIndent || 0,
        };

        const textX = x + (style.leftIndent || 0) + padding + borderLeftWidth;
        const textY = currentY + padding + borderTopWidth;

        // Use pre-laid out lines if available (from split)
        if (para._lines) {
            this._drawLines(para._lines, textX, textY, textOptions, style, context);
            return textHeight;
        }

        // Check if we have rich formatting
        const hasFormatting = this.hasRichFormatting(para.content);

        if (hasFormatting) {
            this.drawRichText(
                para.content,
                textX,
                textY,
                textOptions,
                style,
                context
            );
        } else {
            const plainText = this.getPlainText(para.content, context).trim();
            this.drawSimpleText(
                plainText,
                textX,
                textY,
                textOptions,
                style,
                context
            );
        }

        return textHeight;
    }

    /**
     * Calculate height consumed by a paragraph
     */
    calculateHeight(para, width, context) {
        // Simple caching
        const cacheKey = width;
        if (!this._heightCache.has(para)) {
            this._heightCache.set(para, new Map());
        }
        const paraCache = this._heightCache.get(para);
        if (paraCache.has(cacheKey)) {
            return paraCache.get(cacheKey);
        }

        const style = this.resolveStyle(para, context);

        if (para._lines) {
            const lineHeight = style.leading || style.fontSize * 1.2;
            const textHeight = para._lines.length * lineHeight;
            const padding = style.borderPadding || 0;
            const borderWidth = style.borderWidth || 0;
            const borderTopWidth = style.borderTopWidth !== undefined ? style.borderTopWidth : borderWidth;
            const borderBottomWidth = style.borderBottomWidth !== undefined ? style.borderBottomWidth : borderWidth;
            const hasAnyVisibleBorder = style.backColor || borderWidth > 0 || borderTopWidth > 0 || borderBottomWidth > 0;
            const extraVertical = hasAnyVisibleBorder ? (padding * 2) + borderTopWidth + borderBottomWidth : 0;
            const height = (style.spaceBefore || 0) + textHeight + extraVertical + (style.spaceAfter || 0);
            paraCache.set(cacheKey, height);
            return height;
        }

        if ((!para.content || para.content.length === 0) && !para.bulletText) {
            const height = (
                (style.spaceBefore || 0) +
                (style.leading || style.fontSize || 12) +
                (style.spaceAfter || 0)
            );
            paraCache.set(cacheKey, height);
            return height;
        }

        const padding = style.borderPadding || 0;
        const borderWidth = style.borderWidth || 0;
        const borderTopWidth = style.borderTopWidth !== undefined ? style.borderTopWidth : borderWidth;
        const borderBottomWidth = style.borderBottomWidth !== undefined ? style.borderBottomWidth : borderWidth;
        const borderLeftWidth = style.borderLeftWidth !== undefined ? style.borderLeftWidth : borderWidth;
        const borderRightWidth = style.borderRightWidth !== undefined ? style.borderRightWidth : borderWidth;

        const textWidth = width - (style.leftIndent || 0) - (style.rightIndent || 0) - (padding * 2) - borderLeftWidth - borderRightWidth;

        // Accurate calculation using layout logic
        if (this.hasRichFormatting(para.content)) {
            const lines = this._layoutLines(para.content, textWidth, style, context);
            const lineHeight = style.leading || style.fontSize * 1.2;
            const textHeight = lines.length * lineHeight;
            const hasAnyVisibleBorder = style.backColor || borderWidth > 0 || borderTopWidth > 0 || borderBottomWidth > 0 || borderLeftWidth > 0 || borderRightWidth > 0;
            const extraVertical = hasAnyVisibleBorder ? (padding * 2) + borderTopWidth + borderBottomWidth : 0;
            const height = (style.spaceBefore || 0) + textHeight + extraVertical + (style.spaceAfter || 0);
            paraCache.set(cacheKey, height);
            return height;
        } else {
            // For simple text, heightOfString is faster and sufficient
            const plainText = this.getPlainText(para.content, context).trim();
            const textOptions = {
                width: textWidth,
                align: style.alignment || "left",
                lineGap: (style.leading || style.fontSize * 1.2) - style.fontSize,
                indent: style.firstLineIndent || 0,
            };

            this.doc.font(fontManager.resolveFont(style.fontName)).fontSize(style.fontSize);
            const textHeight = this.doc.heightOfString(plainText || " ", textOptions);
            const hasAnyVisibleBorder = style.backColor || borderWidth > 0 || borderTopWidth > 0 || borderBottomWidth > 0 || borderLeftWidth > 0 || borderRightWidth > 0;
            const extraVertical = hasAnyVisibleBorder ? (padding * 2) + borderTopWidth + borderBottomWidth : 0;
            const height = (style.spaceBefore || 0) + textHeight + extraVertical + (style.spaceAfter || 0);
            paraCache.set(cacheKey, height);
            return height;
        }
    }

    /**
     * Split paragraph into two parts
     * @returns {Promise<[Object, Object]>} [fittingPart, remainingPart]
     */
    async split(para, width, availableHeight, context) {
        const style = this.resolveStyle(para, context);
        const spaceBefore = style.spaceBefore || 0;
        const padding = style.borderPadding || 0;
        const borderWidth = style.borderWidth || 0;
        const borderTopWidth = style.borderTopWidth !== undefined ? style.borderTopWidth : borderWidth;
        const borderBottomWidth = style.borderBottomWidth !== undefined ? style.borderBottomWidth : borderWidth;
        const borderLeftWidth = style.borderLeftWidth !== undefined ? style.borderLeftWidth : borderWidth;
        const borderRightWidth = style.borderRightWidth !== undefined ? style.borderRightWidth : borderWidth;

        const netAvailableHeight = availableHeight - spaceBefore - borderTopWidth - padding;
        const lineHeight = style.leading || style.fontSize * 1.2;

        if (netAvailableHeight < lineHeight) return null;

        const textWidth = width - (style.leftIndent || 0) - (style.rightIndent || 0) - (padding * 2) - borderLeftWidth - borderRightWidth;
        const lines = this._layoutLines(para.content, textWidth, style, context);

        if (lines.length <= 1) return null;

        let fitLinesCount = Math.floor(netAvailableHeight / lineHeight);
        if (fitLinesCount <= 0) return null;
        if (fitLinesCount >= lines.length) return null;

        // Create two paragraphs from split content
        // This is complex because we need to reconstruct the rich text segments
        // A simpler way is to just use the pre-laid out lines and render them
        // but our system expects "flowables" to be elements.
        
        // For now, let's implement a "partial paragraph" type or just split the content array if possible.
        // Actually, the most robust way is to pass the lines directly.
        
        const fitLines = lines.slice(0, fitLinesCount);
        const remainingLines = lines.slice(fitLinesCount);

        const fittingPara = {
            ...para,
            _lines: fitLines,
            spaceAfter: 0,
            // Disable bottom border for fitting part
            borderBottomWidth: 0,
        };

        const remainingPara = {
            ...para,
            _lines: remainingLines,
            spaceBefore: 0,
            bulletText: null, // Don't repeat bullet
            // Disable top border for remaining part
            borderTopWidth: 0,
        };

        return [fittingPara, remainingPara];
    }

    resolveStyle(para, context) {
        // Get base style from stylesheet
        const styleName = para.style || "Normal";
        let baseStyle = context.styles?.[styleName] || context.styles?.Normal || {};

        // Resolve parent chain
        if (baseStyle.parent && context.styles?.[baseStyle.parent]) {
            baseStyle = deepMerge(
                this.resolveStyle({ style: baseStyle.parent }, context),
                baseStyle
            );
        }

        // Default values
        const defaults = {
            fontName: "Helvetica",
            fontSize: 10,
            leading: 12,
            alignment: "left",
            textColor: "black",
            leftIndent: 0,
            rightIndent: 0,
            firstLineIndent: 0,
            spaceBefore: 0,
            spaceAfter: 0,
            borderWidth: 0,
            borderPadding: 0,
        };

        // Merge: defaults -> base style -> inline overrides
        const style = { ...defaults, ...baseStyle };

        // Apply inline overrides
        if (para.fontName) style.fontName = para.fontName;
        if (para.fontSize) style.fontSize = para.fontSize;
        if (para.leading) style.leading = para.leading;
        if (para.alignment) style.alignment = para.alignment;
        if (para.textColor) style.textColor = para.textColor;
        if (para.backColor) style.backColor = para.backColor;
        if (para.leftIndent !== null && para.leftIndent !== undefined) style.leftIndent = para.leftIndent;
        if (para.rightIndent !== null && para.rightIndent !== undefined) style.rightIndent = para.rightIndent;
        if (para.firstLineIndent !== null && para.firstLineIndent !== undefined) style.firstLineIndent = para.firstLineIndent;
        if (para.spaceBefore !== null && para.spaceBefore !== undefined) style.spaceBefore = para.spaceBefore;
        if (para.spaceAfter !== null && para.spaceAfter !== undefined) style.spaceAfter = para.spaceAfter;
        if (para.borderWidth !== undefined) style.borderWidth = para.borderWidth;
        if (para.borderLeftWidth !== undefined) style.borderLeftWidth = para.borderLeftWidth;
        if (para.borderRightWidth !== undefined) style.borderRightWidth = para.borderRightWidth;
        if (para.borderTopWidth !== undefined) style.borderTopWidth = para.borderTopWidth;
        if (para.borderBottomWidth !== undefined) style.borderBottomWidth = para.borderBottomWidth;
        if (para.borderColor) style.borderColor = para.borderColor;
        if (para.borderPadding !== undefined) style.borderPadding = para.borderPadding;
        if (para.borderRadius !== undefined) style.borderRadius = para.borderRadius;

        return style;
    }

    getPlainText(content, context) {
        if (!content) return "";

        let text = "";
        for (const item of content) {
            switch (item.type) {
                case "text": {
                    const textValue = item.text !== undefined ? item.text : (item.value !== undefined ? item.value : "");
                    text += normalizeWhitespace(replacePlaceholders(textValue, context));
                    break;
                }
                case "lineBreak":
                    text += "\n";
                    break;
                case "pageNumber":
                    text += String(context.pageNumber || 1);
                    break;
                case "pageCount":
                    text += String(context.pageCount || 1);
                    break;
                case "getName":
                    text += context.aliases?.[item.id] || "";
                    break;
                case "seq":
                    const seqId = item.id || "default";
                    const current = (context.sequences?.get(seqId) || 0) + 1;
                    context.sequences?.set(seqId, current);
                    text += item.template?.replace("%(seq)s", current) || String(current);
                    break;
                default:
                    if (item.content) {
                        text += this.getPlainText(item.content, context);
                    }
            }
        }
        return text;
    }

    hasRichFormatting(content) {
        if (!content) return false;

        for (const item of content) {
            if (item.type !== "text" && item.type !== "lineBreak") {
                if (
                    item.type === "bold" ||
                    item.type === "italic" ||
                    item.type === "underline" ||
                    item.type === "strike" ||
                    item.type === "font" ||
                    item.type === "link" ||
                    item.type === "superscript" ||
                    item.type === "subscript" ||
                    item.type === "pageNumber" ||
                    item.type === "pageCount" ||
                    item.type === "setName" ||
                    item.type === "getName" ||
                    item.type === "seq" ||
                    item.type === "seqReset"
                ) {
                    return true;
                }
                if (item.content && this.hasRichFormatting(item.content)) {
                    return true;
                }
            }
        }
        return false;
    }

    drawBackground(x, y, width, height, style, context) {
        const color = parseColor(style.backColor, context.colors);

        this.doc.save();
        this.applyFillColor(color);

        if (style.borderRadius) {
            this.doc
                .roundedRect(
                    x,
                    y,
                    width,
                    height,
                    style.borderRadius
                )
                .fill();
        } else {
            this.doc
                .rect(x, y, width, height)
                .fill();
        }

        this.doc.restore();
    }

    drawBorder(x, y, width, height, style, context) {
        const color = parseColor(style.borderColor || "black", context.colors);
        const borderWidth = style.borderWidth || 0;
        const left = style.borderLeftWidth !== undefined ? style.borderLeftWidth : borderWidth;
        const right = style.borderRightWidth !== undefined ? style.borderRightWidth : borderWidth;
        const top = style.borderTopWidth !== undefined ? style.borderTopWidth : borderWidth;
        const bottom = style.borderBottomWidth !== undefined ? style.borderBottomWidth : borderWidth;

        this.doc.save();
        this.applyStrokeColor(color);

        if (style.borderRadius && (left === right && left === top && left === bottom && left > 0)) {
            this.doc.lineWidth(left);
            this.doc
                .roundedRect(
                    x,
                    y,
                    width,
                    height,
                    style.borderRadius
                )
                .stroke();
        } else {
            // Draw individual sides
            if (top > 0) {
                this.doc.lineWidth(top).moveTo(x, y).lineTo(x + width, y).stroke();
            }
            if (bottom > 0) {
                this.doc.lineWidth(bottom).moveTo(x, y + height).lineTo(x + width, y + height).stroke();
            }
            if (left > 0) {
                this.doc.lineWidth(left).moveTo(x, y).lineTo(x, y + height).stroke();
            }
            if (right > 0) {
                this.doc.lineWidth(right).moveTo(x + width, y).lineTo(x + width, y + height).stroke();
            }
        }

        this.doc.restore();
    }

    drawBullet(para, x, y, style, context) {
        const bulletFont = style.bulletFontName || style.fontName;
        const bulletSize = style.bulletFontSize || style.fontSize;
        const bulletColor = parseColor(
            para.bulletColor || style.bulletColor || style.textColor,
            context.colors
        );
        const bulletIndent = style.bulletIndent || 0;

        this.doc.save();
        this.doc.font(fontManager.resolveFont(bulletFont)).fontSize(bulletSize);
        this.doc.fillColor(bulletColor);
        this.doc.text(para.bulletText, x + bulletIndent, y, {
            lineBreak: false,
        });
        this.doc.restore();
    }

    drawSimpleText(text, x, y, options, style, context) {
        const color = parseColor(style.textColor || "black", context.colors);

        this.doc.save();
        this.doc.font(fontManager.resolveFont(style.fontName)).fontSize(style.fontSize);
        this.applyFillColor(color);
        const processedText = normalizeWhitespace(replacePlaceholders(text, context));
        this.doc.text(processedText, x, y, options);
        this.doc.restore();
    }

    drawRichText(content, x, y, options, baseStyle, context) {
        const lines = this._layoutLines(content, options.width, baseStyle, context, options.indent);
        this._drawLines(lines, x, y, options, baseStyle, context);
    }

    /**
     * Layout rich text into lines (shared between render and calculateHeight)
     * @private
     */
    _layoutLines(content, maxWidth, baseStyle, context, firstLineIndent = 0) {
        const segments = this.flattenContent(
            content,
            {
                fontName: baseStyle.fontName,
                fontSize: baseStyle.fontSize,
                color: baseStyle.textColor || "black",
                bold: false,
                italic: false,
                underline: false,
                strike: false,
                link: null,
                rise: 0,
            },
            context
        );

        const lines = [];
        let currentLine = {
            width: 0,
            maxAscent: 0,
            segments: [],
            isFirstLine: true,
        };

        for (const segment of segments) {
            if (segment.type === "lineBreak") {
                this._finalizeLine(currentLine);
                lines.push(currentLine);
                currentLine = {
                    width: 0,
                    maxAscent: 0,
                    segments: [],
                    isFirstLine: false,
                };
                continue;
            }

            if (!segment.text) continue;

            const fontName = fontManager.resolveFont(
                segment.fontName,
                segment.bold,
                segment.italic
            );
            this.doc.font(fontName).fontSize(segment.fontSize);
            const font = this.doc._font;
            const ascent = font
                ? ((font.ascender || font.ascent || 800) / 1000) * segment.fontSize
                : segment.fontSize * 0.8;

            const words = segment.text.split(/(\s+)/);

            for (const word of words) {
                if (!word) continue;

                const wordWidth = this.doc.widthOfString(word);
                const lineIndent = currentLine.isFirstLine ? firstLineIndent : 0;
                const effectiveMaxWidth = maxWidth - lineIndent;

                // Skip leading whitespace on new lines
                if (currentLine.width === 0 && /^\s+$/.test(word)) {
                    continue;
                }

                // Check for line wrap
                if (currentLine.width + wordWidth > effectiveMaxWidth && currentLine.width > 0) {
                    this._finalizeLine(currentLine);
                    lines.push(currentLine);
                    currentLine = {
                        width: 0,
                        maxAscent: 0,
                        segments: [],
                        isFirstLine: false,
                    };
                }

                currentLine.maxAscent = Math.max(currentLine.maxAscent, ascent);

                // Add word to current line
                let lastSegment = currentLine.segments[currentLine.segments.length - 1];
                if (lastSegment && this._isSameStyle(lastSegment, segment)) {
                    lastSegment.text += word;
                    lastSegment.width += wordWidth;
                } else {
                    currentLine.segments.push({
                        ...segment,
                        text: word,
                        width: wordWidth,
                        ascent: ascent,
                    });
                }
                currentLine.width += wordWidth;
            }
        }

        this._finalizeLine(currentLine);
        lines.push(currentLine);

        return lines;
    }

    _finalizeLine(line) {
        const lastSeg = line.segments[line.segments.length - 1];
        if (lastSeg && /^\s+$/.test(lastSeg.text)) {
            line.width -= lastSeg.width;
            line.segments.pop();
        }
    }

    _isSameStyle(s1, s2) {
        return (
            s1.fontName === s2.fontName &&
            s1.fontSize === s2.fontSize &&
            s1.color === s2.color &&
            s1.bold === s2.bold &&
            s1.italic === s2.italic &&
            s1.underline === s2.underline &&
            s1.strike === s2.strike &&
            s1.link === s2.link &&
            s1.rise === s2.rise
        );
    }

    /**
     * Draw pre-laid out lines
     * @private
     */
    _drawLines(lines, x, y, options, baseStyle, context) {
        const lineHeight = baseStyle.leading || baseStyle.fontSize * 1.2;
        const maxWidth = options.width;
        const alignment = (options.align || "left").toLowerCase();

        this.doc.save();
        let currentY = y;

        for (const line of lines) {
            const lineIndent = line.isFirstLine ? options.indent || 0 : 0;
            let lineX = x + lineIndent;

            if (alignment === "center") {
                lineX += (maxWidth - lineIndent - line.width) / 2;
            } else if (alignment === "right") {
                lineX += maxWidth - lineIndent - line.width;
            }

            let segX = lineX;
            for (const segment of line.segments) {
                const fontName = fontManager.resolveFont(
                    segment.fontName,
                    segment.bold,
                    segment.italic
                );
                this.doc.font(fontName).fontSize(segment.fontSize);
                const color = parseColor(segment.color, context.colors);
                this.applyFillColor(color);

                const baselineY = currentY + line.maxAscent;
                const textY = baselineY - segment.ascent + (segment.rise || 0);
                this.doc.text(segment.text, segX, textY, { lineBreak: false });

                if (segment.underline) {
                    const underlineY = baselineY + 2;
                    this.doc.save();
                    this.applyStrokeColor(color);
                    this.doc.lineWidth(0.5);
                    this.doc.moveTo(segX, underlineY).lineTo(segX + segment.width, underlineY).stroke();
                    this.doc.restore();
                }

                if (segment.strike) {
                    const strikeY = baselineY - segment.fontSize * 0.3;
                    this.doc.save();
                    this.applyStrokeColor(color);
                    this.doc.lineWidth(0.5);
                    this.doc.moveTo(segX, strikeY).lineTo(segX + segment.width, strikeY).stroke();
                    this.doc.restore();
                }

                if (segment.link) {
                    this.doc.link(segX, textY, segment.width, segment.fontSize, segment.link);
                }

                segX += segment.width;
            }
            currentY += lineHeight;
        }

        this.doc.restore();
    }

    flattenContent(content, inheritedStyle, context) {
        if (!content) return [];
        const segments = [];

        for (const item of content) {
            switch (item.type) {
                case "text": {
                    const textValue = item.text !== undefined ? item.text : (item.value !== undefined ? item.value : "");
                    segments.push({
                        type: "text",
                        text: normalizeWhitespace(replacePlaceholders(textValue, context)),
                        ...inheritedStyle,
                    });
                    break;
                }

                case "bold":
                    segments.push(
                        ...this.flattenContent(item.content || [], { ...inheritedStyle, bold: true }, context)
                    );
                    break;

                case "italic":
                    segments.push(
                        ...this.flattenContent(item.content || [], { ...inheritedStyle, italic: true }, context)
                    );
                    break;

                case "underline":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            { ...inheritedStyle, underline: true },
                            context
                        )
                    );
                    break;

                case "strike":
                    segments.push(
                        ...this.flattenContent(item.content || [], { ...inheritedStyle, strike: true }, context)
                    );
                    break;

                case "font":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                fontName: item.fontName || item.face || item.name || inheritedStyle.fontName,
                                fontSize: item.fontSize || item.size || inheritedStyle.fontSize,
                                color: item.color || inheritedStyle.color,
                            },
                            context
                        )
                    );
                    break;

                case "span":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                fontName: item.fontName || item.face || inheritedStyle.fontName,
                                fontSize: item.fontSize || item.size || inheritedStyle.fontSize,
                                color: item.color || inheritedStyle.color,
                                backColor: item.backColor || inheritedStyle.background || inheritedStyle.backColor,
                            },
                            context
                        )
                    );
                    break;

                case "superscript":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                fontSize: inheritedStyle.fontSize * 0.7,
                                rise: -inheritedStyle.fontSize * 0.3,
                            },
                            context
                        )
                    );
                    break;

                case "subscript":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                fontSize: inheritedStyle.fontSize * 0.7,
                                rise: inheritedStyle.fontSize * 0.2,
                            },
                            context
                        )
                    );
                    break;

                case "link":
                    segments.push(
                        ...this.flattenContent(
                            item.content || [],
                            {
                                ...inheritedStyle,
                                color: item.color || "blue",
                                underline: true,
                                link: item.url,
                            },
                            context
                        )
                    );
                    break;

                case "lineBreak":
                    segments.push({ type: "lineBreak" });
                    break;

                case "pageNumber":
                    segments.push({
                        type: "text",
                        text: String(context.pageNumber || 1),
                        ...inheritedStyle,
                    });
                    break;

                case "pageCount":
                    segments.push({
                        type: "text",
                        text: String(context.pageCount || 1),
                        ...inheritedStyle,
                    });
                    break;

                case "getName":
                    segments.push({
                        type: "text",
                        text: context.aliases?.[item.id] || "",
                        ...inheritedStyle,
                    });
                    break;

                case "seq": {
                    const seqId = item.id || "default";
                    const current = (context.sequences?.get(seqId) || 0) + 1;
                    context.sequences?.set(seqId, current);
                    segments.push({
                        type: "text",
                        text: item.template?.replace("%(seq)s", current) || String(current),
                        ...inheritedStyle,
                    });
                    break;
                }

                case "seqReset":
                    context.sequences?.set(item.id || "default", 0);
                    break;

                case "setName":
                    if (context.aliases) {
                        context.aliases[item.id] = item.value;
                    }
                    break;

                default:
                    if (item.content) {
                        segments.push(...this.flattenContent(item.content, inheritedStyle, context));
                    }
            }
        }

        // Trim leading and trailing whitespace from segments
        if (segments.length > 0) {
            // Trim start of first text segment
            for (let i = 0; i < segments.length; i++) {
                if (segments[i].type === "text") {
                    segments[i].text = segments[i].text.trimStart();
                    if (segments[i].text) break;
                } else if (segments[i].type !== "lineBreak") {
                    break;
                }
            }
            // Trim end of last text segment
            for (let i = segments.length - 1; i >= 0; i--) {
                if (segments[i].type === "text") {
                    segments[i].text = segments[i].text.trimEnd();
                    if (segments[i].text) break;
                } else if (segments[i].type !== "lineBreak") {
                    break;
                }
            }
        }

        return segments.filter((s) => s.type !== "text" || s.text.length > 0);
    }
}
