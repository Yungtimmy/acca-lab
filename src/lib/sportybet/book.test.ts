import { beforeEach, describe, expect, it, vi } from "vitest";
import { bookSelections } from "./book";
import { BOOK_FAILURE, resetBookSlots } from "./share";
import { sportyHeaders } from "./catalog";

beforeEach(() => {
  resetBookSlots();
});

describe("book route", () => {
  it("returns a plain message when SportyBet does not return a code", async () => {
    const fetchImpl = vi.fn(async () => new Response("blocked", { status: 403 }));
    const result = await bookSelections(
      { selections: [{ eventId: "sr:match:72340064", side: "1X" }] },
      fetchImpl as unknown as typeof fetch,
    );
    expect(result.status).toBe(502);
    expect(result.body).toEqual({ ok: false, error: BOOK_FAILURE });
    expect(BOOK_FAILURE).toBe("SportyBet didn't return a code. Copy the slip instead.");
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("posts market 10 with a null specifier and then loads the code", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get("cookie")).toBeNull();
      expect(headers.get("origin")).toBe("https://www.sportybet.com");
      expect(headers.get("referer")).toBe("https://www.sportybet.com/ng/");
      if (init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({
          selections: [{ eventId: "sr:match:72340064", marketId: "10", specifier: null, outcomeId: "9" }],
        });
        expect(String(init.body)).not.toContain("stake");
        return Response.json({ bizCode: 10000, message: "Success", data: { shareCode: "U2QMKT" } });
      }
      expect(url).toBe("https://www.sportybet.com/api/ng/orders/share/U2QMKT");
      return Response.json({ bizCode: 10000, data: { shareCode: "U2QMKT" } });
    });
    const result = await bookSelections(
      { selections: [{ eventId: "sr:match:72340064", marketId: "10", outcomeId: "9" }] },
      fetchImpl as unknown as typeof fetch,
    );
    expect(result.status).toBe(200);
    expect(result.body.shareCode).toBe("U2QMKT");
    expect(result.body.shareUrl).toBe("https://www.sportybet.com/ng/?shareCode=U2QMKT");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("rejects market 11 without calling SportyBet", async () => {
    const fetchImpl = vi.fn();
    const result = await bookSelections(
      { selections: [{ eventId: "sr:match:72340064", marketId: "11", outcomeId: "4" }] },
      fetchImpl as unknown as typeof fetch,
    );
    expect(result.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses a stake without calling SportyBet", async () => {
    const fetchImpl = vi.fn();
    const result = await bookSelections(
      { stake: "100", selections: [{ eventId: "sr:match:1", side: "1X" }] },
      fetchImpl as unknown as typeof fetch,
    );
    expect(result.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(sportyHeaders().Cookie).toBeUndefined();
  });
});
