import { parseBool, getTextContent } from "../utils/helpers.js";
import { toPoints } from "../utils/units.js";
import { ParagraphParser } from "./flowables/ParagraphParser.js";
import { TableParser } from "./flowables/TableParser.js";
import { ImageParser } from "./flowables/ImageParser.js";
import { PreParser } from "./flowables/PreParser.js";
import { IllustrationParser } from "./flowables/IllustrationParser.js";
import { ListParser } from "./flowables/ListParser.js";
import { DEFAULT_MARGIN } from "../utils/constants.js";

/**
 * Registry for flowable parsers to decouple StoryParser from specific implementations
 */
export class FlowableParserRegistry {
    constructor(storyParser, options = {}) {
        this.storyParser = storyParser;
        this.parsers = new Map();

        // Initialize sub-parsers
        this.paraParser = new ParagraphParser(storyParser.richTextParser);
        this.tableParser = new TableParser(
            storyParser,
            storyParser.richTextParser,
            options,
        );
        this.imageParser = new ImageParser();
        this.preParser = new PreParser();
        this.illustrationParser = new IllustrationParser(
            storyParser.graphicsParser,
        );
        this.listParser = new ListParser(
            storyParser,
            storyParser.richTextParser,
        );

        this.registerDefaultParsers();
    }

    registerDefaultParsers() {
        this.register("para", (el) => this.paraParser.parse(el));
        this.register("spacer", (el) => {
            const attrs = el.$ || {};
            return {
                type: "spacer",
                length: toPoints(attrs.length || attrs.height || 12),
                width: attrs.width ? toPoints(attrs.width) : null,
            };
        });
        this.register("blockTable", (el) => this.tableParser.parse(el));
        this.register("image", (el) => this.imageParser.parse(el));
        this.register("img", (el) => this.imageParser.parse(el));
        this.register("illustration", (el) =>
            this.illustrationParser.parse(el),
        );
        this.register("hr", (el) => {
            const attrs = el.$ || {};
            return {
                type: "hr",
                width: attrs.width || "100%",
                thickness: toPoints(attrs.thickness || 1),
                color: attrs.color || "black",
                spaceBefore: toPoints(attrs.spaceBefore || 6),
                spaceAfter: toPoints(attrs.spaceAfter || 6),
                align: attrs.align || "center",
                dash: attrs.dash,
            };
        });
        this.register("nextPage", () => ({ type: "pageBreak" }));
        this.register("pageBreak", () => ({ type: "pageBreak" }));
        this.register("nextFrame", (el) => {
            const attrs = el.$ || {};
            return {
                type: "frameBreak",
                name: attrs.name || attrs.ix,
            };
        });
        this.register("frameBreak", () => ({ type: "frameBreak" }));
        this.register("setNextFrame", (el) => {
            const attrs = el.$ || {};
            return {
                type: "setNextFrame",
                name: attrs.name || attrs.ix,
            };
        });
        this.register("setNextTemplate", (el) => {
            const attrs = el.$ || {};
            return { type: "setNextTemplate", name: attrs.name };
        });
        this.register("condPageBreak", (el) => {
            const attrs = el.$ || {};
            return {
                type: "condPageBreak",
                height: toPoints(attrs.height || DEFAULT_MARGIN),
            };
        });
        this.register("keepTogether", (el) => ({
            type: "keepTogether",
            children: this.storyParser.parseFlowablesFromElement(el),
        }));
        this.register("keepInFrame", (el) => {
            const attrs = el.$ || {};
            return {
                type: "keepInFrame",
                maxWidth: attrs.maxWidth ? toPoints(attrs.maxWidth) : null,
                maxHeight: attrs.maxHeight ? toPoints(attrs.maxHeight) : null,
                mode: attrs.mode || attrs.onOverflow || "shrink",
                frame: attrs.frame,
                mergeSpace: parseBool(attrs.mergeSpace, false),
                id: attrs.id || attrs.name,
                children: this.storyParser.parseFlowablesFromElement(el),
            };
        });
        this.register("pre", (el) => this.preParser.parse(el));
        this.register("xpre", (el) => this.preParser.parse(el));
        this.register("ul", (el) => this.listParser.parse(el, "bullet"));
        this.register("ol", (el) => this.listParser.parse(el, "ordered"));
        this.register("title", (el) => {
            const attrs = el.$ || {};
            return this.paraParser.parse({
                ...el,
                $: { ...attrs, style: attrs.style || "Title" },
            });
        });
        this.register("h1", (el) => {
            const attrs = el.$ || {};
            return this.paraParser.parse({
                ...el,
                $: { ...attrs, style: attrs.style || "Heading1" },
            });
        });
        this.register("h2", (el) => {
            const attrs = el.$ || {};
            return this.paraParser.parse({
                ...el,
                $: { ...attrs, style: attrs.style || "Heading2" },
            });
        });
        this.register("h3", (el) => {
            const attrs = el.$ || {};
            return this.paraParser.parse({
                ...el,
                $: { ...attrs, style: attrs.style || "Heading3" },
            });
        });
        this.register("h4", (el) => {
            const attrs = el.$ || {};
            return this.paraParser.parse({
                ...el,
                $: { ...attrs, style: attrs.style || "Heading4" },
            });
        });
        this.register("h5", (el) => {
            const attrs = el.$ || {};
            return this.paraParser.parse({
                ...el,
                $: { ...attrs, style: attrs.style || "Heading5" },
            });
        });
        this.register("h6", (el) => {
            const attrs = el.$ || {};
            return this.paraParser.parse({
                ...el,
                $: { ...attrs, style: attrs.style || "Heading6" },
            });
        });
        this.register("indent", (el) => {
            const attrs = el.$ || {};
            return {
                type: "indent",
                left: toPoints(attrs.left || 0),
                right: toPoints(attrs.right || 0),
                children: this.storyParser.parseFlowablesFromElement(el),
            };
        });
        this.register("fixedSize", (el) => {
            const attrs = el.$ || {};
            return {
                type: "fixedSize",
                width: attrs.width ? toPoints(attrs.width) : null,
                height: attrs.height ? toPoints(attrs.height) : null,
                children: this.storyParser.parseFlowablesFromElement(el),
            };
        });
        this.register("imageAndFlowables", (el) => {
            const attrs = el.$ || {};
            return {
                type: "imageAndFlowables",
                imageName: attrs.imageName,
                imageWidth: attrs.imageWidth
                    ? toPoints(attrs.imageWidth)
                    : null,
                imageHeight: attrs.imageHeight
                    ? toPoints(attrs.imageHeight)
                    : null,
                imageSide: attrs.imageSide || "left",
                imagePadding: {
                    left: toPoints(attrs.imageLeftPadding || 0),
                    right: toPoints(attrs.imageRightPadding || 0),
                    top: toPoints(attrs.imageTopPadding || 0),
                    bottom: toPoints(attrs.imageBottomPadding || 0),
                },
                children: this.storyParser.parseFlowablesFromElement(el),
            };
        });
        this.register("namedString", (el) => {
            const attrs = el.$ || {};
            const content = this.storyParser.richTextParser.parse(
                el.$$ || el._text || el._,
            );
            return {
                type: "namedString",
                id: attrs.id,
                default: attrs.default,
                newOnly: parseBool(attrs.new, false),
                discard: parseBool(attrs.discard, false),
                indexName: attrs.indexName,
                content,
                value: getTextContent(el) || attrs.value || attrs.default || "",
            };
        });
        this.register("name", (el) => {
            const attrs = el.$ || {};
            return {
                type: "name",
                id: attrs.id || attrs.name,
                value: attrs.value || getTextContent(el) || "",
            };
        });
        this.register("alias", (el) => {
            const attrs = el.$ || {};
            return {
                type: "alias",
                id: attrs.id,
                value: attrs.value || "",
            };
        });
        this.register("bookmark", (el) => {
            const attrs = el.$ || {};
            return {
                type: "bookmark",
                name: attrs.name || attrs.key,
                title: attrs.title || attrs.name || "Untitled",
                level: parseInt(attrs.level || "0", 10),
                closed: parseBool(attrs.closed),
                x: attrs.x ? toPoints(attrs.x) : null,
                y: attrs.y ? toPoints(attrs.y) : null,
            };
        });
        this.register("barCode", (el) => {
            const attrs = el.$ || {};
            return {
                type: "barCode",
                code: attrs.code || attrs.value || getTextContent(el).trim(),
                symbol: attrs.type || "code128",
                x: attrs.x ? toPoints(attrs.x) : null,
                y: attrs.y ? toPoints(attrs.y) : null,
                width: attrs.width ? toPoints(attrs.width) : null,
                height: attrs.height ? toPoints(attrs.height) : null,
                barWidth: attrs.barWidth ? toPoints(attrs.barWidth) : null,
                barHeight: attrs.barHeight ? toPoints(attrs.barHeight) : null,
                text: parseBool(attrs.text, true),
                scale: parseFloat(attrs.scale || 1),
                rotate: parseFloat(attrs.rotate || 0),
                align: attrs.align || "center",
            };
        });
        this.register("bookmarkPage", (el) => {
            const attrs = el.$ || {};
            return {
                type: "bookmarkPage",
                name: attrs.name || attrs.key,
                fit: attrs.fit || "XYZ",
                top: attrs.top ? toPoints(attrs.top) : null,
                bottom: attrs.bottom ? toPoints(attrs.bottom) : null,
                left: attrs.left ? toPoints(attrs.left) : null,
                right: attrs.right ? toPoints(attrs.right) : null,
                zoom: attrs.zoom ? parseFloat(attrs.zoom) : null,
            };
        });
        this.register("outlineAdd", (el) => {
            const attrs = el.$ || {};
            let title = getTextContent(el) || attrs.title || "Untitled";
            if (typeof title === "string") {
                title = title.trim();
            }
            return {
                type: "outlineAdd",
                title,
                key: attrs.key,
                level: parseInt(attrs.level || "0", 10),
                closed: parseBool(attrs.closed, false),
            };
        });
        this.register("showIndex", (el) => {
            const attrs = el.$ || {};
            return {
                type: "showIndex",
                name: attrs.name,
                dot: attrs.dot,
                style: attrs.style,
                tableStyle: attrs.tableStyle,
            };
        });
        this.register("setName", (el) => {
            const attrs = el.$ || {};
            return {
                type: "setName",
                id: attrs.id || attrs.name,
                value: attrs.value || getTextContent(el) || "",
            };
        });
        this.register("seqReset", (el) => {
            const attrs = el.$ || {};
            return {
                type: "seqReset",
                id: attrs.id || attrs.name || "default",
            };
        });
        this.register("link", (el) => {
            const attrs = el.$ || {};
            return {
                type: "link",
                destination: attrs.destination,
                url: attrs.url || attrs.href,
                boxStrokeWidth: attrs.boxStrokeWidth
                    ? toPoints(attrs.boxStrokeWidth)
                    : null,
                boxStrokeColor: attrs.boxStrokeColor,
                boxStrokeDashArray: attrs.boxStrokeDashArray,
                children: this.storyParser.parseFlowablesFromElement(el),
            };
        });
        this.register("pto", (el) => ({
            type: "pto",
            header: this.storyParser.parsePTOSection(el, "pto_header"),
            trailer: this.storyParser.parsePTOSection(el, "pto_trailer"),
            children: this.storyParser.parseFlowablesFromElement(el),
        }));
        this.register("topPadder", (el) => ({
            type: "topPadder",
            children: this.storyParser.parseFlowablesFromElement(el),
        }));
    }

    register(type, parserFn) {
        this.parsers.set(type, parserFn);
    }

    getParser(type) {
        return this.parsers.get(type);
    }

    getSupportedTypes() {
        return Array.from(this.parsers.keys());
    }

    parse(type, element) {
        const parser = this.getParser(type);
        if (parser) {
            return parser(element);
        }
        return null;
    }
}
