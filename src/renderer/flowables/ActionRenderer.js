/**
 * Renderer for control-flow actions like page breaks and frame breaks
 */
export class ActionRenderer {
    constructor(pdfDoc, options = {}) {
        this.doc = pdfDoc;
        this.options = options;
    }

    calculateHeight() {
        return 0;
    }

    render(element, x, y, width, context, pageRenderer) {
        if (!pageRenderer) return 0;

        switch (element.type) {
            case "pageBreak":
                return pageRenderer.startNewPage();

            case "frameBreak":
                if (element.name) {
                    return pageRenderer.setCurrentFrame(element.name);
                } else {
                    return pageRenderer.nextFrame();
                }

            case "setNextFrame":
                if (element.name) {
                    const frames = pageRenderer.currentTemplate.frames;
                    const idx = frames.findIndex((f) => f.id === element.name);
                    if (idx >= 0) {
                        pageRenderer.currentFrameIndex = idx - 1;
                    }
                }
                break;

            case "setNextTemplate":
                pageRenderer.nextTemplateName = element.name;
                if (pageRenderer.isPageEmpty || pageRenderer.pendingPage) {
                    const template =
                        pageRenderer.parsedDoc.templates[
                            pageRenderer.nextTemplateName
                        ];
                    if (template) {
                        pageRenderer.currentTemplate = template;
                        const result = pageRenderer.setCurrentFrame(0);
                        if (pageRenderer.pendingPage) {
                            // If it's a promise, we need to wait for it before _ensurePage
                            if (result instanceof Promise) {
                                return result.then(() => {
                                    if (!pageRenderer.pendingPage) {
                                        return pageRenderer._ensurePage();
                                    }
                                });
                            }
                        } else {
                            if (!pageRenderer.pendingPage) {
                                return pageRenderer._ensurePage();
                            }
                        }
                    }
                    pageRenderer.nextTemplateName = null;
                }
                break;

            case "condPageBreak":
                if (pageRenderer.getAvailableHeight() < element.height) {
                    return pageRenderer.startNewPage();
                }
                break;
        }

        return 0;
    }
}
