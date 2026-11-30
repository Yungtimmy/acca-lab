import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BETLOY_API,
  BETLOY_FAILURE,
  clearBookCache,
  convertCode,
  matchBookmaker,
  normalizeCode,
  parseBookmakers,
  readConversion,
  readError,
} from "./betloy";

beforeEach(() => {
  clearBookCache();
});

const books = [
  { id: 9, name: "SportyBet" },
  { id: 4, name: "BetKing" },
  { id: 2, name: "Bet9ja" },
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("normalizeCode", () => {
  it("upper-cases and strips spaces", () => {
    expect(normalizeCode(" 58cflyl ")).toBe("58CFLYL");
  });

  it("refuses values that cannot be a SportyBet code", () => {
    expect(normalizeCode("abc")).toBe("");
    expect(normalizeCode("!!!!")).toBe("");
    expect(normalizeCode("A".repeat(13))).toBe("");
  });
});

describe("parseBookmakers", () => {
  it("reads a plain data array", () => {
    expect(parseBookmakers({ success: true, data: books })).toEqual(books);
  });

  it("reads a nested bookmakers list and alternate id/name fields", () => {
    const payload = { data: { bookmakers: [{ bookie_id: "4", slug: "Bet King" }] } };
    expect(parseBookmakers(payload)).toEqual([{ id: 4, name: "Bet King" }]);
  });

  it("ignores rows without a numeric id or a name", () => {
    expect(parseBookmakers({ data: [{ id: "x", name: "A" }, { id: 3 }] })).toEqual([]);
  });
});

describe("matchBookmaker", () => {
  it("matches on letters only, so spacing and case do not matter", () => {
    expect(matchBookmaker(books, ["betking"])?.id).toBe(4);
    expect(matchBookmaker([{ id: 1, name: "Bet King" }], ["betking"])?.id).toBe(1);
    expect(matchBookmaker(books, ["sportybet"])?.id).toBe(9);
  });

  it("returns nothing when the book is not listed", () => {
    expect(matchBookmaker(books, ["bangbet"])).toBeNull();
  });
});

describe("readConversion", () => {
  it("reads the converted code and the remaining credits", () => {
    const payload = {
      success: true,
      data: { status: "completed", converted_code: "FJ1A2U", error_message: null },
      meta: { credits_charged: 1, credits_remaining: 9 },
    };
    expect(readConversion(payload)).toEqual({ code: "FJ1A2U", error: null, creditsRemaining: 9 });
  });

  it("reports a failed conversion with the service's reason", () => {
    const payload = {
      success: true,
      data: { status: "failed", converted_code: null, error_message: "BetKing does not list Over 6.5" },
    };
    expect(readConversion(payload)).toEqual({ code: null, error: "BetKing does not list Over 6.5", creditsRemaining: null });
  });

  it("returns nothing when the envelope is not a success", () => {
    expect(readConversion({ success: false })).toBeNull();
    expect(readConversion(null)).toBeNull();
  });
});

describe("readError", () => {
  it("names the key when the converter rejects it", () => {
    expect(readError(401, null)).toContain("BETLOY_API_KEY");
  });

  it("explains spent credits and rate limits", () => {
    expect(readError(402, null)).toContain("credits");
    expect(readError(429, null)).toContain("rate limit");
  });

  it("reads a nested error message", () => {
    expect(readError(422, { success: false, error: { code: "bad_bookie", message: "Unknown bookmaker id" } })).toBe(
      "Unknown bookmaker id",
    );
  });

  it("falls back to a plain message", () => {
    expect(readError(500, null)).toBe(BETLOY_FAILURE);
  });
});

describe("convertCode", () => {
  it("asks for a key when none is configured", async () => {
    const fetchMock = vi.fn();
    const result = await convertCode("58CFLYL", "betking", fetchMock as unknown as typeof fetch, undefined);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.status).toBe(503);
    expect(result.error).toContain("BETLOY_API_KEY");
  });

  it("looks up the bookmaker ids, then posts the code", async () => {
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      seen.push({ url, init });
      if (url === `${BETLOY_API}/bookmakers`) return json({ success: true, data: books });
      return json(
        { success: true, data: { status: "completed", converted_code: "FJ1A2U", error_message: null }, meta: { credits_remaining: 9 } },
        201,
      );
    });
    const result = await convertCode("58CFLYL", "betking", fetchMock as unknown as typeof fetch, "bl_key");
    expect(result.status).toBe(200);
    expect(result.code).toBe("FJ1A2U");
    expect(result.shareUrl).toBe("https://m.betking.com/en-ng/sports/book-bet/FJ1A2U");
    expect(result.creditsRemaining).toBe(9);
    const convertCall = seen.find((call) => call.url === `${BETLOY_API}/convert`);
    expect(convertCall).toBeDefined();
    expect(convertCall?.init?.headers).toMatchObject({ "X-API-Key": "bl_key" });
    expect(JSON.parse(String(convertCall?.init?.body))).toEqual({ booking_code: "58CFLYL", from_bookie_id: 9, to_bookie_id: 4 });
  });

  it("caches the bookmaker list between conversions", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === `${BETLOY_API}/bookmakers`) return json({ success: true, data: books });
      return json({ success: true, data: { status: "completed", converted_code: "ABC123" } }, 201);
    });
    await convertCode("58CFLYL", "betking", fetchMock as unknown as typeof fetch, "bl_key");
    await convertCode("58CFLYM", "betking", fetchMock as unknown as typeof fetch, "bl_key");
    const bookCalls = fetchMock.mock.calls.filter((call) => String(call[0]) === `${BETLOY_API}/bookmakers`);
    expect(bookCalls).toHaveLength(1);
  });

  it("does not invent a code when the conversion fails", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url === `${BETLOY_API}/bookmakers`) return json({ success: true, data: books });
      return json(
        { success: true, data: { status: "failed", converted_code: null, error_message: "No matching fixture" } },
        201,
      );
    });
    const result = await convertCode("58CFLYL", "betking", fetchMock as unknown as typeof fetch, "bl_key");
    expect(result.status).toBe(422);
    expect(result.code).toBeUndefined();
    expect(result.error).toBe("No matching fixture");
  });
});
