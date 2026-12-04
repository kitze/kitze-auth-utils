export {
  appendVerificationEmailResendTimestamp,
  createVerificationEmailResendGuard,
  getRecentVerificationEmailResendTimestamps,
  getVerificationEmailResendBlockMessage,
  getVerificationEmailResendStatus,
  getVerificationEmailRetryAfterMs,
  isVerificationResendError,
  readVerificationEmailResendTimestamps,
  VERIFICATION_EMAIL_COOLDOWN_MS,
  VERIFICATION_EMAIL_HOUR_MS,
  VERIFICATION_EMAIL_MAX_PER_HOUR,
  VERIFICATION_EMAIL_RESEND_KEY,
  VerificationResendError,
} from "./verification-email-resend";

export type {
  VerificationEmailResendConfig,
  VerificationEmailResendGuard,
  VerificationEmailResendStatus,
  VerificationEmailResendStore,
  VerificationEmailResendUserRecord,
  VerificationResendErrorCode,
} from "./verification-email-resend";

export {
  DEFAULT_POST_AUTH_REDIRECT,
  isSafePostAuthRedirect,
  postAuthRedirect,
  sanitizePostAuthRedirect,
} from "./post-auth-redirect";

export type {
  PostAuthRedirectOptions,
  SanitizePostAuthRedirectOptions,
} from "./post-auth-redirect";

export {
  redactErrorText,
  sanitizedError,
  sanitizeUnknownError,
} from "./error-privacy";

export type { RedactErrorOptions } from "./error-privacy";

export {
  AUTH_ERROR_CODES,
  AUTH_ERROR_MESSAGES,
  createShowErrorMessage,
  errorMessages,
  isAuthErrorCode,
  resolveAuthErrorMessage,
  translateAuthErrorCode,
} from "./error-messages";

export type {
  AuthErrorCode,
  AuthErrorContextLike,
  AuthErrorInput,
  AuthErrorObjectLike,
  ResolveAuthErrorOptions,
  ResolvedAuthErrorMessage,
  ShowErrorToast,
} from "./error-messages";
