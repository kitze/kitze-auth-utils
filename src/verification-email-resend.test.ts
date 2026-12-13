import { describe, expect, it } from "vitest";

import {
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
} from "./verification-email-resend";

describe("verification email resend rate limiting", () => {
  const now = Date.parse("2026-05-22T12:00:00.000Z");

  it("allows resend when no previous sends exist", () => {
    expect(getVerificationEmailResendStatus([], now)).toEqual({
      canResend: true,
      canResendAt: null,
      maxPerHour: VERIFICATION_EMAIL_MAX_PER_HOUR,
      sendsInLastHour: 0,
    });
  });

  it("blocks resend during the cooldown window", () => {
    const lastSentAt = new Date(now - 30_000).toISOString();
    const status = getVerificationEmailResendStatus([lastSentAt], now);

    expect(status.canResend).toBe(false);
    expect(status.canResendAt).toBe(
      new Date(now - 30_000 + VERIFICATION_EMAIL_COOLDOWN_MS).toISOString()
    );
    expect(getVerificationEmailRetryAfterMs(status, now)).toBe(30_000);
  });

  it("blocks resend after the hourly limit is reached", () => {
    const timestamps = Array.from(
      { length: VERIFICATION_EMAIL_MAX_PER_HOUR },
      (_, index) => new Date(now - (index + 2) * 60_000).toISOString()
    );
    const status = getVerificationEmailResendStatus(timestamps, now);

    expect(status.canResend).toBe(false);
    expect(status.sendsInLastHour).toBe(VERIFICATION_EMAIL_MAX_PER_HOUR);
    expect(getVerificationEmailResendBlockMessage(status, now)).toContain(
      "minutes"
    );
  });

  it("drops sends outside the rolling hour window", () => {
    const timestamps = [
      new Date(now - VERIFICATION_EMAIL_HOUR_MS - 1000).toISOString(),
      new Date(now - 30_000).toISOString(),
      "not-a-date",
    ];

    expect(
      getRecentVerificationEmailResendTimestamps(timestamps, now)
    ).toHaveLength(1);
  });

  it("formats short retry delays in seconds and singular units", () => {
    expect(
      getVerificationEmailResendBlockMessage(
        {
          canResend: false,
          canResendAt: new Date(now + 15_000).toISOString(),
          maxPerHour: VERIFICATION_EMAIL_MAX_PER_HOUR,
          sendsInLastHour: 1,
        },
        now
      )
    ).toContain("15 seconds");

    expect(
      getVerificationEmailResendBlockMessage(
        {
          canResend: false,
          canResendAt: new Date(now + 500).toISOString(),
          maxPerHour: VERIFICATION_EMAIL_MAX_PER_HOUR,
          sendsInLastHour: 1,
        },
        now
      )
    ).toContain("1 second ");

    expect(
      getVerificationEmailResendBlockMessage(
        {
          canResend: false,
          canResendAt: new Date(now + 60_000).toISOString(),
          maxPerHour: VERIFICATION_EMAIL_MAX_PER_HOUR,
          sendsInLastHour: 1,
        },
        now
      )
    ).toContain("1 minute ");

    expect(
      getVerificationEmailResendBlockMessage(
        {
          canResend: true,
          canResendAt: null,
          maxPerHour: VERIFICATION_EMAIL_MAX_PER_HOUR,
          sendsInLastHour: 0,
        },
        now
      )
    ).toBe("You can resend the verification email now.");
  });

  it("reads timestamps safely from JSON preferences and appends pruned list", () => {
    expect(readVerificationEmailResendTimestamps(null)).toEqual([]);
    expect(
      readVerificationEmailResendTimestamps({
        [VERIFICATION_EMAIL_RESEND_KEY]: ["2026-05-22T11:55:00.000Z", 42],
      })
    ).toEqual(["2026-05-22T11:55:00.000Z"]);

    const next = appendVerificationEmailResendTimestamp(
      [
        new Date(now - VERIFICATION_EMAIL_HOUR_MS - 10_000).toISOString(),
        new Date(now - 120_000).toISOString(),
      ],
      now
    );
    expect(next).toEqual([
      new Date(now - 120_000).toISOString(),
      new Date(now).toISOString(),
    ]);
  });

  it("enforces guard checks across user states", async () => {
    const users = new Map([
      ["u1", { emailVerified: false, timestamps: [] as string[] }],
      ["u2", { emailVerified: true, timestamps: [] as string[] }],
    ]);

    const guard = createVerificationEmailResendGuard({
      getUser: (userId) => Promise.resolve(users.get(userId) ?? null),
      saveTimestamps: (userId, timestamps) => {
        const user = users.get(userId);
        if (user) {
          user.timestamps = timestamps;
        }
        return Promise.resolve();
      },
    });

    await expect(guard.assertCanSend("missing", now)).rejects.toMatchObject({
      code: "USER_NOT_FOUND",
    });
    await expect(guard.assertCanSend("u2", now)).rejects.toMatchObject({
      code: "ALREADY_VERIFIED",
    });

    const initial = await guard.assertCanSend("u1", now);
    expect(initial.canResend).toBe(true);

    await guard.recordSent("u1", now);
    const err = await guard.assertCanSend("u1", now + 10_000).catch((e) => e);
    expect(isVerificationResendError(err)).toBe(true);
    expect(isVerificationResendError(err) ? err.code : null).toBe(
      "RATE_LIMITED"
    );
    expect(isVerificationResendError(err) ? err.message : "").toContain(
      "50 seconds"
    );
  });

  it("computes the correct retry time when history exceeds maxPerHour", () => {
    const sixTimestamps = Array.from({ length: 6 }, (_, index) =>
      new Date(now - (6 - index) * 60_000).toISOString()
    );
    const status = getVerificationEmailResendStatus(sixTimestamps, now, {
      maxPerHour: 5,
    });
    const secondOldest = Date.parse(sixTimestamps[1]!);
    const expectedCanResendAt = new Date(
      secondOldest + VERIFICATION_EMAIL_HOUR_MS
    ).toISOString();

    expect(status.canResend).toBe(false);
    expect(status.canResendAt).toBe(expectedCanResendAt);
    expect(
      getVerificationEmailResendStatus(
        sixTimestamps,
        secondOldest + VERIFICATION_EMAIL_HOUR_MS,
        { maxPerHour: 5 }
      ).canResend
    ).toBe(true);

    const fiveTimestamps = sixTimestamps.slice(1);
    const fiveStatus = getVerificationEmailResendStatus(fiveTimestamps, now, {
      maxPerHour: 5,
    });
    expect(fiveStatus.canResendAt).toBe(
      new Date(
        Date.parse(fiveTimestamps[0]!) + VERIFICATION_EMAIL_HOUR_MS
      ).toISOString()
    );

    const reducedLimitStatus = getVerificationEmailResendStatus(
      sixTimestamps,
      now,
      { maxPerHour: 3 }
    );
    expect(reducedLimitStatus.canResendAt).toBe(
      new Date(
        Date.parse(sixTimestamps[3]!) + VERIFICATION_EMAIL_HOUR_MS
      ).toISOString()
    );
  });

  it("handles expired countdowns and malformed timestamps in block messages", () => {
    expect(
      getVerificationEmailResendBlockMessage(
        {
          canResend: false,
          canResendAt: new Date(now).toISOString(),
          maxPerHour: VERIFICATION_EMAIL_MAX_PER_HOUR,
          sendsInLastHour: 1,
        },
        now
      )
    ).toBe("You can resend the verification email now.");

    expect(
      getVerificationEmailResendBlockMessage(
        {
          canResend: false,
          canResendAt: new Date(now - 1).toISOString(),
          maxPerHour: VERIFICATION_EMAIL_MAX_PER_HOUR,
          sendsInLastHour: 1,
        },
        now
      )
    ).toBe("You can resend the verification email now.");

    expect(
      getVerificationEmailResendBlockMessage(
        {
          canResend: false,
          canResendAt: new Date(now + 1).toISOString(),
          maxPerHour: VERIFICATION_EMAIL_MAX_PER_HOUR,
          sendsInLastHour: 1,
        },
        now
      )
    ).toContain("1 second ");

    for (const invalidTimestamp of ["not-a-date", "", null]) {
      expect(
        getVerificationEmailResendBlockMessage(
          {
            canResend: false,
            canResendAt: invalidTimestamp,
            maxPerHour: VERIFICATION_EMAIL_MAX_PER_HOUR,
            sendsInLastHour: 1,
          },
          now
        )
      ).toBe("Please try again later.");
    }
  });
});
