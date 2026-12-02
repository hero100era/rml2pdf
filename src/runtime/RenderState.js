/**
 * Encapsulates mutable render state that flows through the rendering pipeline.
 * Replaces the bare context object that was previously mutated by reference.
 *
 * Read-only document data (styles, colors, basePath) is set at construction.
 * Mutable state (page numbers, aliases, sequences) has explicit methods
 * but also supports direct property access for backward compatibility.
 */
export class RenderState {
  constructor(docData = {}) {
    // Read-only document data
    this.styles = docData.styles || {};
    this.tableStyles = docData.tableStyles || {};
    this.listStyles = docData.listStyles || {};
    this.boxStyles = docData.boxStyles || {};
    this.colors = docData.colors || {};
    this.basePath = docData.basePath || process.cwd();

    // Mutable state
    this.aliases = { ...docData.aliases };
    this.sequences = new Map();
    this.sequenceFormats = new Map();
    this.sequenceChains = new Map();
    this.pageNumber = 0;
    this.pageCount = null;
  }

  // ---- Page tracking ----

  setPageNumber(n) {
    this.pageNumber = n;
  }

  setPageCount(n) {
    this.pageCount = n;
  }

  // ---- Alias management ----

  getAlias(name, defaultValue = "", indexName = null) {
    const value = Object.hasOwn(this.aliases, name) ? this.aliases[name] : undefined;

    // Indexed alias lookup when alias stores a keyed object
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const resolvedIndexName =
        indexName ||
        (typeof defaultValue === "string" && Object.hasOwn(this.aliases, defaultValue)
          ? defaultValue
          : null);
      if (resolvedIndexName) {
        const indexValue = Object.hasOwn(this.aliases, resolvedIndexName)
          ? this.aliases[resolvedIndexName]
          : undefined;
        const key = indexValue !== undefined && indexValue !== null ? String(indexValue) : "";
        if (Object.hasOwn(value, key) && value[key] !== undefined && value[key] !== null) {
          return value[key];
        }
      }
      return defaultValue ?? "";
    }

    if (value !== undefined && value !== null) return value;
    return defaultValue ?? "";
  }

  setAlias(name, value) {
    this.aliases[name] = value;
  }

  // ---- Sequence management ----

  incrementSequence(id = "default") {
    const current = (this.sequences.get(id) || 0) + 1;
    this.sequences.set(id, current);
    this._applySequenceChain(id);
    return current;
  }

  resetSequence(id = "default") {
    this.sequences.set(id, 0);
  }

  hasSequence(id) {
    return this.sequences.has(id);
  }

  ensureSequence(id) {
    if (!this.sequences.has(id)) {
      this.sequences.set(id, 0);
    }
  }

  getSequenceFormat(id) {
    return this.sequenceFormats.get(id) || "1";
  }

  setSequenceFormat(id, format) {
    this.sequenceFormats.set(id, format || "1");
  }

  setSequenceChain(order) {
    if (!Array.isArray(order) || order.length === 0) return;
    for (let i = 0; i < order.length - 1; i++) {
      const current = order[i];
      const next = order[i + 1];
      if (!this.sequenceChains.has(current)) {
        this.sequenceChains.set(current, []);
      }
      this.sequenceChains.get(current).push(next);
    }
  }

  _applySequenceChain(seqId, visited = new Set()) {
    if (visited.has(seqId)) return;
    visited.add(seqId);
    const dependents = this.sequenceChains.get(seqId) || [];
    for (const dependentId of dependents) {
      this.sequences.set(dependentId, 0);
      this._applySequenceChain(dependentId, visited);
    }
  }
}
