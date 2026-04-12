/**
 * Centralized manifest of all supported RML flowables.
 * Maps RML tag names to their internal canonical types.
 */
export const FLOWABLE_MANIFEST = {
    // Basic flowables
    "para": "para",
    "blockTable": "table",
    "image": "image",
    "img": "image",
    "illustration": "illustration",
    "spacer": "spacer",
    "hr": "hr",
    "pre": "pre",
    "xpre": "pre",
    "ul": "list",
    "ol": "list",
    "barCode": "barCode",
    "cellGraphics": "cellGraphics",

    // Headings (all map to 'para' with specific styles)
    "title": "para",
    "h1": "para",
    "h2": "para",
    "h3": "para",
    "h4": "para",
    "h5": "para",
    "h6": "para",

    // Control flow and actions
    "nextPage": "pageBreak",
    "pageBreak": "pageBreak",
    "nextFrame": "frameBreak",
    "frameBreak": "frameBreak",
    "setNextFrame": "setNextFrame",
    "setNextTemplate": "setNextTemplate",
    "condPageBreak": "condPageBreak",

    // Containers
    "keepTogether": "keepTogether",
    "keepInFrame": "keepInFrame",
    "indent": "indent",
    "fixedSize": "fixedSize",
    "imageAndFlowables": "imageAndFlowables",
    "topPadder": "topPadder",

    // Metadata and state
    "namedString": "namedString",
    "name": "name",
    "setName": "setName",
    "alias": "alias",
    "seqReset": "seqReset",
    "bookmark": "bookmark",
    "bookmarkPage": "bookmarkPage",
    "outlineAdd": "outlineAdd",
    "showIndex": "showIndex",
    "link": "link",

    // Specialized
    "pto": "pto",
};

/**
 * Flowables that consume space and need frame/page break management.
 */
export const BASIC_FLOWABLE_TYPES = new Set([
    "para",
    "table",
    "image",
    "list",
    "spacer",
    "hr",
    "pre",
    "illustration",
    "barCode",
    "cellGraphics",
]);

/**
 * Gets the canonical type for a given RML tag.
 * @param {string} tag - The RML tag name.
 * @returns {string|null} The canonical type or null if not found.
 */
export function getCanonicalType(tag) {
    return FLOWABLE_MANIFEST[tag] || null;
}

/**
 * Gets all supported RML tags.
 * @returns {string[]}
 */
export function getSupportedTags() {
    return Object.keys(FLOWABLE_MANIFEST);
}

/**
 * Maps heading tags to their default RML styles.
 */
export const HEADING_STYLE_MAP = {
    "title": "Title",
    "h1": "Heading1",
    "h2": "Heading2",
    "h3": "Heading3",
    "h4": "Heading4",
    "h5": "Heading5",
    "h6": "Heading6",
};
