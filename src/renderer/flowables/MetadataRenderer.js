import { DEFAULT_SPACER_LENGTH } from "../../utils/constants.js";

/**
 * Renderer for metadata and context-modifying flowables
 */
export class MetadataRenderer {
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
            case "namedString":
                if (element.discard) {
                    pageRenderer._warnUnsupportedFeature(
                        `namedString:discard:${element.id || ""}`,
                        "[PageRenderer] Warning: namedString discard=\"1\" is parsed but does not have distinct behavior in this renderer.",
                    );
                }
                this._setAliasValue(
                    pageRenderer,
                    element.id,
                    this._resolveNamedStringValue(element, pageRenderer),
                    element.indexName,
                    {
                        newOnly: element.newOnly,
                    },
                );
                return 0;

            case "alias":
            case "name":
            case "setName":
                this._setAliasValue(pageRenderer, element.id, element.value);
                return 0;

            case "seqReset":
                pageRenderer.context.sequences.set(element.id || "default", 0);
                return 0;

            case "bookmark":
            case "outlineAdd":
                return this._renderBookmark(element, pageRenderer);

            case "bookmarkPage":
                if (element.name) {
                    const result = pageRenderer._ensurePage();
                    const processDestination = () => {
                        const fit = (element.fit || "XYZ").toUpperCase();
                        if (fit === "FIT") {
                            this.doc.addNamedDestination(element.name, "Fit");
                        } else if (fit === "FITH") {
                            this.doc.addNamedDestination(
                                element.name,
                                "FitH",
                                element.top ?? pageRenderer.currentY,
                            );
                        } else if (fit === "FITV") {
                            this.doc.addNamedDestination(
                                element.name,
                                "FitV",
                                element.left ?? pageRenderer.frameLeft,
                            );
                        } else if (fit === "FITR") {
                            this.doc.addNamedDestination(
                                element.name,
                                "FitR",
                                element.left ?? pageRenderer.frameLeft,
                                element.bottom ?? pageRenderer.currentY,
                                element.right ?? pageRenderer.frameLeft + pageRenderer.frameWidth,
                                element.top ?? pageRenderer.currentY,
                            );
                        } else {
                            this.doc.addNamedDestination(
                                element.name,
                                "XYZ",
                                element.left ?? pageRenderer.frameLeft,
                                element.top ?? pageRenderer.currentY,
                                element.zoom ?? null,
                            );
                        }
                    };

                    if (result instanceof Promise) {
                        return result.then(processDestination);
                    } else {
                        processDestination();
                    }
                }
                return 0;

            case "showIndex":
                pageRenderer._warnUnsupportedFeature(
                    `showIndex:${element.name || ""}:${element.style || ""}:${element.tableStyle || ""}`,
                    `[PageRenderer] Warning: showIndex(name=${element.name || ""}) is parsed but not implemented.`,
                );
                return 0;

            case "link":
                return this._renderLink(element, pageRenderer);

            default:
                return 0;
        }
    }

    _renderBookmark(element, pageRenderer) {
        const processBookmark = () => {
            if (element.name) {
                this.doc.addNamedDestination(
                    element.name,
                    "XYZ",
                    element.x ?? pageRenderer.frameLeft,
                    element.y ?? pageRenderer.currentY,
                    null,
                );
            }

            const level = element.level || 0;
            while (pageRenderer.outlineStack.length > level + 1) {
                pageRenderer.outlineStack.pop();
            }
            const parent = pageRenderer.outlineStack[pageRenderer.outlineStack.length - 1];
            const newItem = parent.addItem(element.title, {
                expanded: !element.closed,
            });
            pageRenderer.outlineStack.push(newItem);
        };

        const result = pageRenderer._ensurePage();
        if (result instanceof Promise) {
            return result.then(processBookmark);
        } else {
            processBookmark();
        }
        return 0;
    }

    _renderLink(element, pageRenderer) {
        const startY = pageRenderer.currentY;
        const startX = pageRenderer.frameLeft;
        const startWidth = pageRenderer.frameWidth;
        const startPageNumber = pageRenderer.pageNumber;

        const processLink = () => {
            pageRenderer._pushAnnotationBoundsCollector();

            // Link rendering IS async if children are async
            const renderChildren = async () => {
                try {
                    for (const child of element.children) {
                        await pageRenderer.renderFlowable(child);
                    }
                } finally {
                    const rects = pageRenderer._popAnnotationBoundsCollector();
                    const fallbackBounds = {
                        pageNumber: startPageNumber,
                        x: startX,
                        y: startY,
                        width: startWidth,
                        height: Math.max(pageRenderer.currentY - startY, DEFAULT_SPACER_LENGTH),
                    };
                    const annotationBounds = pageRenderer._getAnnotationBounds(
                        rects,
                        fallbackBounds,
                    );

                    if (element.boxStrokeWidth || element.boxStrokeColor) {
                        this.doc.save();
                        if (element.boxStrokeColor) {
                            this.doc.strokeColor(element.boxStrokeColor);
                        }
                        this.doc.lineWidth(element.boxStrokeWidth || 1);
                        if (element.boxStrokeDashArray) {
                            const parts = String(element.boxStrokeDashArray)
                                .split(/[\s,]+/)
                                .map(parseFloat)
                                .filter((n) => !isNaN(n));
                            if (parts.length > 0) {
                                this.doc.dash(parts[0], {
                                    space: parts[1] || parts[0],
                                });
                            }
                        }
                        this.doc
                            .rect(
                                annotationBounds.x,
                                annotationBounds.y,
                                annotationBounds.width,
                                annotationBounds.height,
                            )
                            .stroke();
                        this.doc.restore();
                    }

                    if (element.url) {
                        this.doc.link(
                            annotationBounds.x,
                            annotationBounds.y,
                            annotationBounds.width,
                            annotationBounds.height,
                            element.url,
                        );
                    } else if (element.destination) {
                        this.doc.goTo(
                            annotationBounds.x,
                            annotationBounds.y,
                            annotationBounds.width,
                            annotationBounds.height,
                            element.destination,
                        );
                    }
                }
            };

            return renderChildren();
        };

        const result = pageRenderer._ensurePage();
        if (result instanceof Promise) {
            return result.then(processLink);
        } else {
            return processLink();
        }
    }

    _setAliasValue(pageRenderer, id, value, indexName = null, options = {}) {
        if (!id) return;
        const { newOnly = false } = options;

        if (!indexName) {
            if (newOnly && pageRenderer.context.aliases[id] !== undefined) {
                return;
            }
            pageRenderer.context.aliases[id] = value;
            return;
        }

        const indexValue = pageRenderer.context.aliases[indexName];
        const indexKey =
            indexValue !== undefined && indexValue !== null
                ? String(indexValue)
                : "";

        if (
            !pageRenderer.context.aliases[id] ||
            typeof pageRenderer.context.aliases[id] !== "object" ||
            Array.isArray(pageRenderer.context.aliases[id])
        ) {
            pageRenderer.context.aliases[id] = {};
        }

        if (newOnly && pageRenderer.context.aliases[id][indexKey] !== undefined) {
            return;
        }
        pageRenderer.context.aliases[id][indexKey] = value;
    }

    _resolveNamedStringValue(element, pageRenderer) {
        if (!element?.content || element.content.length === 0) {
            return element?.value || "";
        }

        const paragraphRenderer = pageRenderer.rendererRegistry.getRenderer("para");
        if (!paragraphRenderer?.getPlainText) {
            return element.value || "";
        }

        return paragraphRenderer.getPlainText(element.content, pageRenderer.context);
    }
}
