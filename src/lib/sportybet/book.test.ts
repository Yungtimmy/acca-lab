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
      { selections: [{ eventId: "sr:match:72340064", marketId: "10", outcomeId: "9", specifier: null }] },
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
          selections: [
            { eventId: "sr:match:72340064", marketId: "10", specifier: null, outcomeId: "9" },
            { eventId: "sr:match:72340068", marketId: "18", specifier: "total=2.5", outcomeId: "12" },
            { eventId: "sr:match:72340070", marketId: "166", specifier: "total=10.5", outcomeId: "12" },
          ],
        });
        expect(String(init.body)).not.toContain("stake");
        return Response.json({ bizCode: 10000, message: "Success", data: { shareCode: "U2QMKT" } });
      }
      expect(url).toBe("https://www.sportybet.com/api/ng/orders/share/U2QMKT");
      return Response.json({ bizCode: 10000, data: { shareCode: "U2QMKT" } });
    });
    const result = await bookSelections(
      {
        selections: [
          { eventId: "sr:match:72340064", marketId: "10", outcomeId: "9", specifier: null },
          { eventId: "sr:match:72340068", marketId: "18", outcomeId: "12", specifier: "total=2.5" },
          { eventId: "sr:match:72340070", marketId: "166", outcomeId: "12", specifier: "total=10.5" },
        ],
      },
      fetchImpl as unknown as typeof fetch,
    );
    expect(result.status).toBe(200);
    expect(result.body.shareCode).toBe("U2QMKT");
    expect(result.body.shareUrl).toBe("https://www.sportybet.com/ng/?shareCode=U2QMKT");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("rejects an unknown market without calling SportyBet", async () => {
    const fetchImpl = vi.fn();
    const result = await bookSelections(
      { selections: [{ eventId: "sr:match:72340064", marketId: "99", outcomeId: "1", specifier: null }] },
      fetchImpl as unknown as typeof fetch,
    );
    expect(result.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses a stake without calling SportyBet", async () => {
    const fetchImpl = vi.fn();
    const result = await bookSelections(
      { stake: "100", selections: [{ eventId: "sr:match:72340064", marketId: "10", outcomeId: "9", specifier: null }] },
      fetchImpl as unknown as typeof fetch,
    );
    expect(result.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(sportyHeaders().Cookie).toBeUndefined();
  });
});
