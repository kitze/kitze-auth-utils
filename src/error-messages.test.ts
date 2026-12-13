import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  AUTH_ERROR_CODES,
  AUTH_ERROR_MESSAGES,
  createShowErrorMessage,
  isAuthErrorCode,
  resolveAuthErrorMessage,
  translateAuthErrorCode,
} from "./error-messages";

const toastError = vi.fn();
const showErrorMessage = createShowErrorMessage(toastError);

describe("auth error messages", () => {
  beforeEach(() => {
    toastError.mockReset();
  });

  it("translates known auth error codes from Better Auth style ErrorContext", () => {
    const context = {
      error: {
        code: AUTH_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD,
        message: "Backend says no",
      },
    };

    const resolved = showErrorMessage(context);

    expect(resolved).toEqual({
      code: "INVALID_EMAIL_OR_PASSWORD",
      description: "Backend says no",
      title: "Invalid email or password",
    });
    expect(toastError).toHaveBeenCalledWith("Invalid email or password", {
      description: "Backend says no",
    });
  });

  it("translates top-level error objects and plain code strings", () => {
    expect(
      resolveAuthErrorMessage({
        code: AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED,
        message: "Check your inbox",
      })
    ).toEqual({
      code: "EMAIL_NOT_VERIFIED",
      description: "Check your inbox",
      title: "Please verify your email before signing in",
    });

    expect(translateAuthErrorCode(AUTH_ERROR_CODES.SESSION_EXPIRED)).toBe(
      AUTH_ERROR_MESSAGES.SESSION_EXPIRED
    );
    expect(isAuthErrorCode("INVALID_TOKEN")).toBe(true);
    expect(isAuthErrorCode("NOT_A_CODE")).toBe(false);
  });

  it("falls back to the raw error code when there is no translation", () => {
    showErrorMessage("SOMETHING_CUSTOM");

    expect(toastError).toHaveBeenCalledWith("SOMETHING_CUSTOM", {
      description: "Something went wrong",
    });
  });

  it("supports custom message overrides and unknown inputs", () => {
    const resolved = resolveAuthErrorMessage(
      { error: { code: "INVALID_EMAIL", message: "Bad format" } },
      {
        customMessages: {
          INVALID_EMAIL: "Please enter a valid work email",
        },
      }
    );
    expect(resolved.title).toBe("Please enter a valid work email");
    expect(resolved.description).toBe("Bad format");

    expect(resolveAuthErrorMessage(null)).toEqual({
      code: "Unknown error",
      description: "Something went wrong",
      title: "Unknown error",
    });
  });

  it("trims whitespace-padded error codes while preserving description whitespace", () => {
    expect(resolveAuthErrorMessage("  INVALID_EMAIL  ")).toEqual({
      code: "INVALID_EMAIL",
      description: "Something went wrong",
      title: "Invalid email address",
    });

    expect(
      resolveAuthErrorMessage({
        error: {
          code: "\tINVALID_PASSWORD\n",
          message: "  Keep leading/trailing spaces  ",
        },
      })
    ).toEqual({
      code: "INVALID_PASSWORD",
      description: "  Keep leading/trailing spaces  ",
      title: "Invalid password",
    });

    expect(
      resolveAuthErrorMessage({
        code: "  SESSION_EXPIRED ",
        message: "  Please login  ",
      })
    ).toEqual({
      code: "SESSION_EXPIRED",
      description: "  Please login  ",
      title: "Your session has expired, please sign in again",
    });

    expect(resolveAuthErrorMessage("   ")).toEqual({
      code: "Unknown error",
      description: "Something went wrong",
      title: "Unknown error",
    });
  });
});
