export class Diagnostics {
    constructor(options = {}) {
        this.debugEnabled = Boolean(options.debug);
        this.logger = options.logger || console;
    }

    debug(prefix, ...args) {
        if (!this.debugEnabled) {
            return;
        }
        this.logger.log(`[${prefix}]`, ...args);
    }

    warn(message, ...args) {
        this.logger.warn(message, ...args);
    }
}

export function getDiagnostics(options = {}) {
    return options.renderContext?.diagnostics || options.diagnostics || null;
}
