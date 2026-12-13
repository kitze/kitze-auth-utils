import { describe, expect, it } from "vitest";

import {
  redactErrorText,
  sanitizedError,
  sanitizeUnknownError,
} from "./error-privacy";

describe("error reporting privacy", () => {
  it("redacts API credentials and OAuth values from error messages and stacks", () => {
    const error = new Error(
      "Failed zts_example-secret at /oauth?code=abc&state=xyz&email=user@example.com"
    );
    error.stack =
      "Error: Bearer secret-token at https://example.com/?token=private";
    const sanitized = sanitizedError(error);
    expect(sanitized.message).not.toContain("example-secret");
    expect(sanitized.message).not.toContain("abc");
    expect(sanitized.message).not.toContain("user@example.com");
    expect(sanitized.stack).not.toContain("secret-token");
    expect(sanitized.stack).not.toContain("private");
    expect(error.stack).toContain("secret-token");
  });

  it("removes database credentials, encoded authorization and named secret fields", () => {
    const error = new Error(
      'Socket closed: postgres://dbuser:dbpassword@db.example:5432/gifs Basic abcd+/== {"clientSecret":"oauthsecret"} refresh_token=refreshvalue person@example.com'
    );
    const sanitized = sanitizedError(error);
    for (const secret of [
      "dbuser",
      "dbpassword",
      "abcd+/==",
      "oauthsecret",
      "refreshvalue",
      "person@example.com",
    ]) {
      expect(sanitized.message).not.toContain(secret);
    }
    expect(sanitized.message).toContain("Socket closed");
    expect(sanitized.message).toContain("postgres://[redacted]@db.example:5432/gifs");
  });

  it("redacts common provider key prefixes without false positives on normal words", () => {
    const text =
      "Keys: sk_live_12345 phx_abc123 polar_oat_999 ghp_ghsecret plunk_abc123 re_1234567890abcdef and redis://admin:pw@cache:6379. Normal word: re_run.";
    const redacted = redactErrorText(text);
    for (const secret of [
      "sk_live_12345",
      "phx_abc123",
      "polar_oat_999",
      "ghp_ghsecret",
      "plunk_abc123",
      "re_1234567890abcdef",
      "admin:pw",
    ]) {
      expect(redacted).not.toContain(secret);
    }
    expect(redacted).toContain("Normal word: re_run.");
  });

  it("supports custom extraPrefixes, extraPatterns, nested causes, and unknown errors", () => {
    const rootCause = new Error("Upstream key custom_secret123 failed");
    const outer = new Error("Auth failed for alice@example.com", {
      cause: rootCause,
    });
    const clean = sanitizedError(outer, {
      extraPatterns: [/INTERNAL-[0-9]+/],
      extraPrefixes: ["custom_"],
    });

    expect(clean.message).not.toContain("alice@example.com");
    expect((clean.cause as Error).message).not.toContain("custom_secret123");

    expect(
      redactErrorText("Ref INTERNAL-4242", { extraPatterns: [/INTERNAL-[0-9]+/] })
    ).toBe("Ref [redacted]");

    const fromString = sanitizeUnknownError("Token sk_test_abc leaked");
    expect(fromString.message).not.toContain("sk_test_abc");
  });

  it("handles self-referencing, mutually circular, and deeply nested error causes without overflowing the stack", () => {
    const selfRef = new Error("Self error for alice@example.com");
    selfRef.cause = selfRef;
    const cleanSelf = sanitizedError(selfRef);
    expect(cleanSelf.message).toBe("Self error for [redacted-email]");
    expect((cleanSelf.cause as Error).message).toBe("[Circular error cause]");

    const first = new Error("First error");
    const second = new Error("Second error", { cause: first });
    first.cause = second;
    const cleanCycle = sanitizedError(first);
    expect(cleanCycle.message).toBe("First error");
    expect((cleanCycle.cause as Error).message).toBe("Second error");
    expect(((cleanCycle.cause as Error).cause as Error).message).toBe(
      "[Circular error cause]"
    );

    let deep = new Error("Leaf");
    for (let index = 0; index < 1000; index += 1) {
      deep = new Error(`Level ${index}`, { cause: deep });
    }
    const cleanDeep = sanitizedError(deep);
    expect(cleanDeep).toBeInstanceOf(Error);
    let cursor: unknown = cleanDeep;
    let depth = 0;
    while (cursor instanceof Error && cursor.cause instanceof Error) {
      cursor = cursor.cause;
      depth += 1;
    }
    expect(depth).toBe(32);
    expect((cursor as Error).message).toBe("[Error cause depth exceeded]");
  });

  it("handles non-string, empty, and absent error stacks without throwing or fabricating frames", () => {
    const structuredStackError = new Error("Structured stack user@example.com");
    Object.defineProperty(structuredStackError, "stack", {
      configurable: true,
      value: [],
    });
    const cleanStructured = sanitizedError(structuredStackError);
    expect(cleanStructured).toBeInstanceOf(Error);
    expect(cleanStructured.message).toBe("Structured stack [redacted-email]");
    expect(cleanStructured.stack).toBeUndefined();

    const emptyStackError = new Error("Empty stack");
    emptyStackError.stack = "";
    const cleanEmpty = sanitizedError(emptyStackError);
    expect(cleanEmpty.stack).toBe("");

    const missingStackError = new Error("Missing stack");
    delete missingStackError.stack;
    const cleanMissing = sanitizedError(missingStackError);
    expect(cleanMissing.stack).toBeUndefined();
  });

  it("returns a fallback Error when sanitizeUnknownError receives unserializable values", () => {
    const nullProtoCircular = Object.create(null) as Record<string, unknown>;
    nullProtoCircular.self = nullProtoCircular;
    const fromCircular = sanitizeUnknownError(nullProtoCircular);
    expect(fromCircular).toBeInstanceOf(Error);
    expect(fromCircular.message).toBe("Unknown non-serializable error");

    const throwingObj = {
      toJSON() {
        throw new Error("toJSON failed");
      },
      toString() {
        throw new Error("toString failed");
      },
    };
    const fromThrowing = sanitizeUnknownError(throwingObj);
    expect(fromThrowing).toBeInstanceOf(Error);
    expect(fromThrowing.message).toBe("Unknown non-serializable error");
  });
});
