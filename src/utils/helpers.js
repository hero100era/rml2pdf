/**
 * Common helper functions for RML to PDF conversion
 */

import fs from "fs";
import path from "path";
import { getDiagnostics } from "../runtime/Diagnostics.js";

/**
 * Checks if a target path is inside a base directory.
 * Prevents path traversal attacks.
 *
 * @param {string} basePath - The base directory
 * @param {string} targetPath - The path to check
 * @returns {boolean} True if inside, false otherwise
 */
function resolveCanonicalPath(p) {
  const resolved = path.resolve(p);
  try {
    return fs.realpathSync(resolved);
  } catch {
    // Target may not exist yet; canonicalize nearest existing ancestor
    let current = resolved;
    const missingParts = [];
    while (true) {
      const parent = path.dirname(current);
      if (parent === current) return resolved;
      missingParts.unshift(path.basename(current));
      current = parent;
      try {
        const realParent = fs.realpathSync(current);
        return path.join(realParent, ...missingParts);
      } catch {
        // Keep walking up
      }
    }
  }
}

export function isPathInside(basePath, targetPath) {
  if (
    typeof basePath !== "string" ||
    typeof targetPath !== "string" ||
    !basePath ||
    !targetPath ||
    basePath.includes("\0") ||
    targetPath.includes("\0")
  ) {
    return false;
  }
  const resolvedBasePath = resolveCanonicalPath(basePath);
  const resolvedTargetPath = resolveCanonicalPath(targetPath);
  const relative = path.relative(resolvedBasePath, resolvedTargetPath);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/**
 * Resolves an image path against basePath while rejecting remote URLs and path traversal.
 *
 * @param {string} imagePath - Raw image path or data URI
 * @param {string} basePath - Confined base directory
 * @param {Object} [options={}] - Resolution options
 * @param {Object} [options.warner] - Optional DedupWarner instance
 * @param {string} [options.source="Image"] - Prefix label for warning messages
 * @returns {string|null} Safe resolved path / data URI, or null if invalid/blocked
 */
export function resolveSafeImagePath(
  imagePath,
  basePath,
  { warner = null, source = "Image" } = {},
) {
  if (!imagePath || typeof imagePath !== "string") {
    return null;
  }
  if (imagePath.startsWith("data:")) {
    return imagePath;
  }

  const warn = (key, message) => {
    if (warner?.warn) {
      warner.warn(key, message);
    } else {
      console.warn(message);
    }
  };

  if (/^https?:\/\//i.test(imagePath)) {
    warn(
      `image-remote:${imagePath}`,
      `[${source}] Remote image URLs are not supported: ${imagePath}`,
    );
    return null;
  }

  const effectiveBasePath = basePath || process.cwd();
  const resolved = path.isAbsolute(imagePath)
    ? path.resolve(imagePath)
    : path.resolve(effectiveBasePath, imagePath);

  if (!isPathInside(effectiveBasePath, resolved)) {
    warn(
      `image-security:${resolved}`,
      `[${source}] Security Warning: Image path ${resolved} is outside the base path and will be skipped.`,
    );
    return null;
  }

  return resolved;
}

/**
 * Ensures that the given value is an array.
 * If the value is already an array, it returns it as is.
 * If the value is falsy, it returns an empty array.
 * Otherwise, it wraps the value in a new array.
 *
 * @param {*} value - The value to ensure is an array
 * @returns {Array} An array containing the value or an empty array
 */
export function ensureArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

/**
 * Parses a boolean value from various formats (string, boolean, number).
 * Supports strings like "true", "yes", "1", "on" as true.
 *
 * @param {*} value - The value to parse
 * @param {boolean} [defaultValue=false] - The default value if input is undefined/null
 * @returns {boolean} The parsed boolean value
 */
export function parseBool(value, defaultValue = false) {
  if (value === undefined || value === null) return defaultValue;
  if (typeof value === "boolean") return value;
  const str = String(value).toLowerCase().trim();
  return str === "true" || str === "yes" || str === "1" || str === "on";
}

/**
 * Safely extracts an attribute from an element object.
 * Handles both the XML attribute object ($) and direct property access.
 *
 * @param {Object} element - The element object to extract the attribute from
 * @param {string} name - The name of the attribute
 * @param {*} [defaultValue=null] - The value to return if the attribute is not found
 * @returns {*} The attribute value or default value
 */
export function getAttr(element, name, defaultValue = null) {
  if (!element || typeof name !== "string") return defaultValue;
  if (element.$ && Object.prototype.hasOwnProperty.call(element.$, name)) {
    return element.$[name];
  }
  if (Object.prototype.hasOwnProperty.call(element, name)) {
    return element[name];
  }
  return defaultValue;
}

/**
 * Recursively extracts and concatenates all text content from an element.
 * Preserves XML tags like <pageNumber/> and <pageCount/> as strings.
 *
 * @param {Object|string} element - The element to extract text from
 * @returns {string} The concatenated text content
 */
export function getTextContent(element) {
  if (typeof element === "string") return element;
  if (!element) return "";

  // If we have children array ($$), use it exclusively to preserve order and tags
  if (element.$$) {
    let text = "";
    for (const child of element.$$) {
      const name = child["#name"];
      if (name === "__text__") {
        text += child._text || child._ || "";
      } else if (name === "pageNumber" || name === "pageCount") {
        text += `<${name}/>`;
      } else {
        // For other elements (like formatting tags), get their text content
        text += getTextContent(child);
      }
    }
    return text;
  }

  // Fallback to simple text properties if no children array
  let text = "";
  if (element._text) text += element._text;
  if (element._) text += element._;

  return text;
}

/**
 * Performs a deep merge of two objects.
 * Nested objects are merged recursively, while other types are overwritten.
 * Note: null values in source WILL overwrite target values (to allow unsetting).
 *
 * @param {Object} target - The target object to merge into
 * @param {Object} source - The source object to merge from
 * @returns {Object} A new object containing the merged properties
 */
export function deepMerge(target, source) {
  const result = { ...target };

  if (!source) return result;

  for (const key of Object.keys(source)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      continue;
    }
    const sourceValue = source[key];
    if (sourceValue !== undefined) {
      if (sourceValue !== null && typeof sourceValue === "object" && !Array.isArray(sourceValue)) {
        const existing =
          Object.hasOwn(result, key) && result[key] && typeof result[key] === "object"
            ? result[key]
            : {};
        result[key] = deepMerge(existing, sourceValue);
      } else {
        result[key] = sourceValue;
      }
    }
  }

  return result;
}

/**
 * Creates a logger function that only outputs to the console if enabled.
 *
 * @param {string} prefix - The prefix to add to all log messages
 * @param {boolean} [enabled=false] - Whether logging is enabled
 * @returns {Function} A logger function
 */
export function createLogger(prefix, enabled = false, options = {}) {
  const diagnostics = getDiagnostics(options);
  return (...args) => {
    if (enabled) {
      if (diagnostics?.debug) {
        diagnostics.debug(prefix, ...args);
      } else {
        console.log(`[${prefix}]`, ...args);
      }
    }
  };
}

/**
 * Replaces placeholders in a string with their values from the context.
 * Supports {{pageNumber}}, {{pageCount}}, <pageNumber/>, <pageCount/>,
 * and {{aliasName}} formats.
 *
 * @param {string} text - The string containing placeholders
 * @param {Object} [context={}] - The context containing values for placeholders
 * @returns {string} The string with placeholders replaced
 */
export function replacePlaceholders(text, context = {}) {
  if (!text) return "";

  const pageCount =
    context.pageCount !== null && context.pageCount !== undefined && context.pageCount !== 0
      ? String(context.pageCount)
      : "?";

  return text
    .replace(/\{\{pageNumber\}\}/g, String(context.pageNumber || 1))
    .replace(/\{\{pageCount\}\}/g, pageCount)
    .replace(/<pageNumber\s*\/?>/gi, String(context.pageNumber || 1))
    .replace(/<pageCount\s*\/?>/gi, pageCount)
    .replace(/\{\{(\w+)\}\}/g, (match, name) => {
      if (context.aliases && Object.hasOwn(context.aliases, name)) {
        const val = context.aliases[name];
        if (val !== undefined && val !== null) return String(val);
      }
      return match;
    });
}

/**
 * Normalizes sequences of whitespace characters into a single space.
 *
 * @param {string} text - The text to normalize
 * @returns {string} The normalized text
 */
export function normalizeWhitespace(text) {
  if (!text) return "";
  // Replace all whitespace sequences (including \r, \n, \t) with a single space
  return text.replace(/\s+/g, " ");
}

/**
 * Apply fill color to a PDFKit document, supporting alpha transparency.
 */
export function applyFillColor(doc, color) {
  if (color && typeof color === "object" && color.alpha !== undefined) {
    doc.fillColor(color, color.alpha);
  } else {
    doc.fillColor(color);
  }
}

/**
 * Apply stroke color to a PDFKit document, supporting alpha transparency.
 */
export function applyStrokeColor(doc, color) {
  if (color && typeof color === "object" && color.alpha !== undefined) {
    doc.strokeColor(color, color.alpha);
  } else {
    doc.strokeColor(color);
  }
}

/**
 * Create a boxed String for PDFKit form-field APIs that check typeof against "string".
 * PDFKit internally uses `typeof v === "string"` to distinguish string values from
 * objects/arrays, so primitive strings are rejected for certain field values.
 */
export function asPdfString(value) {
  return new String(value);
}
