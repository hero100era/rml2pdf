import { ensureArray, parseBool, getTextContent } from "../utils/helpers.js";
import { toPoints, parsePageSize } from "../utils/units.js";
import { StoryParser } from "./StoryParser.js";

/**
 * Parse template section (page templates, frames, page graphics)
 */
export class TemplateParser {
  constructor(options = {}) {
    this.options = options;
    this.storyParser = null; // Lazy loaded to avoid circular dependency
  }

  getStoryParser() {
    if (!this.storyParser) {
      this.storyParser = new StoryParser(this.options);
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
        x: 72,
        y: 72,
        width: pageSize[0] - 144,
        height: pageSize[1] - 144,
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
      template.pageGraphicsBackground = this.parsePageGraphics(pageGraphicsElements[0]);
    }
    if (pageGraphicsElements.length > 1) {
      template.pageGraphicsForeground = this.parsePageGraphics(pageGraphicsElements[1]);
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
      width = pageSize[0] - x1 - 72;
    }

    if (attrs.height) {
      height = toPoints(attrs.height);
    } else if (attrs.y2) {
      height = toPoints(attrs.y2) - y1;
    } else {
      height = pageSize[1] - y1 - 72;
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
    const graphics = [];

    // Use ordered children if available
    if (pg.$$) {
      for (const child of pg.$$) {
        const tagName = child["#name"];
        if (tagName && tagName !== "__text__") {
          const g = this.parseGraphicElement(tagName, child);
          if (g) graphics.push(g);
        }
      }
    } else {
      // Fallback: parse known elements
      const elementTypes = [
        "fill",
        "stroke",
        "setFont",
        "drawString",
        "drawCenteredString",
        "drawCentredString",
        "drawRightString",
        "drawAlignedString",
        "rect",
        "circle",
        "ellipse",
        "line",
        "lines",
        "curves",
        "lineMode",
        "image",
        "path",
        "grid",
        "translate",
        "rotate",
        "scale",
        "saveState",
        "restoreState",
        "setStrokeColor",
        "setFillColor",
        "place",
      ];

      for (const type of elementTypes) {
        if (pg[type]) {
          for (const item of ensureArray(pg[type])) {
            const g = this.parseGraphicElement(type, item);
            if (g) graphics.push(g);
          }
        }
      }
    }

    return graphics;
  }

  parseGraphicElement(type, item) {
    const attrs = item.$ || {};
    const text = getTextContent(item);

    switch (type) {
      case "fill":
      case "setFillColor":
        return { type: "fill", color: attrs.color || text || "black" };

      case "stroke":
      case "setStrokeColor":
        return { type: "stroke", color: attrs.color || text || "black" };

      case "setFont":
        return {
          type: "setFont",
          name: attrs.name || "Helvetica",
          size: toPoints(attrs.size || 12),
        };

      case "drawString":
        return {
          type: "drawString",
          x: toPoints(attrs.x || 0),
          y: toPoints(attrs.y || 0),
          text: text,
        };

      case "drawCenteredString":
      case "drawCentredString":
        return {
          type: "drawCenteredString",
          x: toPoints(attrs.x || 0),
          y: toPoints(attrs.y || 0),
          text: text,
        };

      case "drawRightString":
        return {
          type: "drawRightString",
          x: toPoints(attrs.x || 0),
          y: toPoints(attrs.y || 0),
          text: text,
        };

      case "rect":
        return {
          type: "rect",
          x: toPoints(attrs.x || 0),
          y: toPoints(attrs.y || 0),
          width: toPoints(attrs.width || 0),
          height: toPoints(attrs.height || 0),
          fill: parseBool(attrs.fill),
          stroke: parseBool(attrs.stroke, true),
          round: toPoints(attrs.round || attrs.radius || 0),
        };

      case "circle":
        return {
          type: "circle",
          x: toPoints(attrs.x || attrs.cx || 0),
          y: toPoints(attrs.y || attrs.cy || 0),
          radius: toPoints(attrs.radius || attrs.r || 0),
          fill: parseBool(attrs.fill),
          stroke: parseBool(attrs.stroke, true),
        };

      case "ellipse":
        return {
          type: "ellipse",
          x: toPoints(attrs.x || 0),
          y: toPoints(attrs.y || 0),
          width: toPoints(attrs.width || 0),
          height: toPoints(attrs.height || 0),
          fill: parseBool(attrs.fill),
          stroke: parseBool(attrs.stroke, true),
        };

      case "line":
        return {
          type: "line",
          x1: toPoints(attrs.x1 || 0),
          y1: toPoints(attrs.y1 || 0),
          x2: toPoints(attrs.x2 || 0),
          y2: toPoints(attrs.y2 || 0),
        };

      case "lines":
        // Parse "x1 y1 x2 y2 x1 y1 x2 y2 ..." format - multiple line segments
        const coords = (text || "")
          .trim()
          .split(/\s+/)
          .map(parseFloat)
          .filter((n) => !isNaN(n));
        if (coords.length >= 4) {
          // Return array of lines (for multiple segments)
          const lineSegments = [];
          for (let i = 0; i + 3 < coords.length; i += 4) {
            lineSegments.push({
              type: "line",
              x1: coords[i],
              y1: coords[i + 1],
              x2: coords[i + 2],
              y2: coords[i + 3],
            });
          }
          // Return single line if only one segment, otherwise return lines array
          return lineSegments.length === 1
            ? lineSegments[0]
            : { type: "lines", segments: lineSegments };
        }
        return null;

      case "curves":
        // Parse bezier curves "x1 y1 x2 y2 x3 y3 x4 y4 ..." format
        const curveCoords = (text || "")
          .trim()
          .split(/\s+/)
          .map(parseFloat)
          .filter((n) => !isNaN(n));
        if (curveCoords.length >= 8) {
          const curves = [];
          for (let i = 0; i + 7 < curveCoords.length; i += 8) {
            curves.push({
              x1: curveCoords[i],
              y1: curveCoords[i + 1],
              x2: curveCoords[i + 2],
              y2: curveCoords[i + 3],
              x3: curveCoords[i + 4],
              y3: curveCoords[i + 5],
              x4: curveCoords[i + 6],
              y4: curveCoords[i + 7],
            });
          }
          return { type: "curves", curves };
        }
        return null;

      case "grid":
        // Parse grid with xs and ys coordinate arrays
        const parseCoordList = (str) =>
          (str || "")
            .split(/[,\s]+/)
            .map((v) => toPoints(v.trim()))
            .filter((n) => !isNaN(n));
        return {
          type: "grid",
          xs: parseCoordList(attrs.xs),
          ys: parseCoordList(attrs.ys),
        };

      case "lineMode":
        return {
          type: "lineMode",
          width: attrs.width ? toPoints(attrs.width) : null,
          cap: attrs.cap,
          join: attrs.join,
          dash: attrs.dash,
          miterLimit: attrs.miterLimit ? parseFloat(attrs.miterLimit) : null,
        };

      case "image":
        return {
          type: "image",
          file: attrs.file || attrs.src || "",
          x: toPoints(attrs.x || 0),
          y: toPoints(attrs.y || 0),
          width: attrs.width ? toPoints(attrs.width) : null,
          height: attrs.height ? toPoints(attrs.height) : null,
        };

      case "path":
        return {
          type: "path",
          d: text || attrs.d || "",
          fill: parseBool(attrs.fill),
          stroke: parseBool(attrs.stroke, true),
        };

      case "translate":
        return {
          type: "translate",
          dx: toPoints(attrs.dx || 0),
          dy: toPoints(attrs.dy || 0),
        };

      case "rotate":
        return {
          type: "rotate",
          degrees: parseFloat(attrs.degrees || 0),
          x: attrs.x ? toPoints(attrs.x) : null,
          y: attrs.y ? toPoints(attrs.y) : null,
        };

      case "scale":
        return {
          type: "scale",
          sx: parseFloat(attrs.sx || attrs.x || 1),
          sy: parseFloat(attrs.sy || attrs.y || attrs.sx || attrs.x || 1),
        };

      case "saveState":
        return { type: "saveState" };

      case "restoreState":
        return { type: "restoreState" };

      case "drawAlignedString":
        return {
          type: "drawAlignedString",
          x: toPoints(attrs.x || 0),
          y: toPoints(attrs.y || 0),
          text: text,
          align: attrs.align || attrs.alignment || "left",
          pivotChar: attrs.pivotChar,
        };

      case "place":
        // Place tag allows flowables in pageGraphics
        return {
          type: "place",
          x: toPoints(attrs.x || 0),
          y: toPoints(attrs.y || 0),
          width: attrs.width ? toPoints(attrs.width) : null,
          height: attrs.height ? toPoints(attrs.height) : null,
          flowables: this.getStoryParser().parseFlowablesFromElement(item),
        };

      default:
        return null;
    }
  }
}
