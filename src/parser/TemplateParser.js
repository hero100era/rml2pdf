import { ensureArray, parseBool } from "../utils/helpers.js";
import { toPoints, parsePageSize } from "../utils/units.js";
import { StoryParser } from "./StoryParser.js";
import { GraphicsParser } from "./GraphicsParser.js";
import { DEFAULT_MARGIN } from "../utils/constants.js";

/**
 * Parse template section (page templates, frames, page graphics)
 */
export class TemplateParser {
    constructor(options = {}) {
        this.options = options;
        this.storyParser = null; // Lazy loaded to avoid circular dependency
        this.graphicsParser = new GraphicsParser(options);
    }

    getStoryParser() {
        if (!this.storyParser) {
            this.storyParser = new StoryParser(this.options);
            this.graphicsParser.setStoryParser(this.storyParser);
        }
        return this.storyParser;
    }

    parse(templateElement, defaultPageSize) {
        const result = {
            templates: {},
            defaultTemplate: null,
        };

        // Get template-level showBoundary setting
        const templateAttrs = templateElement.$ || {};
        const globalShowBoundary = parseBool(templateAttrs.showBoundary, false);

        const pageTemplates = ensureArray(templateElement.pageTemplate);

        for (const pt of pageTemplates) {
            const template = this.parsePageTemplate(
                pt,
                defaultPageSize,
                globalShowBoundary,
            );
            result.templates[template.id] = template;

            if (!result.defaultTemplate) {
                result.defaultTemplate = template.id;
            }
        }

        // Check for firstPageTemplate attribute
        if (templateAttrs.firstPageTemplate) {
            result.defaultTemplate = templateAttrs.firstPageTemplate;
        }

        return result;
    }

    parsePageTemplate(pt, defaultPageSize, globalShowBoundary = false) {
        const attrs = pt.$ || {};

        const pageSize =
            attrs.pageSize || attrs.pagesize
                ? parsePageSize(attrs.pageSize || attrs.pagesize)
                : defaultPageSize;

        const template = {
            id: attrs.id || "default",
            pageSize,
            rotation: parseInt(attrs.rotation || "0", 10),
            frames: [],
            pageGraphics: [],
        };

        // Template-level or page-template level showBoundary
        const templateShowBoundary =
            attrs.showBoundary !== undefined
                ? parseBool(attrs.showBoundary)
                : globalShowBoundary;

        // Parse frames
        const frames = ensureArray(pt.frame);
        for (const frame of frames) {
            template.frames.push(
                this.parseFrame(frame, pageSize, templateShowBoundary),
            );
        }

        // Default frame if none specified
        if (template.frames.length === 0) {
            template.frames.push({
                id: "default",
                x: DEFAULT_MARGIN,
                y: DEFAULT_MARGIN,
                width: pageSize[0] - DEFAULT_MARGIN * 2,
                height: pageSize[1] - DEFAULT_MARGIN * 2,
                leftPadding: 0,
                rightPadding: 0,
                topPadding: 0,
                bottomPadding: 0,
                showBoundary: templateShowBoundary,
            });
        }

        // Parse page graphics (0-2 allowed per RML spec)
        // First pageGraphics = background (rendered before flowables)
        // Second pageGraphics = foreground (rendered after flowables)
        const pageGraphicsElements = ensureArray(pt.pageGraphics || []);
        if (pageGraphicsElements.length > 0) {
            template.pageGraphicsBackground = this.parsePageGraphics(
                pageGraphicsElements[0],
            );
        }
        if (pageGraphicsElements.length > 1) {
            template.pageGraphicsForeground = this.parsePageGraphics(
                pageGraphicsElements[1],
            );
        }

        return template;
    }

    parseFrame(frame, pageSize, inheritShowBoundary = false) {
        const attrs = frame.$ || frame;

        const x1 = toPoints(attrs.x1 || 0);
        const y1 = toPoints(attrs.y1 || 0);

        let width, height;

        if (attrs.width) {
            width = toPoints(attrs.width);
        } else if (attrs.x2) {
            width = toPoints(attrs.x2) - x1;
        } else {
            width = pageSize[0] - x1 - DEFAULT_MARGIN;
        }

        if (attrs.height) {
            height = toPoints(attrs.height);
        } else if (attrs.y2) {
            height = toPoints(attrs.y2) - y1;
        } else {
            height = pageSize[1] - y1 - DEFAULT_MARGIN;
        }

        // Frame-level showBoundary inherits from template if not specified
        const showBoundary =
            attrs.showBoundary !== undefined
                ? parseBool(attrs.showBoundary)
                : inheritShowBoundary;

        return {
            id: attrs.id || "frame",
            x: x1,
            y: y1,
            width,
            height,
            leftPadding: toPoints(attrs.leftPadding || 0),
            rightPadding: toPoints(attrs.rightPadding || 0),
            topPadding: toPoints(attrs.topPadding || 0),
            bottomPadding: toPoints(attrs.bottomPadding || 0),
            showBoundary,
        };
    }

    parsePageGraphics(pg) {
        // Ensure page-graphics <place> elements can parse nested story flowables.
        this.getStoryParser();
        return this.graphicsParser.parse(pg);
    }
}
