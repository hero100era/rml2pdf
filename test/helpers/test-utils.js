import { describe, test, it, beforeEach, afterEach, before, after } from "node:test";
import assert from "node:assert/strict";
import util from "node:util";

const ASYMMETRIC = Symbol("asymmetricMatcher");

function format(value) {
  return util.inspect(value, { depth: 4, colors: false });
}

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !(value instanceof RegExp) &&
    !(value instanceof Date) &&
    !Buffer.isBuffer(value)
  );
}

function matchesValue(actual, expected) {
  if (expected && typeof expected === "object" && typeof expected[ASYMMETRIC] === "function") {
    return expected[ASYMMETRIC](actual);
  }
  if (Object.is(actual, expected)) return true;
  if (actual === null || expected === null) return false;
  if (typeof actual !== "object" || typeof expected !== "object") return false;

  if (expected instanceof RegExp || actual instanceof RegExp) {
    return (
      actual instanceof RegExp &&
      expected instanceof RegExp &&
      actual.source === expected.source &&
      actual.flags === expected.flags
    );
  }

  if (Buffer.isBuffer(expected) || Buffer.isBuffer(actual)) {
    return Buffer.isBuffer(actual) && Buffer.isBuffer(expected) && actual.equals(expected);
  }

  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((item, idx) => matchesValue(actual[idx], item))
    );
  }
  if (Array.isArray(actual)) return false;

  const actualKeys = Object.keys(actual);
  const expectedKeys = Object.keys(expected);
  if (actualKeys.length !== expectedKeys.length) return false;

  return expectedKeys.every(
    (key) => Object.hasOwn(actual, key) && matchesValue(actual[key], expected[key]),
  );
}

function matchesObjectPartial(actual, expected) {
  if (expected && typeof expected === "object" && typeof expected[ASYMMETRIC] === "function") {
    return expected[ASYMMETRIC](actual);
  }
  if (actual === null || typeof actual !== "object") return false;

  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((item, idx) => matchesObjectPartial(actual[idx], item))
    );
  }

  return Object.entries(expected).every(([key, value]) => {
    if (!Object.hasOwn(actual, key)) return false;
    if (
      value &&
      typeof value === "object" &&
      !value[ASYMMETRIC] &&
      (isPlainObject(value) || Array.isArray(value))
    ) {
      return matchesObjectPartial(actual[key], value);
    }
    return matchesValue(actual[key], value);
  });
}

function matchesError(error, expected) {
  if (expected === undefined) return true;
  const message = error?.message ?? String(error);
  if (typeof expected === "string") return message.includes(expected);
  if (expected instanceof RegExp) return expected.test(message);
  if (typeof expected === "function") return error instanceof expected;
  return false;
}

function createMatchers(actual, isNot = false) {
  const check = (pass, message) => {
    if (isNot ? pass : !pass) {
      assert.fail(message);
    }
  };

  const matchers = {
    toBe(expected) {
      check(
        Object.is(actual, expected),
        `Expected ${format(actual)} ${isNot ? "not " : ""}to be ${format(expected)}`,
      );
    },
    toEqual(expected) {
      check(
        matchesValue(actual, expected),
        `Expected ${format(actual)} ${isNot ? "not " : ""}to equal ${format(expected)}`,
      );
    },
    toMatchObject(expected) {
      check(
        matchesObjectPartial(actual, expected),
        `Expected ${format(actual)} ${isNot ? "not " : ""}to match object ${format(expected)}`,
      );
    },
    toBeCloseTo(expected, numDigits = 2) {
      const pass =
        typeof actual === "number" && Math.abs(actual - expected) < Math.pow(10, -numDigits) / 2;
      check(
        pass,
        `Expected ${format(actual)} ${isNot ? "not " : ""}to be close to ${expected} (precision ${numDigits})`,
      );
    },
    toBeDefined() {
      check(actual !== undefined, `Expected value ${isNot ? "not " : ""}to be defined`);
    },
    toBeUndefined() {
      check(
        actual === undefined,
        `Expected ${format(actual)} ${isNot ? "not " : ""}to be undefined`,
      );
    },
    toBeNull() {
      check(actual === null, `Expected ${format(actual)} ${isNot ? "not " : ""}to be null`);
    },
    toBeTruthy() {
      check(Boolean(actual), `Expected ${format(actual)} ${isNot ? "not " : ""}to be truthy`);
    },
    toBeFalsy() {
      check(!actual, `Expected ${format(actual)} ${isNot ? "not " : ""}to be falsy`);
    },
    toBeInstanceOf(cls) {
      check(
        actual instanceof cls,
        `Expected ${format(actual)} ${isNot ? "not " : ""}to be instance of ${cls?.name}`,
      );
    },
    toBeGreaterThan(expected) {
      check(actual > expected, `Expected ${actual} ${isNot ? "not " : ""}to be > ${expected}`);
    },
    toBeGreaterThanOrEqual(expected) {
      check(actual >= expected, `Expected ${actual} ${isNot ? "not " : ""}to be >= ${expected}`);
    },
    toBeLessThan(expected) {
      check(actual < expected, `Expected ${actual} ${isNot ? "not " : ""}to be < ${expected}`);
    },
    toBeLessThanOrEqual(expected) {
      check(actual <= expected, `Expected ${actual} ${isNot ? "not " : ""}to be <= ${expected}`);
    },
    toContain(expected) {
      let pass = false;
      if (typeof actual === "string") {
        pass = actual.includes(expected);
      } else if (Array.isArray(actual)) {
        pass = actual.some((item) => matchesValue(item, expected));
      } else if (actual instanceof Set) {
        pass = actual.has(expected);
      }
      check(
        pass,
        `Expected ${format(actual)} ${isNot ? "not " : ""}to contain ${format(expected)}`,
      );
    },
    toHaveLength(expected) {
      const len = actual?.length;
      check(len === expected, `Expected length ${len} ${isNot ? "not " : ""}to be ${expected}`);
    },
    toHaveProperty(keyPath, expectedValue) {
      const parts = Array.isArray(keyPath) ? keyPath : String(keyPath).split(".");
      let current = actual;
      let exists = true;
      for (const part of parts) {
        if (current === null || current === undefined || !(part in Object(current))) {
          exists = false;
          break;
        }
        current = current[part];
      }
      const pass = arguments.length >= 2 ? exists && matchesValue(current, expectedValue) : exists;
      check(
        pass,
        `Expected ${format(actual)} ${isNot ? "not " : ""}to have property ${format(keyPath)}`,
      );
    },
    toMatch(expected) {
      const pass =
        expected instanceof RegExp
          ? expected.test(String(actual))
          : String(actual).includes(String(expected));
      check(pass, `Expected ${format(actual)} ${isNot ? "not " : ""}to match ${format(expected)}`);
    },
    toThrow(expected) {
      let threw = false;
      let error;
      try {
        actual();
      } catch (err) {
        threw = true;
        error = err;
      }
      const pass = threw && matchesError(error, expected);
      check(pass, `Expected function ${isNot ? "not " : ""}to throw ${format(expected)}`);
    },
    toHaveBeenCalled() {
      const count = actual?.mock?.calls?.length ?? 0;
      check(count > 0, `Expected mock ${isNot ? "not " : ""}to have been called`);
    },
    toHaveBeenCalledTimes(expected) {
      const count = actual?.mock?.calls?.length ?? 0;
      check(
        count === expected,
        `Expected mock ${isNot ? "not " : ""}to be called ${expected} times, got ${count}`,
      );
    },
    toHaveBeenCalledWith(...expectedArgs) {
      const calls = actual?.mock?.calls ?? [];
      const pass = calls.some(
        (args) =>
          args.length === expectedArgs.length &&
          expectedArgs.every((exp, idx) => matchesValue(args[idx], exp)),
      );
      check(
        pass,
        `Expected mock ${isNot ? "not " : ""}to have been called with ${format(expectedArgs)}; received calls: ${format(calls)}`,
      );
    },
  };

  if (!isNot) {
    Object.defineProperty(matchers, "not", {
      get() {
        return createMatchers(actual, true);
      },
    });
    Object.defineProperty(matchers, "rejects", {
      get() {
        return {
          async toThrow(expected) {
            let threw = false;
            let error;
            try {
              await actual;
            } catch (err) {
              threw = true;
              error = err;
            }
            if (!threw || !matchesError(error, expected)) {
              assert.fail(
                `Expected promise to reject with ${format(expected)}, got ${threw ? format(error) : "resolved"}`,
              );
            }
          },
        };
      },
    });
  }

  return matchers;
}

export function expect(actual) {
  return createMatchers(actual, false);
}

expect.any = (Constructor) => ({
  [ASYMMETRIC](actual) {
    if (Constructor === Number) return typeof actual === "number" || actual instanceof Number;
    if (Constructor === String) return typeof actual === "string" || actual instanceof String;
    if (Constructor === Boolean) return typeof actual === "boolean" || actual instanceof Boolean;
    if (Constructor === Function) return typeof actual === "function";
    if (Constructor === Object) return actual !== null && typeof actual === "object";
    return actual instanceof Constructor;
  },
});

expect.stringContaining = (substring) => ({
  [ASYMMETRIC](actual) {
    return typeof actual === "string" && actual.includes(substring);
  },
});

expect.objectContaining = (subset) => ({
  [ASYMMETRIC](actual) {
    return matchesObjectPartial(actual, subset);
  },
});

expect.arrayContaining = (items) => ({
  [ASYMMETRIC](actual) {
    return (
      Array.isArray(actual) &&
      items.every((expectedItem) =>
        actual.some((actualItem) => matchesValue(actualItem, expectedItem)),
      )
    );
  },
});

function createMockFn(implementation = () => undefined, onRestore = () => {}) {
  let currentImpl = implementation;

  function mockFn(...args) {
    mockFn.mock.calls.push(args);
    return currentImpl.apply(this, args);
  }

  mockFn.mock = { calls: [] };
  mockFn.mockImplementation = (fn) => {
    currentImpl = fn;
    return mockFn;
  };
  mockFn.mockReturnValue = (value) => {
    currentImpl = () => value;
    return mockFn;
  };
  mockFn.mockResolvedValue = (value) => {
    currentImpl = async () => value;
    return mockFn;
  };
  mockFn.mockRestore = () => {
    onRestore();
  };

  return mockFn;
}

export const jest = {
  fn(implementation) {
    return createMockFn(implementation);
  },
  spyOn(target, methodName) {
    const hadOwn = Object.hasOwn(target, methodName);
    const original = target[methodName];
    const spy = createMockFn(
      function (...args) {
        return original.apply(this, args);
      },
      () => {
        if (hadOwn) {
          target[methodName] = original;
        } else {
          delete target[methodName];
        }
      },
    );
    target[methodName] = spy;
    return spy;
  },
};

export { describe, test, it, beforeEach, afterEach, before as beforeAll, after as afterAll };
