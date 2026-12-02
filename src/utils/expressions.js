/**
 * Expression evaluation for RML
 * Handles <evalString>, calculations, and variable substitution
 */

/**
 * Expression evaluator class
 */
export class ExpressionEvaluator {
  constructor(diagnostics = null) {
    this.diagnostics = diagnostics;
  }

  /**
   * Evaluate an expression
   * @param {string} expr - Expression to evaluate
   * @param {Object} context - Additional context variables
   * @returns {*}
   */
  evaluate(expr, context = {}) {
    if (!expr) return "";

    try {
      // Simple variable substitution first
      const result = this.substituteVariables(expr, context);

      // If it looks like a calculation, try to evaluate
      if (/^[\d\s+\-*/().]+$/.test(result)) {
        // Safe math evaluation
        return this.evaluateMath(result);
      }

      return result;
    } catch (e) {
      if (this.diagnostics?.warn) {
        this.diagnostics.warn("Expression evaluation error:", e.message);
      } else {
        console.warn("Expression evaluation error:", e.message);
      }
      return expr;
    }
  }

  /**
   * Substitute variables in text
   * @param {string} text - Text with placeholders
   * @param {Object} context - Additional context
   * @returns {string}
   */
  substituteVariables(text, context = {}) {
    if (!text) return "";

    // Combine context with stored variables (if any, though we aim for stateless now)
    const allVars = context;

    const lookup = (match, name) =>
      Object.hasOwn(allVars, name) && allVars[name] !== undefined ? String(allVars[name]) : match;

    // Replace {{variable}} syntax
    let result = text.replace(/\{\{(\w+)\}\}/g, lookup);

    // Replace %(variable)s Python-style syntax
    result = result.replace(/%\((\w+)\)s/g, lookup);

    // Replace ${variable} syntax
    result = result.replace(/\$\{(\w+)\}/g, lookup);

    return result;
  }

  /**
   * Safely evaluate a math expression using a recursive descent parser
   * @param {string} expr - Math expression
   * @returns {number}
   */
  evaluateMath(expr) {
    try {
      const tokens =
        expr
          .match(/(?:\d+\.?\d*|\.\d+)|[+\-*/()]|\s+/g)
          ?.map((t) => t.trim())
          .filter((t) => t.length > 0) || [];

      if (tokens.length === 0) return NaN;

      const MAX_DEPTH = 64;
      let pos = 0;

      const parseExpression = (depth) => {
        if (depth > MAX_DEPTH) throw new Error("Expression nesting too deep");
        let val = parseTerm(depth + 1);
        while (pos < tokens.length && (tokens[pos] === "+" || tokens[pos] === "-")) {
          const op = tokens[pos++];
          const right = parseTerm(depth + 1);
          if (op === "+") val += right;
          else val -= right;
        }
        return val;
      };

      const parseTerm = (depth) => {
        if (depth > MAX_DEPTH) throw new Error("Expression nesting too deep");
        let val = parseFactor(depth + 1);
        while (pos < tokens.length && (tokens[pos] === "*" || tokens[pos] === "/")) {
          const op = tokens[pos++];
          const right = parseFactor(depth + 1);
          if (op === "*") val *= right;
          else val /= right;
        }
        return val;
      };

      const parseFactor = (depth) => {
        if (depth > MAX_DEPTH) throw new Error("Expression nesting too deep");
        if (pos >= tokens.length) return NaN;
        const token = tokens[pos++];
        if (token === "(") {
          const val = parseExpression(depth + 1);
          if (pos >= tokens.length || tokens[pos] !== ")") return NaN;
          pos++;
          return val;
        }
        if (token === "-") return -parseFactor(depth + 1);
        if (token === "+") return +parseFactor(depth + 1);
        const parsed = parseFloat(token);
        return Number.isFinite(parsed) ? parsed : NaN;
      };

      const result = parseExpression(0);
      if (pos !== tokens.length || !Number.isFinite(result)) return NaN;
      return result;
    } catch {
      return NaN;
    }
  }

  /**
   * Format a date
   * @param {Date|string} date - Date to format
   * @param {string} format - Format string
   * @returns {string}
   */
  formatDate(date, format = "YYYY-MM-DD") {
    const d = date instanceof Date ? date : new Date(date);

    if (isNaN(d.getTime())) return String(date);

    const tokens = {
      YYYY: d.getFullYear(),
      YY: String(d.getFullYear()).slice(-2),
      MM: String(d.getMonth() + 1).padStart(2, "0"),
      M: d.getMonth() + 1,
      DD: String(d.getDate()).padStart(2, "0"),
      D: d.getDate(),
      HH: String(d.getHours()).padStart(2, "0"),
      H: d.getHours(),
      mm: String(d.getMinutes()).padStart(2, "0"),
      m: d.getMinutes(),
      ss: String(d.getSeconds()).padStart(2, "0"),
      s: d.getSeconds(),
    };

    return format.replace(/YYYY|YY|MM|M|DD|D|HH|H|mm|m|ss|s/g, (token) => String(tokens[token]));
  }

  /**
   * Process conditional expression
   * @param {string} condition - Condition to evaluate
   * @param {Object} context - Context variables
   * @returns {boolean}
   */
  evaluateCondition(condition, context = {}) {
    if (!condition) return true;

    // Combined context for substitution
    const allVars = context;

    // Simple condition parsing
    const substituted = this.substituteVariables(condition, allVars);

    // Handle common comparisons without backtracking regexes
    const comparisons = [
      { op: ">=", fn: (a, b) => parseFloat(a) >= parseFloat(b) },
      { op: "<=", fn: (a, b) => parseFloat(a) <= parseFloat(b) },
      { op: "==", fn: (a, b) => a == b },
      { op: "!=", fn: (a, b) => a != b },
      { op: ">", fn: (a, b) => parseFloat(a) > parseFloat(b) },
      { op: "<", fn: (a, b) => parseFloat(a) < parseFloat(b) },
    ];

    for (const { op, fn } of comparisons) {
      const idx = substituted.indexOf(op);
      if (idx > 0) {
        const left = substituted.slice(0, idx).trim();
        const right = substituted.slice(idx + op.length).trim();
        if (left && right) {
          return fn(left, right);
        }
      }
    }

    // Boolean-like values
    const lower = substituted.toLowerCase().trim();
    if (["true", "yes", "1"].includes(lower)) return true;
    if (["false", "no", "0", ""].includes(lower)) return false;

    return Boolean(substituted);
  }
}

// Singleton instance (now stateless regarding variables)
export const expressionEvaluator = new ExpressionEvaluator();
