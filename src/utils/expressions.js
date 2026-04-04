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
        this.functions = new Map();

        // Register built-in functions
        this.registerBuiltins();
    }

    /**
     * Register built-in functions
     */
    registerBuiltins() {
        // Math functions
        this.functions.set("abs", Math.abs);
        this.functions.set("ceil", Math.ceil);
        this.functions.set("floor", Math.floor);
        this.functions.set("round", Math.round);
        this.functions.set("min", Math.min);
        this.functions.set("max", Math.max);
        this.functions.set("pow", Math.pow);
        this.functions.set("sqrt", Math.sqrt);

        // String functions
        this.functions.set("upper", (s) => String(s).toUpperCase());
        this.functions.set("lower", (s) => String(s).toLowerCase());
        this.functions.set("trim", (s) => String(s).trim());
        this.functions.set("len", (s) => String(s).length);
        // Use slice instead of deprecated substr
        this.functions.set("substr", (s, start, len) =>
            len !== undefined
                ? String(s).slice(start, start + len)
                : String(s).slice(start),
        );

        // Date functions
        this.functions.set("now", () => new Date());
        this.functions.set("today", () => {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        });
        this.functions.set("formatDate", (date, format) =>
            this.formatDate(date, format),
        );

        // Formatting functions
        this.functions.set("formatNumber", (num, decimals = 2) => {
            return Number(num).toFixed(decimals);
        });
        this.functions.set(
            "formatCurrency",
            (num, symbol = "$", decimals = 2) => {
                return (
                    symbol +
                    Number(num)
                        .toFixed(decimals)
                        .replace(/\B(?=(\d{3})+(?!\d))/g, ",")
                );
            },
        );
        this.functions.set("formatPercent", (num, decimals = 1) => {
            return (Number(num) * 100).toFixed(decimals) + "%";
        });
    }

    /**
     * Register a custom function
     * @param {string} name - Function name
     * @param {Function} fn - Function implementation
     */
    registerFunction(name, fn) {
        this.functions.set(name, fn);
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
                this.diagnostics.warn(
                    "Expression evaluation error:",
                    e.message,
                );
            } else {
                console.warn("Expression evaluation error:", e.message);
            }
            return expr;
        }
    }

    setDiagnostics(diagnostics = null) {
        this.diagnostics = diagnostics;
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

        // Replace {{variable}} syntax
        let result = text.replace(/\{\{(\w+)\}\}/g, (match, name) => {
            return allVars[name] !== undefined ? String(allVars[name]) : match;
        });

        // Replace %(variable)s Python-style syntax
        result = result.replace(/%\((\w+)\)s/g, (match, name) => {
            return allVars[name] !== undefined ? String(allVars[name]) : match;
        });

        // Replace ${variable} syntax
        result = result.replace(/\$\{(\w+)\}/g, (match, name) => {
            return allVars[name] !== undefined ? String(allVars[name]) : match;
        });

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
                    .match(/\d+(\.\d+)?|[+\-*/()]|\s+/g)
                    ?.map((t) => t.trim())
                    .filter((t) => t.length > 0) || [];

            if (tokens.length === 0) return NaN;

            let pos = 0;

            const parseExpression = () => {
                let val = parseTerm();
                while (
                    pos < tokens.length &&
                    (tokens[pos] === "+" || tokens[pos] === "-")
                ) {
                    const op = tokens[pos++];
                    const right = parseTerm();
                    if (op === "+") val += right;
                    else val -= right;
                }
                return val;
            };

            const parseTerm = () => {
                let val = parseFactor();
                while (
                    pos < tokens.length &&
                    (tokens[pos] === "*" || tokens[pos] === "/")
                ) {
                    const op = tokens[pos++];
                    const right = parseFactor();
                    if (op === "*") val *= right;
                    else val /= right;
                }
                return val;
            };

            const parseFactor = () => {
                if (pos >= tokens.length) return 0;
                const token = tokens[pos++];
                if (token === "(") {
                    const val = parseExpression();
                    if (pos < tokens.length && tokens[pos] === ")") pos++;
                    return val;
                }
                if (token === "-") return -parseFactor();
                return parseFloat(token);
            };

            const result = parseExpression();
            return isNaN(result) ? NaN : result;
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

        let result = format;
        for (const [token, value] of Object.entries(tokens)) {
            result = result.replace(new RegExp(token, "g"), String(value));
        }

        return result;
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

        // Handle common comparisons
        const comparisons = [
            { pattern: /(.+?)\s*==\s*(.+)/, fn: (a, b) => a == b },
            { pattern: /(.+?)\s*!=\s*(.+)/, fn: (a, b) => a != b },
            {
                pattern: /(.+?)\s*>=\s*(.+)/,
                fn: (a, b) => parseFloat(a) >= parseFloat(b),
            },
            {
                pattern: /(.+?)\s*<=\s*(.+)/,
                fn: (a, b) => parseFloat(a) <= parseFloat(b),
            },
            {
                pattern: /(.+?)\s*>\s*(.+)/,
                fn: (a, b) => parseFloat(a) > parseFloat(b),
            },
            {
                pattern: /(.+?)\s*<\s*(.+)/,
                fn: (a, b) => parseFloat(a) < parseFloat(b),
            },
        ];

        for (const { pattern, fn } of comparisons) {
            const match = substituted.match(pattern);
            if (match) {
                return fn(match[1].trim(), match[2].trim());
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
