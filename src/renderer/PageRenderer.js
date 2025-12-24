import { GraphicsRenderer } from "./GraphicsRenderer.js";
import {
  ParagraphRenderer,
  TableRenderer,
  ImageRenderer,
  ListRenderer,
  MiscRenderer,
} from "./flowables/index.js";
import bwipjs from "bwip-js";

/**
 * Manages page layout and rendering
 */
export class PageRenderer {
  constructor(pdfDoc, parsedDoc, options = {}) {
    this.doc = pdfDoc;
    this.parsedDoc = parsedDoc;
    this.options = options;

    // Initialize renderers
    this.graphicsRenderer = new GraphicsRenderer(pdfDoc, options);
    this.paragraphRenderer = new ParagraphRenderer(pdfDoc, options);
    this.tableRenderer = new TableRenderer(pdfDoc, options);
    this.imageRenderer = new ImageRenderer(pdfDoc, options);
    this.listRenderer = new ListRenderer(pdfDoc, options);
    this.miscRenderer = new MiscRenderer(pdfDoc, options);

    // State
    this.currentTemplate = null;
    this.currentFrame = null;
    this.currentFrameIndex = 0;
    this.pageNumber = 0;
    this.nextTemplateName = null;
    this.isPageEmpty = true;
    this.pendingPage = false;
    // Track whether a frame change/new page was requested during a render invocation,
    // so we can ensure the page is created exactly once later in renderWithOverflow.
    this._frameChanged = false;

    // Position tracking
    this.currentY = 0;
    this.frameTop = 0;
    this.frameBottom = 0;
    this.frameLeft = 0;
    this.frameWidth = 0;

    // Context for rendering (defensive defaults for missing parsedDoc properties)
    this.context = {
      styles: parsedDoc?.styles || {},
      tableStyles: parsedDoc?.tableStyles || {},
      colors: parsedDoc?.colors || {},
      aliases: { ...(parsedDoc?.aliases || {}) },
      sequences: new Map(),
      basePath: options.basePath || process.cwd(),
      pageNumber: 0,
      pageCount: 1,
    };

    // Bookmark stack
    this.outlineStack = [this.doc.outline];
  }

  /**
   * Start a new page
   */
  async startNewPage() {
    // Draw foreground graphics on the previous page before starting new one
    if (this.pageNumber > 0 && !this.pendingPage) {
      await this._drawForegroundGraphics();
    }

    // If we already have a pending page that is empty, don't add another one
    // and don't increment page count, JUST apply the template change if any.
    if (this.pendingPage && this.isPageEmpty && this.pageNumber > 0) {
      if (this.nextTemplateName) {
        const template = this.parsedDoc.templates[this.nextTemplateName];
        if (template) {
          this.currentTemplate = template;
        }
        this.nextTemplateName = null;
        this.setCurrentFrame(0);
      }
      return;
    }

    // Apply next template if set
    if (this.nextTemplateName) {
      const template = this.parsedDoc.templates[this.nextTemplateName];
      if (template) {
        this.currentTemplate = template;
      }
      this.nextTemplateName = null;
    }

    // Use default template if not set
    if (!this.currentTemplate) {
      this.currentTemplate =
        this.parsedDoc.templates[this.parsedDoc.defaultTemplate];
    }

    this.pageNumber++;
    this.context.pageNumber = this.pageNumber;
    this.currentFrameIndex = 0;
    this.isPageEmpty = true;
    this.pendingPage = true;

    // Set up frame state (needed for layout calcs)
    this.setCurrentFrame(0);
  }

  /**
   * Ensure the current pending page is actually added to the PDF
   */
  async _ensurePage() {
    if (!this.pendingPage) return;

    // Add page if PDFDocument supports it
    if (typeof this.doc.addPage === "function") {
      this.doc.addPage({
        size: this.currentTemplate.pageSize,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });
      // Ensure common test helpers that inspect `doc._pages` can find the internal buffer.
      // PDFKit internally stores pages in `_pageBuffer`; make a shallow alias so tests
      // referencing `doc._pages` behave consistently.
      if (this.doc._pageBuffer) {
        this.doc._pages = this.doc._pageBuffer;
      }
    }

    this.pendingPage = false;

    // Only attempt to draw page graphics and frame boundary if a real page exists.
    // Some test harnesses create PDFDocument with autoFirstPage:false and expect
    // draw calls to be guarded against missing `this.doc.page`.
    if (this.doc.page) {
      // Draw background page graphics (first pageGraphics)
      await this._drawBackgroundGraphics();

      // Draw current frame boundary if needed
      if (this.currentFrame) {
        this._drawFrameBoundary(this.currentFrame);
      }
    }
  }

  _drawFrameBoundary(frame) {
    if (!frame.showBoundary) return;

    const [pageWidth, pageHeight] = this.currentTemplate.pageSize;

    this.doc.save();
    this.doc.strokeColor("red").lineWidth(0.5);
    this.doc
      .rect(
        frame.x,
        pageHeight - frame.y - frame.height,
        frame.width,
        frame.height,
      )
      .stroke();
    this.doc.restore();
  }

  /**
   * Set current frame by index or name
   */
  setCurrentFrame(indexOrName) {
    const frames = this.currentTemplate.frames;

    let index = indexOrName;

    // If string, find frame by name
    if (typeof indexOrName === "string") {
      const namedIndex = frames.findIndex((f) => f.id === indexOrName);
      index = namedIndex >= 0 ? namedIndex : 0;
    }

    if (index >= frames.length) {
      // No more frames, start new page
      this.startNewPage();
      return;
    }

    this.currentFrame = frames[index];
    this.currentFrameIndex = index;

    const [pageWidth, pageHeight] = this.currentTemplate.pageSize;
    const frame = this.currentFrame;

    // Ensure numeric padding and frame properties with sensible defaults to avoid NaN
    const leftPadding = Number(frame.leftPadding ?? 0);
    const rightPadding = Number(frame.rightPadding ?? 0);
    const topPadding = Number(frame.topPadding ?? 0);
    const bottomPadding = Number(frame.bottomPadding ?? 0);

    const frameX = Number(frame.x ?? 0);
    const frameY = Number(frame.y ?? 0);
    const frameWidthVal = Number(frame.width ?? 0);
    const frameHeightVal = Number(frame.height ?? 0);

    // Calculate frame bounds in PDF coordinates (top-left origin)
    this.frameLeft = frameX + leftPadding;
    // Ensure frameWidth is non-negative
    this.frameWidth = Math.max(0, frameWidthVal - leftPadding - rightPadding);

    // RML y is from bottom, PDF y is from top
    this.frameTop = pageHeight - frameY - frameHeightVal + topPadding;
    this.frameBottom = pageHeight - frameY - bottomPadding;

    this.currentY = this.frameTop;

    // Draw frame boundary if requested
    if (frame.showBoundary && !this.pendingPage) {
      this._drawFrameBoundary(frame);
    }
  }

  /**
   * Move to next frame
   */
  nextFrame() {
    // Mark that a frame transition was requested during rendering.
    // This flag is used to avoid materializing the same pending page twice.
    this._frameChanged = true;
    this.setCurrentFrame(this.currentFrameIndex + 1);
  }

  /**
   * Get available height in current frame
   */
  getAvailableHeight() {
    return this.frameBottom - this.currentY;
  }

  /**
   * Draw page graphics (headers/footers)
   * @deprecated Use _drawBackgroundGraphics and _drawForegroundGraphics instead
   */
  drawPageGraphics() {
    this._ensurePage();
  }

  /**
   * Draw background page graphics (first pageGraphics element)
   */
  async _drawBackgroundGraphics() {
    if (!this.currentTemplate.pageGraphicsBackground) return;

    const pageHeight = this.currentTemplate.pageSize[1];
    await this.graphicsRenderer.render(
      this.currentTemplate.pageGraphicsBackground,
      pageHeight,
      this.context,
      this,
    );
  }

  /**
   * Draw foreground page graphics (second pageGraphics element)
   */
  async _drawForegroundGraphics() {
    if (!this.currentTemplate.pageGraphicsForeground) return;

    const pageHeight = this.currentTemplate.pageSize[1];
    await this.graphicsRenderer.render(
      this.currentTemplate.pageGraphicsForeground,
      pageHeight,
      this.context,
      this,
    );
  }

  /**
   * Render a flowable element
   * @returns {Promise<number>} Height consumed
   */
  async renderFlowable(element) {
    if (!element) return 0;

    switch (element.type) {
      case "para":
        return this._renderParagraph(element);

      case "spacer":
        return this._renderSpacer(element);

      case "table":
        return this._renderTable(element);

      case "image":
        return this._renderImage(element);

      case "hr":
        return this._renderHR(element);

      case "pre":
        return this._renderPre(element);

      case "list":
        return this._renderList(element);

      case "pageBreak":
        this.startNewPage();
        return 0;

      case "frameBreak":
        if (element.name) {
          this.setCurrentFrame(element.name);
        } else {
          this.nextFrame();
        }
        return 0;

      case "setNextFrame":
        if (element.name) {
          const frames = this.currentTemplate.frames;
          const idx = frames.findIndex((f) => f.id === element.name);
          if (idx >= 0) {
            this.currentFrameIndex = idx - 1;
          }
        }
        return 0;

      case "setNextTemplate":
        this.nextTemplateName = element.name;
        // If we are at the very start of a page and haven't rendered anything,
        // or if we have a pending page transition, apply the template now.
        if (this.isPageEmpty || this.pendingPage) {
          const template = this.parsedDoc.templates[this.nextTemplateName];
          if (template) {
            this.currentTemplate = template;
            this.setCurrentFrame(0);
            // Graphics will be drawn by _ensurePage or explicitly if not pending
            if (!this.pendingPage) {
              this.drawPageGraphics();
            }
          }
          this.nextTemplateName = null;
        }
        return 0;

      case "condPageBreak":
        if (this.getAvailableHeight() < element.height) {
          this.startNewPage();
        }
        return 0;

      case "keepTogether":
        return this.renderKeepTogether(element);

      case "keepInFrame":
        return this.renderKeepInFrame(element);

      case "indent":
        return this.renderIndent(element);

      case "namedString":
      case "alias":
        this.context.aliases[element.id] = element.value;
        return 0;

      case "bookmark":
      case "outlineAdd":
        return this._renderBookmark(element);

      case "barCode":
        return this._renderBarcode(element);

      case "illustration":
        return this._renderIllustration(element);

      case "bookmarkPage":
        if (element.name) {
          this._ensurePage();
          this.doc.addNamedDestination(element.name);
        }
        return 0;

      case "link":
        return this.renderLink(element);

      case "topPadder":
        for (const child of element.children) {
          await this.renderFlowable(child);
        }
        return 0;

      default:
        return 0;
    }
  }

  async _renderParagraph(element) {
    return this.renderWithOverflow(async () => {
      const requiredHeight = this.paragraphRenderer.calculateHeight(
        element,
        this.frameWidth,
        this.context,
      );

      // Move to next frame if it doesn't fit
      if (this.getAvailableHeight() < requiredHeight && !this.isPageEmpty) {
        await this.nextFrame();
        // If nextFrame triggered a new page, ensure it is created before rendering
        if (this.pendingPage) {
          await this._ensurePage();
        }
      }

      return this.paragraphRenderer.render(
        element,
        this.frameLeft,
        this.currentY,
        this.frameWidth,
        this.context,
      );
    });
  }

  async _renderSpacer(element) {
    return this.renderWithOverflow(() => {
      const requiredHeight = this.miscRenderer.renderSpacer(element);
      if (
        this.getAvailableHeight() < requiredHeight &&
        this.currentY > this.frameTop + 1
      ) {
        this.nextFrame();
        // Ensure any pending page/frame is actually added now
        if (this.pendingPage) {
          this._ensurePage();
        }
      }
      return requiredHeight;
    });
  }

  async _renderTable(element) {
    return this.renderWithOverflow(async () => {
      const requiredHeight = this.tableRenderer.calculateTableHeight(
        element,
        this.frameWidth,
        this.context,
      );
      if (
        this.getAvailableHeight() < requiredHeight &&
        this.currentY > this.frameTop + 1
      ) {
        await this.nextFrame();
        // Ensure any pending page/frame is actually added now
        if (this.pendingPage) {
          await this._ensurePage();
        }
      }
      return this.tableRenderer.render(
        element,
        this.frameLeft,
        this.currentY,
        this.frameWidth,
        this.context,
      );
    });
  }

  async _renderImage(element) {
    return this.renderWithOverflow(async () => {
      const requiredHeight = this.imageRenderer.calculateHeight(
        element,
        this.frameWidth,
        this.context,
      );
      if (
        this.getAvailableHeight() < requiredHeight &&
        this.currentY > this.frameTop + 1
      ) {
        await this.nextFrame();
        // Ensure any pending page/frame is actually added now
        if (this.pendingPage) {
          await this._ensurePage();
        }
      }
      return this.imageRenderer.render(
        element,
        this.frameLeft,
        this.currentY,
        this.frameWidth,
        this.context,
      );
    });
  }

  async _renderHR(element) {
    return this.renderWithOverflow(() => {
      const requiredHeight = this.miscRenderer.calculateHRHeight(element);
      if (
        this.getAvailableHeight() < requiredHeight &&
        this.currentY > this.frameTop + 1
      ) {
        this.nextFrame();
        // Ensure any pending page/frame is actually added now
        if (this.pendingPage) {
          this._ensurePage();
        }
      }
      return this.miscRenderer.renderHR(
        element,
        this.frameLeft,
        this.currentY,
        this.frameWidth,
        this.context,
      );
    });
  }

  async _renderPre(element) {
    return this.renderWithOverflow(async () => {
      const requiredHeight = this.miscRenderer.calculatePreHeight(
        element,
        this.frameWidth,
        this.context,
      );
      if (
        this.getAvailableHeight() < requiredHeight &&
        this.currentY > this.frameTop + 1
      ) {
        await this.nextFrame();
        // Ensure any pending page/frame is actually added now
        if (this.pendingPage) {
          await this._ensurePage();
        }
      }
      return this.miscRenderer.renderPre(
        element,
        this.frameLeft,
        this.currentY,
        this.frameWidth,
        this.context,
      );
    });
  }

  async _renderList(element) {
    return this.renderWithOverflow(() => {
      const requiredHeight = this.listRenderer.calculateListHeight(
        element,
        this.frameWidth,
        this.context,
      );
      if (
        this.getAvailableHeight() < requiredHeight &&
        this.currentY > this.frameTop + 1
      ) {
        this.nextFrame();
        // Ensure any pending page/frame is actually added now
        if (this.pendingPage) {
          this._ensurePage();
        }
      }
      return this.listRenderer.render(
        element,
        this.frameLeft,
        this.currentY,
        this.frameWidth,
        this.context,
      );
    });
  }

  async _renderBookmark(element) {
    const level = element.level || 0;
    while (this.outlineStack.length > level + 1) {
      this.outlineStack.pop();
    }
    const parent = this.outlineStack[this.outlineStack.length - 1];
    const newItem = parent.addItem(element.title, {
      expanded: !element.closed,
    });
    this.outlineStack.push(newItem);
    return 0;
  }

  async _renderBarcode(element) {
    return this.renderWithOverflow(async () => {
      const renderHeight = element.height || element.barHeight || 28;
      if (
        this.getAvailableHeight() < renderHeight &&
        this.currentY > this.frameTop + 1
      ) {
        this.nextFrame();
      }
      const heightInMm = (element.barHeight || 28) * 0.3528;
      let png = await bwipjs.toBuffer({
        bcid: element.symbol,
        text: element.code,
        scale: element.scale || 1,
        height: heightInMm,
        includetext: element.text,
        textxalign: element.align,
        rotate: element.rotate ? "R" + element.rotate : "N",
      });
      // Normalize to a Buffer if bwip-js returns a Uint8Array in this environment.
      if (typeof Buffer !== "undefined" && !Buffer.isBuffer(png)) {
        try {
          png = Buffer.from(png);
        } catch (e) {
          // If conversion fails, let pdfkit produce its own error — we attempted best-effort normalization.
        }
      }
      this.doc.image(
        png,
        this.frameLeft + (element.x || 0),
        this.currentY + (element.y || 0),
        {
          width: element.width,
          height: renderHeight,
          align: element.align,
        },
      );
      return renderHeight;
    });
  }

  async _renderIllustration(element) {
    return this.renderWithOverflow(async () => {
      const requiredHeight =
        this.miscRenderer.calculateIllustrationHeight(element);
      if (
        this.getAvailableHeight() < requiredHeight &&
        this.currentY > this.frameTop + 1
      ) {
        await this.nextFrame();
        // Ensure any pending page/frame is actually added now
        await this._ensurePage();
      }
      return await this.miscRenderer.renderIllustration(
        element,
        this.frameLeft,
        this.currentY,
        this.frameWidth,
        this.context,
        this,
      );
    });
  }

  /**
   * Render with overflow handling
   */
  async renderWithOverflow(renderFn) {
    await this._ensurePage();
    const height = await renderFn();
    this.currentY += height;
    if (height > 0) {
      this.isPageEmpty = false;
    }

    // Check if we've exceeded frame
    if (this.currentY >= this.frameBottom) {
      // Only trigger a frame change if one wasn't already triggered inside renderFn
      if (!this._frameChanged) {
        await this.nextFrame();
        if (this.pendingPage) await this._ensurePage();
      }
    }

    return height;
  }

  /**
   * Render keep together block
   */
  async renderKeepTogether(element) {
    // Estimate total height
    let totalHeight = 0;
    for (const child of element.children) {
      if (child.type === "para") {
        const style = this.paragraphRenderer.resolveStyle(child, this.context);
        totalHeight +=
          style.leading + (style.spaceBefore || 0) + (style.spaceAfter || 0);
      } else if (child.type === "spacer") {
        totalHeight += child.length || 12;
      } else {
        totalHeight += 20;
      }
    }

    // Check if we need new page/frame
    if (
      this.getAvailableHeight() < totalHeight &&
      this.currentY > this.frameTop + 20
    ) {
      this.nextFrame();
    }

    // Render children
    for (const child of element.children) {
      await this.renderFlowable(child);
    }

    return 0; // Height already tracked by children
  }

  /**
   * Render keep in frame block
   */
  async renderKeepInFrame(element) {
    const savedFrameWidth = this.frameWidth;
    const savedFrameBottom = this.frameBottom;

    if (element.maxWidth) {
      this.frameWidth = Math.min(this.frameWidth, element.maxWidth);
    }
    if (element.maxHeight) {
      this.frameBottom = Math.min(
        this.frameBottom,
        this.currentY + element.maxHeight,
      );
    }

    for (const child of element.children) {
      await this.renderFlowable(child);
    }

    this.frameWidth = savedFrameWidth;
    this.frameBottom = savedFrameBottom;

    return 0;
  }

  /**
   * Render indented content
   */
  async renderIndent(element) {
    const savedFrameLeft = this.frameLeft;
    const savedFrameWidth = this.frameWidth;

    this.frameLeft += element.left || 0;
    this.frameWidth -= (element.left || 0) + (element.right || 0);

    for (const child of element.children) {
      await this.renderFlowable(child);
    }

    this.frameLeft = savedFrameLeft;
    this.frameWidth = savedFrameWidth;

    return 0;
  }

  /**
   * Render link wrapper (wraps children in a clickable link)
   */
  async renderLink(element) {
    const startY = this.currentY;
    this._ensurePage();

    // Render child content
    for (const child of element.children) {
      await this.renderFlowable(child);
    }

    const endY = this.currentY;
    const height = endY - startY;

    // Add link annotation over the area
    if (element.url) {
      this.doc.link(
        this.frameLeft,
        startY,
        this.frameWidth,
        Math.max(height, 12),
        element.url,
      );
    } else if (element.destination) {
      // Internal link (to a named destination)
      this.doc.goTo(
        this.frameLeft,
        startY,
        this.frameWidth,
        Math.max(height, 12),
        element.destination,
      );
    }

    return 0;
  }

  /**
   * Set total page count for placeholders
   */
  setPageCount(count) {
    this.context.pageCount = count;
  }
}
