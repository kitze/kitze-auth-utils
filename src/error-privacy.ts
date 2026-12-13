export interface RedactErrorOptions {
  /** Additional regular expressions whose matches should be replaced with `[redacted]`. */
  extraPatterns?: readonly RegExp[];
  /** Additional token prefixes (e.g. `["myapp_"]`) whose values should be redacted. */
  extraPrefixes?: readonly string[];
}

const escapeRegExp = (value: string): string =>
  value.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");

const DEFAULT_TOKEN_PATTERN =
  /(?:zts_|sk_(?:live_|test_)?|sk-(?:proj-|ant-|live-|test-)[a-zA-Z0-9_.-]*|phx_|phc_|polar_oat_|ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|plunk_|xox[baprs]-|re_[a-zA-Z0-9]{12,})[a-zA-Z0-9_.-]*/gu;

const AUTH_HEADER_PATTERN = /\b(?:Bearer|Basic)\s+[a-zA-Z0-9+/_=.-]+/giu;

const URL_CREDENTIALS_PATTERN =
  /(?<scheme>https?|postgres(?:ql)?|mysql|rediss?|mongodb(?:\+srv)?|amqps?):\/\/[^\s/@]+:[^\s/@]+@/giu;

const NAMED_SECRET_FIELD_PATTERN =
  /(?<field>\b(?:code|state|access_token|refresh_token|id_token|token|key|api_key|apiKey|secret|client_secret|clientSecret|password|passwd|email|authorization)["']?\s*[:=]\s*["']?)[^&\s"',}]+/giu;

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gu;

/**
 * Scrubs API keys (`zts_`, `sk_`, `phx_`, `polar_oat_`, `ghp_`, `gho_`, `plunk_`, `re_`, etc.),
 * `Bearer`/`Basic` auth headers, database/HTTP URL credentials, sensitive named fields
 * (`code`, `state`, `token`, `password`, `clientSecret`, etc.), and email addresses from text.
 */
export const redactErrorText = (
  text: string,
  options: RedactErrorOptions = {}
): string => {
  let redacted = text
    .replaceAll(DEFAULT_TOKEN_PATTERN, "[redacted]")
    .replaceAll(AUTH_HEADER_PATTERN, "[redacted]")
    .replaceAll(URL_CREDENTIALS_PATTERN, "$<scheme>://[redacted]@")
    .replaceAll(NAMED_SECRET_FIELD_PATTERN, "$<field>[redacted]")
    .replaceAll(EMAIL_PATTERN, "[redacted-email]");

  if (options.extraPrefixes && options.extraPrefixes.length > 0) {
    const escaped = options.extraPrefixes
      .map((prefix) => prefix.trim())
      .filter((prefix) => prefix.length > 0)
      .map(escapeRegExp);
    if (escaped.length > 0) {
      const customPrefixRegex = new RegExp(
        `(?:${escaped.join("|")})[a-zA-Z0-9_.-]+`,
        "gu"
      );
      redacted = redacted.replaceAll(customPrefixRegex, "[redacted]");
    }
  }

  if (options.extraPatterns) {
    for (const pattern of options.extraPatterns) {
      const globalPattern = pattern.flags.includes("g")
        ? pattern
        : new RegExp(pattern.source, `${pattern.flags}g`);
      redacted = redacted.replaceAll(globalPattern, "[redacted]");
    }
  }

  return redacted;
};

const MAX_ERROR_CAUSE_DEPTH = 32;

const sanitizeErrorInternal = (
  error: Error,
  options: RedactErrorOptions,
  seen: WeakSet<Error>,
  depth: number
): Error => {
  if (seen.has(error)) {
    return new Error("[Circular error cause]");
  }
  if (depth >= MAX_ERROR_CAUSE_DEPTH) {
    return new Error("[Error cause depth exceeded]");
  }

  seen.add(error);

  const cause = error.cause;
  const sanitizedCause =
    cause instanceof Error
      ? sanitizeErrorInternal(cause, options, seen, depth + 1)
      : typeof cause === "string"
        ? redactErrorText(cause, options)
        : undefined;

  const sanitized = new Error(
    redactErrorText(error.message, options),
    sanitizedCause !== undefined ? { cause: sanitizedCause } : undefined
  );
  sanitized.name = error.name;

  const stack: unknown = error.stack;
  if (typeof stack === "string") {
    sanitized.stack = redactErrorText(stack, options);
  } else {
    delete sanitized.stack;
  }

  return sanitized;
};

/**
 * Returns a non-mutating clone of an `Error` with `message`, `stack`, and nested
 * `cause` errors scrubbed via `redactErrorText`.
 */
export const sanitizedError = (
  error: Error,
  options: RedactErrorOptions = {}
): Error => sanitizeErrorInternal(error, options, new WeakSet(), 0);

/**
 * Converts any unknown thrown value into a sanitized `Error`.
 */
export const sanitizeUnknownError = (
  error: unknown,
  options: RedactErrorOptions = {}
): Error => {
  if (error instanceof Error) {
    return sanitizedError(error, options);
  }
  if (typeof error === "string") {
    return new Error(redactErrorText(error, options));
  }

  let text: string;
  try {
    text = JSON.stringify(error) ?? String(error);
  } catch {
    try {
      text = String(error);
    } catch {
      text = "Unknown non-serializable error";
    }
  }

  return new Error(redactErrorText(text, options));
};
