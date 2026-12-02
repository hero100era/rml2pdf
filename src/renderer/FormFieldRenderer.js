import { createYTransformer } from "../utils/coordinates.js";
import { replacePlaceholders, asPdfString } from "../utils/helpers.js";

/**
 * Renders interactive PDF form fields (AcroForm widgets).
 * Extracted from GraphicsRenderer to keep that class focused on drawing operations.
 */
export class FormFieldRenderer {
  constructor(doc, fontRegistry, resolveColorFn, graphicsState, options = {}) {
    this.doc = doc;
    this.fontRegistry = fontRegistry;
    this.resolveColor = resolveColorFn;
    this.state = graphicsState; // { font, fontSize, fillColor, strokeColor }
    this.options = options;
    this.formState = this._getFormState(doc);
    this._baseCtm = null;
  }

  _getFormState(doc) {
    if (!FormFieldRenderer._formStateByDocument) {
      FormFieldRenderer._formStateByDocument = new WeakMap();
    }
    const store = FormFieldRenderer._formStateByDocument;
    if (!store.has(doc)) {
      store.set(doc, { initialized: false, radioGroups: new Map() });
    }
    return store.get(doc);
  }

  // ---- Public render methods called from GraphicsRenderer ----

  async renderTextField(g, pageHeight, context) {
    const { options, rect } = this._prepareField(g, pageHeight, context, {
      fontName: g.fontName,
      fontSize: g.fontSize,
      multiline: g.multiline,
      value: replacePlaceholders(g.value || "", context),
      defaultValue: replacePlaceholders(g.value || "", context),
    });
    this._createAnnotation(g.name, "text", rect, options, {
      MaxLen: Number.isInteger(g.maxlen) ? g.maxlen : undefined,
    });
  }

  async renderCheckboxField(g, pageHeight, context) {
    const exportValue = g.value || "Yes";
    const { options, rect } = this._prepareField(
      g,
      pageHeight,
      context,
      { MK: this._buildButtonAppearance(g) },
      { ...g, width: g.size, height: g.size },
    );
    const appearances = this._buildToggleAppearances(
      g,
      rect.width,
      rect.height,
      context,
      exportValue,
      false,
    );
    this._createAnnotation(g.name, "checkbox", rect, options, {
      V: g.checked ? exportValue : "Off",
      AS: g.checked ? exportValue : "Off",
      AP: appearances,
    });
  }

  async renderRadioField(g, pageHeight, context) {
    this._ensureFormInit();
    const exportValue = g.value || "Yes";
    const groupName = g.name || exportValue;
    const group = this._getOrCreateRadioGroup(groupName, g, context);
    const { options, rect } = this._prepareField(
      g,
      pageHeight,
      context,
      { parent: group.parentRef, MK: this._buildButtonAppearance(g) },
      { ...g, width: g.size, height: g.size },
    );
    const appearances = this._buildToggleAppearances(
      g,
      rect.width,
      rect.height,
      context,
      exportValue,
      true,
    );
    this._createAnnotation(groupName, "radioButton", rect, options, {
      Parent: group.parentRef,
      AS: g.selected ? exportValue : "Off",
      AP: appearances,
    });
    if (g.selected) {
      group.parentRef.data.V = exportValue;
    }
  }

  async renderChoiceField(g, pageHeight, context, isCombo) {
    const values = Array.isArray(g.value) ? g.value : g.value ? [g.value] : [];
    const choiceOptions = this._buildChoiceOptions(g.options);
    const { options, rect } = this._prepareField(g, pageHeight, context, {
      fontName: g.fontName,
      fontSize: g.fontSize,
      value: isCombo ? values[0] || "" : values.map((v) => asPdfString(v)),
      defaultValue: isCombo ? values[0] || "" : values.map((v) => asPdfString(v)),
    });
    const extraData = {
      Opt: choiceOptions,
      MaxLen: Number.isInteger(g.maxlen) ? g.maxlen : undefined,
    };
    if (!isCombo && Array.isArray(g.options) && values.length > 0) {
      const selectedIndices = g.options
        .map((option, index) => (values.includes(option.value) ? index : -1))
        .filter((index) => index >= 0);
      if (selectedIndices.length > 0) {
        extraData.I = selectedIndices;
      }
    }
    this._createAnnotation(g.name, isCombo ? "combo" : "list", rect, options, extraData);
  }

  // ---- Internal helpers ----

  _ensureFormInit(fontName, fontSize) {
    if (this.formState.initialized) return;
    const fn = fontName || this.state.font;
    const fs = fontSize || this.state.fontSize;
    const resolved = this.fontRegistry?.resolveFont(fn || "Helvetica") || fn || "Helvetica";
    this.doc.font(resolved).fontSize(fs || 12);
    this.doc.initForm();
    this.formState.initialized = true;
  }

  _prepareField(g, pageHeight, context, extraOptions = {}, rectGraphic = g) {
    const { fontName, fontSize, ...formOptions } = extraOptions;
    this._ensureFormInit(fontName ?? g.fontName, fontSize ?? g.fontSize);
    const options = this._buildFieldOptions(g, context, formOptions);
    const rect = this._getFieldRect(rectGraphic, pageHeight);
    return { options, rect };
  }

  _getFieldRect(g, pageHeight) {
    const x = Number.isFinite(g.x) ? g.x : 0;
    const y = Number.isFinite(g.y) ? g.y : 0;
    const width = Number.isFinite(g.width) ? g.width : Number.isFinite(g.size) ? g.size : 0;
    const height = Number.isFinite(g.height) ? g.height : Number.isFinite(g.size) ? g.size : 0;
    return {
      x,
      y: createYTransformer(pageHeight)(y + height),
      rmlX: x,
      rmlY: y,
      width,
      height,
      relative: Boolean(g.relative),
    };
  }

  _convertRectWithCtm(matrix, rect) {
    const corners = [
      this._applyMatrix(matrix, rect.x, rect.y),
      this._applyMatrix(matrix, rect.x + rect.width, rect.y),
      this._applyMatrix(matrix, rect.x, rect.y + rect.height),
      this._applyMatrix(matrix, rect.x + rect.width, rect.y + rect.height),
    ];
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  _applyMatrix(m, x, y) {
    return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
  }

  _createAnnotation(name, type, rect, options, extraData = {}) {
    const cleanedOptions = this._cleanUndefined(options);
    const fieldDict = this.doc._fieldDict(name || "", type, cleanedOptions);
    if (cleanedOptions.TU != null && fieldDict.TU == null) {
      fieldDict.TU = cleanedOptions.TU;
    }
    if (cleanedOptions.DA != null) {
      fieldDict.DA = cleanedOptions.DA;
    }
    if (cleanedOptions.BS != null && fieldDict.BS == null) {
      fieldDict.BS = cleanedOptions.BS;
    }
    if (cleanedOptions.F !== undefined) {
      fieldDict.F = cleanedOptions.F;
    }
    Object.assign(fieldDict, this._cleanUndefined(extraData));
    fieldDict.Subtype = "Widget";
    fieldDict.F = fieldDict.F === undefined ? 4 : fieldDict.F;
    fieldDict.Type = "Annot";
    const ctm = rect.relative ? this.doc._ctm : this._baseCtm;
    fieldDict.Rect = Array.isArray(ctm)
      ? this._convertRectWithCtm(ctm, rect)
      : [
          rect.rmlX ?? rect.x,
          rect.rmlY ?? rect.y,
          (rect.rmlX ?? rect.x) + rect.width,
          (rect.rmlY ?? rect.y) + rect.height,
        ];
    const borderWidth = fieldDict.BS?.W ?? 1;
    fieldDict.Border = [0, 0, borderWidth];
    if (fieldDict.C == null) {
      fieldDict.C = this.doc._normalizeColor(fieldDict.color || [0, 0, 0]);
    }
    delete fieldDict.color;
    const widgetRef = this.doc.ref(fieldDict);
    this.doc.page.annotations.push(widgetRef);
    this.doc._addToParent(widgetRef);
    widgetRef.end();
    return widgetRef;
  }

  _getOrCreateRadioGroup(name, g, context) {
    if (!this.formState.radioGroups.has(name)) {
      const groupOptions = this._buildFieldOptions(g, context, {});
      const groupRef = this.doc.formField(name, { ...groupOptions, radioButton: true });
      this.formState.radioGroups.set(name, { parentRef: groupRef });
    }
    return this.formState.radioGroups.get(name);
  }

  _buildFieldOptions(g, context, extraOptions = {}) {
    const options = { ...extraOptions };
    const fontName = g.fontName || this.state.font || "Helvetica";
    const fontSize = g.fontSize || this.state.fontSize || 12;
    this.doc.font(this.fontRegistry?.resolveFont(fontName) || fontName).fontSize(fontSize);

    if (g.fillColor) options.backgroundColor = this.resolveColor(g.fillColor, context.colors);
    if (g.borderColor) {
      options.borderColor = this.resolveColor(g.borderColor, context.colors);
    } else if (g.forceBorder) {
      options.borderColor = this.state.strokeColor;
    }
    if (g.tooltip) {
      const tooltip = asPdfString(replacePlaceholders(g.tooltip, context));
      options.alternateName = tooltip;
      options.TU = tooltip;
    }

    const annFlags = this._parseAnnotationFlags(g.annotationFlags);
    if (annFlags !== null) options.F = annFlags;

    const fldFlags = this._parseFieldFlags(g.fieldFlags);
    if (fldFlags !== null) options.Ff = (options.Ff || 0) | fldFlags;

    options.BS = options.BS || {};
    options.BS.W = g.borderWidth ?? 1;

    const borderStyleCode = BORDER_STYLE_MAP[g.borderStyle];
    if (borderStyleCode) {
      options.BS.S = borderStyleCode;
      if (borderStyleCode === "D") options.BS.D = [g.dashLen || 3];
    }

    if (g.textColor || fontName || fontSize) {
      options.DA = asPdfString(
        this._buildDefaultAppearance(fontName, fontSize, g.textColor, context),
      );
    }
    return options;
  }

  _buildDefaultAppearance(fontName, fontSize, textColor, context) {
    const fontId = this.doc._font?.id || "F1";
    const normalized = textColor
      ? this.doc._normalizeColor(this.resolveColor(textColor, context.colors))
      : null;
    const color = Array.isArray(normalized) && normalized.length > 0 ? normalized : [0];
    const colorOps = colorToPdf(color, false);
    return `/${fontId} ${formatNumber(fontSize || 12)} Tf ${colorOps}`;
  }

  _buildButtonAppearance(g) {
    const mk = {};
    if (g.buttonStyle) mk.CA = BUTTON_STYLE_CAPTIONS[g.buttonStyle] || BUTTON_STYLE_CAPTIONS.check;
    return Object.keys(mk).length > 0 ? mk : undefined;
  }

  _buildChoiceOptions(options = []) {
    return options.map((option) => {
      if (option.value !== option.label)
        return [asPdfString(option.value), asPdfString(option.label)];
      return asPdfString(option.label);
    });
  }

  _parseFieldFlags(value) {
    if (value === undefined || value === null || value === "") return null;
    if (typeof value === "number") return value;
    const text = String(value).trim();
    if (/^\d+$/.test(text)) return parseInt(text, 10);
    let flags = 0;
    for (const token of text.split(/\s+/)) flags |= FIELD_FLAG_MAP[token] || 0;
    return flags;
  }

  _parseAnnotationFlags(value) {
    if (value === undefined || value === null || value === "") return null;
    if (typeof value === "number") return value;
    const text = String(value).trim();
    if (/^\d+$/.test(text)) return parseInt(text, 10);
    let flags = 0;
    for (const token of text.split(/\s+/)) flags |= ANNOTATION_FLAG_MAP[token] || 0;
    return flags;
  }

  _buildToggleAppearances(g, width, height, context, onName, isRadio) {
    return {
      N: {
        Off: this._createAppearanceStream(
          this._buildToggleContent(g, width, height, context, false, isRadio),
          width,
          height,
        ),
        [onName]: this._createAppearanceStream(
          this._buildToggleContent(g, width, height, context, true, isRadio),
          width,
          height,
        ),
      },
    };
  }

  _createAppearanceStream(content, width, height) {
    const ref = this.doc.ref({
      Type: "XObject",
      Subtype: "Form",
      BBox: [0, 0, width, height],
      Resources: {},
    });
    ref.write(content);
    ref.end();
    return ref;
  }

  _buildToggleContent(g, width, height, context, checked, isRadio) {
    const borderWidth = g.borderWidth ?? 1;
    const inset = Math.max(borderWidth / 2, 0.5);
    const borderColor = this._normalizedColorArray(g.borderColor, context, [0, 0, 0]);
    const fillColor = g.fillColor ? this._normalizedColorArray(g.fillColor, context, null) : null;
    const markColor = this._normalizedColorArray(g.textColor, context, borderColor);
    const lines = ["q"];

    if (fillColor) {
      lines.push(`${colorToPdf(fillColor, false)}`);
      lines.push(shapePath(g.shape, width, height, inset));
      lines.push("f");
    }
    lines.push(`${formatNumber(borderWidth)} w`);
    lines.push(`${colorToPdf(borderColor, true)}`);
    lines.push(shapePath(g.shape, width, height, inset));
    lines.push("S");

    if (checked) {
      if (isRadio || g.buttonStyle === "circle") {
        const radius = Math.max(Math.min(width, height) * 0.22, 2);
        lines.push(`${colorToPdf(markColor, false)}`);
        lines.push(circlePath(width / 2, height / 2, radius));
        lines.push("f");
      } else {
        lines.push(`${formatNumber(Math.max(1, borderWidth))} w`);
        lines.push(`${colorToPdf(markColor, true)}`);
        if (g.buttonStyle === "cross") {
          lines.push(`${formatNumber(width * 0.22)} ${formatNumber(height * 0.22)} m`);
          lines.push(`${formatNumber(width * 0.78)} ${formatNumber(height * 0.78)} l`);
          lines.push(`${formatNumber(width * 0.78)} ${formatNumber(height * 0.22)} m`);
          lines.push(`${formatNumber(width * 0.22)} ${formatNumber(height * 0.78)} l`);
        } else {
          lines.push(`${formatNumber(width * 0.2)} ${formatNumber(height * 0.52)} m`);
          lines.push(`${formatNumber(width * 0.42)} ${formatNumber(height * 0.26)} l`);
          lines.push(`${formatNumber(width * 0.8)} ${formatNumber(height * 0.76)} l`);
        }
        lines.push("S");
      }
    }
    lines.push("Q");
    return lines.join("\n");
  }

  _normalizedColorArray(colorSpec, context, fallback) {
    if (!colorSpec) return fallback;
    return this.doc._normalizeColor(this.resolveColor(colorSpec, context.colors));
  }

  _cleanUndefined(value) {
    if (Array.isArray(value)) return value.map((item) => this._cleanUndefined(item));
    if (
      !value ||
      typeof value !== "object" ||
      value instanceof String ||
      typeof value.end === "function"
    )
      return value;
    const cleaned = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) continue;
      const normalized = this._cleanUndefined(entry);
      if (normalized !== undefined) cleaned[key] = normalized;
    }
    return cleaned;
  }
}

// ---- Constants and PDF content-stream helpers ----

const BORDER_STYLE_MAP = {
  solid: "S",
  dashed: "D",
  bevelled: "B",
  inset: "I",
  underlined: "U",
};

const BUTTON_STYLE_CAPTIONS = {
  check: "4",
  cross: "8",
  circle: "l",
  star: "H",
  diamond: "u",
};

const FIELD_FLAG_MAP = {
  readOnly: 1 << 0,
  required: 1 << 1,
  noExport: 1 << 2,
  multiline: 1 << 12,
  password: 1 << 13,
  noToggleToOff: 1 << 14,
  radio: 1 << 15,
  pushButton: 1 << 16,
  combo: 1 << 17,
  edit: 1 << 18,
  sort: 1 << 19,
  fileSelect: 1 << 20,
  multiSelect: 1 << 21,
  doNotSpellCheck: 1 << 22,
  doNotScroll: 1 << 23,
  comb: 1 << 24,
  richText: 1 << 25,
  radiosInUnison: 1 << 25,
  commitOnSelChange: 1 << 26,
};

const ANNOTATION_FLAG_MAP = {
  invisible: 1 << 0,
  hidden: 1 << 1,
  print: 1 << 2,
  nozoom: 1 << 3,
  norotate: 1 << 4,
  borotate: 1 << 4,
  noview: 1 << 5,
  noView: 1 << 5,
  readonly: 1 << 6,
  locked: 1 << 7,
  togglenoview: 1 << 8,
  toggleNoView: 1 << 8,
  lockedcontents: 1 << 9,
  lockedContents: 1 << 9,
};

function formatNumber(value) {
  return Number.isFinite(value)
    ? Number(value)
        .toFixed(3)
        .replace(/\.?0+$/, "")
    : "0";
}

function colorToPdf(color, stroke) {
  if (!Array.isArray(color) || color.length === 0) return stroke ? "0 G" : "0 g";
  if (color.length === 1) return `${formatNumber(color[0])} ${stroke ? "G" : "g"}`;
  if (color.length === 4) {
    return `${color.map((v) => formatNumber(v)).join(" ")} ${stroke ? "K" : "k"}`;
  }
  return `${color.map((v) => formatNumber(v)).join(" ")} ${stroke ? "RG" : "rg"}`;
}

function shapePath(shape, width, height, inset) {
  if (shape === "circle") {
    const radius = Math.max(Math.min(width, height) / 2 - inset, 0);
    return circlePath(width / 2, height / 2, radius);
  }
  const x = inset,
    y = inset;
  const w = Math.max(width - inset * 2, 0),
    h = Math.max(height - inset * 2, 0);
  return `${formatNumber(x)} ${formatNumber(y)} ${formatNumber(w)} ${formatNumber(h)} re`;
}

function circlePath(cx, cy, radius) {
  const k = 0.5522847498,
    c = radius * k;
  return [
    `${formatNumber(cx)} ${formatNumber(cy + radius)} m`,
    `${formatNumber(cx + c)} ${formatNumber(cy + radius)} ${formatNumber(cx + radius)} ${formatNumber(cy + c)} ${formatNumber(cx + radius)} ${formatNumber(cy)} c`,
    `${formatNumber(cx + radius)} ${formatNumber(cy - c)} ${formatNumber(cx + c)} ${formatNumber(cy - radius)} ${formatNumber(cx)} ${formatNumber(cy - radius)} c`,
    `${formatNumber(cx - c)} ${formatNumber(cy - radius)} ${formatNumber(cx - radius)} ${formatNumber(cy - c)} ${formatNumber(cx - radius)} ${formatNumber(cy)} c`,
    `${formatNumber(cx - radius)} ${formatNumber(cy + c)} ${formatNumber(cx - c)} ${formatNumber(cy + radius)} ${formatNumber(cx)} ${formatNumber(cy + radius)} c`,
  ].join("\n");
}
