export const AUTH_ERROR_CODES = {
  ACCOUNT_NOT_FOUND: "ACCOUNT_NOT_FOUND",
  BANNED_USER: "BANNED_USER",
  CREDENTIAL_ACCOUNT_NOT_FOUND: "CREDENTIAL_ACCOUNT_NOT_FOUND",
  EMAIL_CAN_NOT_BE_UPDATED: "EMAIL_CAN_NOT_BE_UPDATED",
  EMAIL_NOT_VERIFIED: "EMAIL_NOT_VERIFIED",
  FAILED_TO_CREATE_SESSION: "FAILED_TO_CREATE_SESSION",
  FAILED_TO_CREATE_USER: "FAILED_TO_CREATE_USER",
  FAILED_TO_GET_SESSION: "FAILED_TO_GET_SESSION",
  FAILED_TO_GET_USER_INFO: "FAILED_TO_GET_USER_INFO",
  FAILED_TO_UNLINK_LAST_ACCOUNT: "FAILED_TO_UNLINK_LAST_ACCOUNT",
  FAILED_TO_UPDATE_USER: "FAILED_TO_UPDATE_USER",
  ID_TOKEN_NOT_SUPPORTED: "ID_TOKEN_NOT_SUPPORTED",
  INVALID_EMAIL: "INVALID_EMAIL",
  INVALID_EMAIL_OR_PASSWORD: "INVALID_EMAIL_OR_PASSWORD",
  INVALID_PASSWORD: "INVALID_PASSWORD",
  INVALID_TOKEN: "INVALID_TOKEN",
  PASSWORD_TOO_LONG: "PASSWORD_TOO_LONG",
  PASSWORD_TOO_SHORT: "PASSWORD_TOO_SHORT",
  PROVIDER_NOT_FOUND: "PROVIDER_NOT_FOUND",
  SESSION_EXPIRED: "SESSION_EXPIRED",
  SOCIAL_ACCOUNT_ALREADY_LINKED: "SOCIAL_ACCOUNT_ALREADY_LINKED",
  TOO_MANY_REQUESTS: "TOO_MANY_REQUESTS",
  USER_ALREADY_EXISTS: "USER_ALREADY_EXISTS",
  USER_EMAIL_NOT_FOUND: "USER_EMAIL_NOT_FOUND",
  USER_NOT_FOUND: "USER_NOT_FOUND",
} as const;

export type AuthErrorCode = keyof typeof AUTH_ERROR_CODES;

export const AUTH_ERROR_MESSAGES: Record<AuthErrorCode, string> = {
  // Authentication errors
  [AUTH_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD]: "Invalid email or password",
  [AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED]:
    "Please verify your email before signing in",
  [AUTH_ERROR_CODES.INVALID_PASSWORD]: "Invalid password",
  [AUTH_ERROR_CODES.INVALID_EMAIL]: "Invalid email address",
  [AUTH_ERROR_CODES.USER_NOT_FOUND]: "User not found",
  [AUTH_ERROR_CODES.SESSION_EXPIRED]:
    "Your session has expired, please sign in again",
  [AUTH_ERROR_CODES.BANNED_USER]:
    "Your account has been suspended. Please contact support.",
  [AUTH_ERROR_CODES.TOO_MANY_REQUESTS]:
    "Too many attempts. Please wait a moment and try again.",

  // Registration errors
  [AUTH_ERROR_CODES.USER_ALREADY_EXISTS]:
    "A user with this email already exists",
  [AUTH_ERROR_CODES.PASSWORD_TOO_SHORT]: "The password is too short",
  [AUTH_ERROR_CODES.PASSWORD_TOO_LONG]: "The password is too long",

  // Account management errors
  [AUTH_ERROR_CODES.EMAIL_CAN_NOT_BE_UPDATED]: "This email cannot be updated",
  [AUTH_ERROR_CODES.ACCOUNT_NOT_FOUND]: "Account not found",
  [AUTH_ERROR_CODES.CREDENTIAL_ACCOUNT_NOT_FOUND]:
    "Credential account not found",

  // Social login errors
  [AUTH_ERROR_CODES.SOCIAL_ACCOUNT_ALREADY_LINKED]:
    "This social account is already linked",
  [AUTH_ERROR_CODES.PROVIDER_NOT_FOUND]: "Authentication provider not found",
  [AUTH_ERROR_CODES.FAILED_TO_UNLINK_LAST_ACCOUNT]:
    "Cannot unlink your last login method",

  // Token errors
  [AUTH_ERROR_CODES.INVALID_TOKEN]: "Invalid or expired token",
  [AUTH_ERROR_CODES.ID_TOKEN_NOT_SUPPORTED]: "ID token not supported",

  // System errors
  [AUTH_ERROR_CODES.FAILED_TO_CREATE_USER]: "Failed to create user account",
  [AUTH_ERROR_CODES.FAILED_TO_CREATE_SESSION]: "Failed to create login session",
  [AUTH_ERROR_CODES.FAILED_TO_UPDATE_USER]: "Failed to update user information",
  [AUTH_ERROR_CODES.FAILED_TO_GET_SESSION]: "Failed to retrieve session",
  [AUTH_ERROR_CODES.FAILED_TO_GET_USER_INFO]:
    "Failed to retrieve user information",
  [AUTH_ERROR_CODES.USER_EMAIL_NOT_FOUND]: "Email address not found",
};

/** Alias of `AUTH_ERROR_MESSAGES` for drop-in ZTS compatibility. */
export const errorMessages = AUTH_ERROR_MESSAGES;

export const isAuthErrorCode = (errorCode: string): errorCode is AuthErrorCode =>
  Object.prototype.hasOwnProperty.call(AUTH_ERROR_MESSAGES, errorCode);

export interface AuthErrorObjectLike {
  code?: unknown;
  message?: unknown;
}

export interface AuthErrorContextLike {
  error?: AuthErrorObjectLike | null;
}

export type AuthErrorInput =
  | string
  | AuthErrorContextLike
  | AuthErrorObjectLike
  | Error;

export interface ResolvedAuthErrorMessage {
  code: string;
  description: string;
  title: string;
}

export interface ResolveAuthErrorOptions {
  /** Custom or localized overrides keyed by auth error code. */
  customMessages?: Readonly<Record<string, string>>;
  /** Description used when the input carries no detail message (default: `"Something went wrong"`). */
  fallbackDescription?: string;
  /** Code/title used when no error code can be extracted (default: `"Unknown error"`). */
  fallbackTitle?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const readString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value : undefined;

const readCode = (value: unknown): string | undefined =>
  typeof value === "string" ? value.trim() || undefined : undefined;

/**
 * Translates an auth error code to a user-friendly string, checking optional
 * `customMessages` first, then `AUTH_ERROR_MESSAGES`, and falling back to the raw code.
 */
export const translateAuthErrorCode = (
  code: string,
  customMessages?: Readonly<Record<string, string>>
): string => {
  const custom = customMessages?.[code];
  if (custom !== undefined) {
    return custom;
  }
  return isAuthErrorCode(code) ? AUTH_ERROR_MESSAGES[code] : code;
};

/**
 * Extracts and maps an auth error string, Better Auth `ErrorContext`, API error
 * envelope `{ error: { code, message } }`, or `Error` into `{ code, title, description }`.
 */
export const resolveAuthErrorMessage = (
  input: AuthErrorInput | unknown,
  options: ResolveAuthErrorOptions = {}
): ResolvedAuthErrorMessage => {
  const fallbackTitle = options.fallbackTitle ?? "Unknown error";
  const fallbackDescription =
    options.fallbackDescription ?? "Something went wrong";

  let code: string | undefined;
  let description: string | undefined;

  if (typeof input === "string") {
    code = readCode(input) ?? fallbackTitle;
  } else if (isRecord(input)) {
    // Support Better Auth ErrorContext `{ error: { code, message } }`
    const nested = isRecord(input.error) ? input.error : undefined;
    if (nested) {
      code = readCode(nested.code);
      description = readString(nested.message);
    }

    // Fallback to top-level `{ code, message }` (e.g. direct API error or Error subclass)
    if (!code) {
      code = readCode(input.code);
    }
    if (!description) {
      description = readString(input.message);
    }
  }

  const resolvedCode = code ?? fallbackTitle;
  const title = translateAuthErrorCode(resolvedCode, options.customMessages);

  return {
    code: resolvedCode,
    description: description ?? fallbackDescription,
    title,
  };
};

export type ShowErrorToast = (
  message: string,
  options: { description: string }
) => void;

/**
 * Wraps any toast function (e.g. `sonner`'s `toast.error`) to display translated
 * auth error messages without coupling `@kitze/auth-utils` to a UI library.
 */
export const createShowErrorMessage =
  (showToast: ShowErrorToast, options: ResolveAuthErrorOptions = {}) =>
  (errorCodeOrContext: AuthErrorInput | unknown): ResolvedAuthErrorMessage => {
    const resolved = resolveAuthErrorMessage(errorCodeOrContext, options);
    showToast(resolved.title, { description: resolved.description });
    return resolved;
  };
