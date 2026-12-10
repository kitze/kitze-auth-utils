import { describe, expect, it } from "vitest";

import {
  DEFAULT_POST_AUTH_REDIRECT,
  isSafePostAuthRedirect,
  postAuthRedirect,
  sanitizePostAuthRedirect,
} from "./post-auth-redirect";

describe("postAuthRedirect & sanitizePostAuthRedirect", () => {
  it("defaults to /app", () => {
    expect(postAuthRedirect("")).toBe(DEFAULT_POST_AUTH_REDIRECT);
    expect(sanitizePostAuthRedirect(undefined)).toBe("/app");
    expect(sanitizePostAuthRedirect(null, { fallback: "/dashboard" })).toBe(
      "/dashboard"
    );
  });

  it("keeps same-origin paths with their query", () => {
    const next = "/api/mobile/v1/auth/authorize?state=abc&code_challenge=x";
    expect(postAuthRedirect(`?next=${encodeURIComponent(next)}`)).toBe(next);
    expect(sanitizePostAuthRedirect(next)).toBe(next);
    expect(isSafePostAuthRedirect(next)).toBe(true);
  });

  it.each([
    "https://evil.example/steal",
    "http://evil.example/steal",
    "//evil.example/steal",
    "///evil.example/steal",
    "/..//evil.com",
    "/.//evil.com",
    "/%2e%2e//evil.com",
    "/%2E%2E//evil.com",
    "/a/..//evil.com",
    "/\\evil.com",
    "/\\evil.example",
    "\\evil.example",
    "data:text/html,hi",
    "javascript:alert(1)",
    "app",
    "/app\r\nSet-Cookie: a=b",
    "/app\u0000evil",
    " /app",
  ])("rejects unsafe redirect %s", (next) => {
    expect(postAuthRedirect(`?next=${encodeURIComponent(next)}`)).toBe("/app");
    expect(sanitizePostAuthRedirect(next)).toBe("/app");
    expect(isSafePostAuthRedirect(next)).toBe(false);
  });

  it("supports custom param, preserveHash, and disallowPaths", () => {
    expect(
      postAuthRedirect("?returnTo=%2Fsettings%3Ftab%3Dbilling%23plans", {
        param: "returnTo",
        preserveHash: true,
      })
    ).toBe("/settings?tab=billing#plans");

    expect(
      sanitizePostAuthRedirect("/signin?next=/app", {
        disallowPaths: ["/signin", "/signup"],
      })
    ).toBe("/app");

    expect(
      sanitizePostAuthRedirect("/signin/callback", {
        disallowPaths: ["/signin"],
      })
    ).toBe("/app");

    expect(
      sanitizePostAuthRedirect("/signin-help", {
        disallowPaths: ["/signin"],
      })
    ).toBe("/signin-help");
  });
});
