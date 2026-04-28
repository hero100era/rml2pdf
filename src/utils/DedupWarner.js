/**
 * Shared utility for "warn once per key" — deduplicates diagnostic warnings
 * so each distinct issue is reported only once per session.
 */
export class DedupWarner {
    constructor(diagnostics) {
        this._seen = new Set();
        this._diagnostics = diagnostics;
    }

    warn(key, message) {
        if (this._seen.has(key)) return;
        this._seen.add(key);
        if (this._diagnostics?.warn) {
            this._diagnostics.warn(message);
        } else {
            console.warn(message);
        }
    }
}
