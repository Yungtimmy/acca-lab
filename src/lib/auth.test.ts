import { describe, expect, it } from "vitest";
import { cronAuthorized, passwordMatches, readSession, signSession } from "./auth";

const secret = "test-session-secret-value";

describe("session cookie", () => {
  it("accepts a cookie it just signed", () => {
    const token = signSession(secret, 1_700_000_000_000);
    expect(readSession(token, secret, 1_700_000_000_000)).toBe(true);
  });

  it("rejects a tampered payload, a wrong secret, and an expired cookie", () => {
    const token = signSession(secret, 1_700_000_000_000);
    const [payload, sig] = token.split(".");
    expect(readSession(`${payload}x.${sig}`, secret, 1_700_000_000_000)).toBe(false);
    expect(readSession(token, "another-session-secret", 1_700_000_000_000)).toBe(false);
    expect(readSession(token, secret, 1_900_000_000_000_000)).toBe(false);
    expect(readSession(undefined, secret)).toBe(false);
  });

  it("checks the shared password and the cron bearer without accepting a missing secret", () => {
    expect(passwordMatches("correct horse", "correct horse")).toBe(true);
    expect(passwordMatches("wrong", "correct horse")).toBe(false);
    expect(passwordMatches("correct horse", undefined)).toBe(false);
    expect(cronAuthorized("Bearer night-pull", "night-pull")).toBe(true);
    expect(cronAuthorized("Bearer no", "night-pull")).toBe(false);
    expect(cronAuthorized(null, "night-pull")).toBe(false);
    expect(cronAuthorized("Bearer night-pull", undefined)).toBe(false);
  });
});
