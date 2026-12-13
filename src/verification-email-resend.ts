export const VERIFICATION_EMAIL_RESEND_KEY = "__verificationEmailResends";
export const VERIFICATION_EMAIL_COOLDOWN_MS = 60_000;
export const VERIFICATION_EMAIL_MAX_PER_HOUR = 5;
export const VERIFICATION_EMAIL_HOUR_MS = 60 * 60 * 1000;

export interface VerificationEmailResendConfig {
  /** Minimum delay between consecutive verification emails (default: 60_000 ms). */
  cooldownMs?: number;
  /** Maximum verification emails permitted within `windowMs` (default: 5). */
  maxPerHour?: number;
  /** Rolling window duration in milliseconds (default: 3_600_000 ms). */
  windowMs?: number;
}

export interface VerificationEmailResendStatus {
  canResend: boolean;
  canResendAt: string | null;
  maxPerHour: number;
  sendsInLastHour: number;
}

export type VerificationResendErrorCode =
  | "ALREADY_VERIFIED"
  | "RATE_LIMITED"
  | "USER_NOT_FOUND";

export class VerificationResendError extends Error {
  readonly code: VerificationResendErrorCode;
  readonly status: VerificationEmailResendStatus | undefined;

  constructor(
    code: VerificationResendErrorCode,
    message: string,
    status?: VerificationEmailResendStatus
  ) {
    super(message);
    this.name = "VerificationResendError";
    this.code = code;
    this.status = status;
  }
}

export const isVerificationResendError = (
  error: unknown
): error is VerificationResendError => error instanceof VerificationResendError;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Safely reads the resend ISO timestamp array from an arbitrary JSON preferences object.
 */
export const readVerificationEmailResendTimestamps = (
  preferences: unknown,
  key: string = VERIFICATION_EMAIL_RESEND_KEY
): string[] => {
  if (!isRecord(preferences)) {
    return [];
  }
  const value = preferences[key];
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
};

const toEpochMs = (value: string | number | Date): number => {
  if (typeof value === "number") {
    return value;
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  return new Date(value).getTime();
};

/**
 * Filters valid timestamps falling inside the rolling window and sorts them ascending.
 */
export const getRecentVerificationEmailResendTimestamps = (
  timestamps: ReadonlyArray<string | number | Date>,
  now: number = Date.now(),
  windowMs: number = VERIFICATION_EMAIL_HOUR_MS
): number[] =>
  timestamps
    .map(toEpochMs)
    .filter((timestamp) => Number.isFinite(timestamp))
    .filter((timestamp) => now - timestamp < windowMs)
    .toSorted((left, right) => left - right);

/**
 * Computes whether a user can resend a verification email right now, considering both
 * the 60-second cooldown and the 5-per-hour rolling window.
 */
export const getVerificationEmailResendStatus = (
  timestamps: ReadonlyArray<string | number | Date>,
  now: number = Date.now(),
  config: VerificationEmailResendConfig = {}
): VerificationEmailResendStatus => {
  const cooldownMs = config.cooldownMs ?? VERIFICATION_EMAIL_COOLDOWN_MS;
  const maxPerHour = config.maxPerHour ?? VERIFICATION_EMAIL_MAX_PER_HOUR;
  const windowMs = config.windowMs ?? VERIFICATION_EMAIL_HOUR_MS;

  const recentSendTimestamps = getRecentVerificationEmailResendTimestamps(
    timestamps,
    now,
    windowMs
  );
  const lastSentAt = recentSendTimestamps.at(-1) ?? null;
  const cooldownEndsAt = lastSentAt !== null ? lastSentAt + cooldownMs : null;
  const hourlyLimitReached = recentSendTimestamps.length >= maxPerHour;
  const expiringTimestamp =
    maxPerHour > 0
      ? recentSendTimestamps[recentSendTimestamps.length - maxPerHour]
      : recentSendTimestamps.at(-1);
  const hourlyWindowEndsAt = hourlyLimitReached
    ? (expiringTimestamp ?? 0) + windowMs
    : null;
  const blockedUntil = Math.max(cooldownEndsAt ?? 0, hourlyWindowEndsAt ?? 0);
  const canResend = now >= blockedUntil;

  return {
    canResend,
    canResendAt: canResend ? null : new Date(blockedUntil).toISOString(),
    maxPerHour,
    sendsInLastHour: recentSendTimestamps.length,
  };
};

/**
 * Returns the remaining wait duration in milliseconds, or `0` when resend is allowed.
 */
export const getVerificationEmailRetryAfterMs = (
  status: VerificationEmailResendStatus,
  now: number = Date.now()
): number => {
  if (status.canResend || !status.canResendAt) {
    return 0;
  }
  const waitMs = new Date(status.canResendAt).getTime() - now;
  return Number.isFinite(waitMs) ? Math.max(0, waitMs) : 0;
};

/**
 * Produces human-friendly wait copy (seconds under 1 minute, minutes otherwise).
 */
export const getVerificationEmailResendBlockMessage = (
  status: VerificationEmailResendStatus,
  now: number = Date.now()
): string => {
  if (status.canResend) {
    return "You can resend the verification email now.";
  }

  if (
    !status.canResendAt ||
    !Number.isFinite(Date.parse(status.canResendAt))
  ) {
    return "Please try again later.";
  }

  const waitMs = getVerificationEmailRetryAfterMs(status, now);
  if (waitMs === 0) {
    return "You can resend the verification email now.";
  }

  const waitSeconds = Math.ceil(waitMs / 1000);

  if (waitSeconds < 60) {
    return `Please wait ${waitSeconds} second${waitSeconds === 1 ? "" : "s"} before requesting another verification email.`;
  }

  const waitMinutes = Math.ceil(waitSeconds / 60);
  return `Please wait ${waitMinutes} minute${waitMinutes === 1 ? "" : "s"} before requesting another verification email.`;
};

/**
 * Returns a pruned ISO timestamp array with the new send timestamp appended.
 */
export const appendVerificationEmailResendTimestamp = (
  existingTimestamps: ReadonlyArray<string | number | Date>,
  now: number = Date.now(),
  windowMs: number = VERIFICATION_EMAIL_HOUR_MS
): string[] => {
  const recent = getRecentVerificationEmailResendTimestamps(
    existingTimestamps,
    now,
    windowMs
  );
  return [
    ...recent.map((ts) => new Date(ts).toISOString()),
    new Date(now).toISOString(),
  ];
};

export interface VerificationEmailResendUserRecord {
  emailVerified: boolean;
  timestamps: string[];
}

export interface VerificationEmailResendStore {
  getUser: (userId: string) => Promise<VerificationEmailResendUserRecord | null>;
  saveTimestamps: (userId: string, timestamps: string[]) => Promise<void>;
}

export interface VerificationEmailResendGuard {
  assertCanSend: (
    userId: string,
    now?: number
  ) => Promise<VerificationEmailResendStatus>;
  getStatus: (
    userId: string,
    now?: number
  ) => Promise<VerificationEmailResendStatus>;
  recordSent: (userId: string, now?: number) => Promise<string[]>;
}

/**
 * Storage-agnostic verification email resend guard.
 */
export const createVerificationEmailResendGuard = (
  store: VerificationEmailResendStore,
  config: VerificationEmailResendConfig = {}
): VerificationEmailResendGuard => {
  const windowMs = config.windowMs ?? VERIFICATION_EMAIL_HOUR_MS;

  const getStatus = async (
    userId: string,
    now: number = Date.now()
  ): Promise<VerificationEmailResendStatus> => {
    const user = await store.getUser(userId);
    return getVerificationEmailResendStatus(user?.timestamps ?? [], now, config);
  };

  const assertCanSend = async (
    userId: string,
    now: number = Date.now()
  ): Promise<VerificationEmailResendStatus> => {
    const user = await store.getUser(userId);
    if (!user) {
      throw new VerificationResendError("USER_NOT_FOUND", "User not found");
    }
    if (user.emailVerified) {
      throw new VerificationResendError(
        "ALREADY_VERIFIED",
        "Email is already verified"
      );
    }

    const status = getVerificationEmailResendStatus(
      user.timestamps,
      now,
      config
    );
    if (!status.canResend) {
      throw new VerificationResendError(
        "RATE_LIMITED",
        getVerificationEmailResendBlockMessage(status, now),
        status
      );
    }
    return status;
  };

  const recordSent = async (
    userId: string,
    now: number = Date.now()
  ): Promise<string[]> => {
    const user = await store.getUser(userId);
    if (!user) {
      return [];
    }
    const nextTimestamps = appendVerificationEmailResendTimestamp(
      user.timestamps,
      now,
      windowMs
    );
    await store.saveTimestamps(userId, nextTimestamps);
    return nextTimestamps;
  };

  return { assertCanSend, getStatus, recordSent };
};
