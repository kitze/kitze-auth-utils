const PARSE_ORIGIN = "https://redirect.invalid";

export const DEFAULT_POST_AUTH_REDIRECT = "/app";

// Reject ASCII C0 control characters (0x00-0x1F) and DEL (0x7F)
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/u;

export interface SanitizePostAuthRedirectOptions {
  /** Path prefixes that should be rejected (e.g. `["/signin", "/signup"]` to prevent loops). */
  disallowPaths?: readonly string[];
  /** Fallback path returned when the candidate is missing or unsafe (default: `"/app"`). */
  fallback?: string;
  /** Whether to retain URL `#hash` fragments on safe redirects (default: `false`). */
  preserveHash?: boolean;
}

export interface PostAuthRedirectOptions extends SanitizePostAuthRedirectOptions {
  /** Query parameter name containing the redirect target (default: `"next"`). */
  param?: string;
}

const matchesDisallowedPath = (
  pathname: string,
  disallowPaths: readonly string[] | undefined
): boolean => {
  if (!disallowPaths || disallowPaths.length === 0) {
    return false;
  }
  return disallowPaths.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
};

/**
 * Validates and normalizes a post-authentication redirect path so it can never become
 * an open redirect. Rejects absolute URLs, protocol-relative (`//`) paths, backslashes,
 * ASCII control characters, non-root-relative paths, and any URL resolving off-origin.
 */
export const sanitizePostAuthRedirect = (
  candidate: string | null | undefined,
  options: SanitizePostAuthRedirectOptions = {}
): string => {
  const fallback = options.fallback ?? DEFAULT_POST_AUTH_REDIRECT;
  if (!candidate) {
    return fallback;
  }

  if (
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.includes("\\") ||
    CONTROL_CHAR_PATTERN.test(candidate)
  ) {
    return fallback;
  }

  try {
    const url = new URL(candidate, PARSE_ORIGIN);
    if (
      url.origin !== PARSE_ORIGIN ||
      !url.pathname.startsWith("/") ||
      url.pathname.startsWith("//")
    ) {
      return fallback;
    }
    if (matchesDisallowedPath(url.pathname, options.disallowPaths)) {
      return fallback;
    }
    const hash = options.preserveHash ? url.hash : "";
    const out = `${url.pathname}${url.search}${hash}`;
    if (!out.startsWith("/") || out.startsWith("//")) {
      return fallback;
    }
    const reparsed = new URL(out, PARSE_ORIGIN);
    if (
      reparsed.origin !== PARSE_ORIGIN ||
      !reparsed.pathname.startsWith("/") ||
      reparsed.pathname.startsWith("//")
    ) {
      return fallback;
    }
    return out;
  } catch {
    return fallback;
  }
};

/**
 * Returns `true` when `candidate` is a safe same-origin redirect path.
 */
export const isSafePostAuthRedirect = (
  candidate: string | null | undefined,
  options: Omit<SanitizePostAuthRedirectOptions, "fallback"> = {}
): boolean => {
  const sentinel = "__UNSAFE_REDIRECT_SENTINEL__";
  return (
    sanitizePostAuthRedirect(candidate, { ...options, fallback: sentinel }) !==
    sentinel
  );
};

/**
 * Extracts and sanitizes the `next` (or custom) query parameter from a search string
 * or `URLSearchParams`, returning `/app` (or custom fallback) when missing or unsafe.
 */
export const postAuthRedirect = (
  search: string | URLSearchParams,
  options: PostAuthRedirectOptions = {}
): string => {
  const params =
    search instanceof URLSearchParams ? search : new URLSearchParams(search);
  const next = params.get(options.param ?? "next");
  return sanitizePostAuthRedirect(next, options);
};
