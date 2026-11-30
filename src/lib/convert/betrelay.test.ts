import { describe, expect, it, vi } from "vitest";
import { CONVERT_FAILURE, CONVERT_URL, convertCode, normalizeCode, readConversion, readError } from "./betrelay";

describe("normalizeCode", () => {
  it("upper-cases a pasted code and drops spaces", () => {
    expect(normalizeCode(" 58cflyl ")).toBe("58CFLYL");
  });

  it("refuses values that cannot be a code", () => {
    expect(normalizeCode("")).toBe("");
    expect(normalizeCode("ab")).toBe("");
    expect(normalizeCode("!!!!")).toBe("");
    expect(normalizeCode("A".repeat(21))).toBe("");
  });
});

describe("readConversion", () => {
  it("reads the new code, the link, the legs and the remaining quota", () => {
    const payload = {
      message: "success",
      data: {
        shareCode: "FJ1A2U",
        shareURL: "https://m.betking.com/en-ng/sports/book-bet/FJ1A2U",
        selections: [
          { home: "Freiburg", away: "Celta Vigo", market: "1X2", pick: "Away", sourceOdds: "3.1", targetOdds: 3.05 },
        ],
      },
      usage: { plan: "starter", daily_remaining: 199 },
    };
    expect(readConversion(payload)).toEqual({
      code: "FJ1A2U",
      shareUrl: "https://m.betking.com/en-ng/sports/book-bet/FJ1A2U",
      legs: [{ home: "Freiburg", away: "Celta Vigo", market: "1X2", pick: "Away", sourceOdds: "3.1", targetOdds: "3.05" }],
      dailyRemaining: 199,
    });
  });

  it("returns nothing when the body is not a success", () => {
    expect(readConversion({ message: "error", error: "no" })).toBeNull();
    expect(readConversion(null)).toBeNull();
    expect(readConversion({ message: "success", data: { shareCode: "" } })).toBeNull();
  });

  it("skips selections without team names", () => {
    const payload = {
      message: "success",
      data: { shareCode: "ABC123", selections: [{ market: "1X2" }, { home: "A", away: "B", market: "1X2", pick: "Home" }] },
    };
    expect(readConversion(payload)?.legs).toHaveLength(1);
  });
});

describe("readError", () => {
  it("names the key when the converter rejects it", () => {
    expect(readError(401, { error: "Unauthorized" })).toContain("BETRELAY_API_KEY");
    expect(readError(403, null)).toContain("BETRELAY_API_KEY");
  });

  it("passes the service's own explanation through for a 422", () => {
    expect(readError(422, { error: "Code not found" })).toBe("Code not found");
  });

  it("keeps a plain message when the service gives none", () => {
    expect(readError(500, null)).toBe(CONVERT_FAILURE);
    expect(readError(429, null)).toContain("limit");
  });
});

describe("convertCode", () => {
  it("asks for a key when none is configured", async () => {
    const fetchMock = vi.fn();
    const result = await convertCode("58CFLYL", "betking", fetchMock as unknown as typeof fetch, undefined);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.status).toBe(503);
    expect(result.body.error).toContain("BETRELAY_API_KEY");
  });

  it("posts the SportyBet code and returns the converted slip", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            message: "success",
            data: {
              shareCode: "FJ1A2U",
              shareURL: "https://m.betking.com/en-ng/sports/book-bet/FJ1A2U",
              selections: [{ home: "Freiburg", away: "Celta Vigo", market: "1X2", pick: "Away", sourceOdds: "3.1", targetOdds: "3.1" }],
            },
            usage: { daily_remaining: 4 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    const result = await convertCode("58CFLYL", "betking", fetchMock as unknown as typeof fetch, "br_live_test");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(CONVERT_URL);
    expect((init as RequestInit).headers).toMatchObject({ "X-API-Key": "br_live_test", "Content-Type": "application/json" });
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ code: "58CFLYL", from: "sportybet", to: "betking", country: "ng" });
    expect(result.status).toBe(200);
    expect(result.body.ok).toBe(true);
    expect(result.body.code).toBe("FJ1A2U");
    expect(result.body.legs).toHaveLength(1);
    expect(result.body.dailyRemaining).toBe(4);
  });

  it("reports a failed conversion without inventing a code", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: "error", error: "Code not found or expired" }), {
          status: 422,
          headers: { "content-type": "application/json" },
        }),
    );
    const result = await convertCode("58CFLYL", "betking", fetchMock as unknown as typeof fetch, "br_live_test");
    expect(result.status).toBe(422);
    expect(result.body.ok).toBe(false);
    expect(result.body.error).toBe("Code not found or expired");
    expect(result.body.code).toBeUndefined();
  });
});
