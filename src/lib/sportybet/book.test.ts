import { beforeEach, describe, expect, it, vi } from "vitest";
import { bookSelections } from "./book";
import { BOOK_FAILURE, resetBookSlots } from "./share";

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

  it("posts facts-centre Double Chance ids and never a stake", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.stake).toBeUndefined();
      expect(body.selections).toEqual([
        {
          eventId: "sr:match:72340064",
          marketId: "10",
          outcomeId: "9",
          specifier: "",
          sportId: "sr:sport:1",
        },
      ]);
      expect(JSON.stringify(body)).not.toContain("stake");
      return Response.json({ bizCode: 10000, data: { shareCode: "YB0Z3C" } });
    });
    const result = await bookSelections(
      { selections: [{ eventId: "sr:match:72340064", marketId: "11", outcomeId: "4" }] },
      fetchImpl as unknown as typeof fetch,
    );
    expect(result.status).toBe(200);
    expect(result.body.shareCode).toBe("YB0Z3C");
    expect(result.body.shareUrl).toBe("https://www.sportybet.com/ng/?shareCode=YB0Z3C");
  });

  it("refuses a stake without calling SportyBet", async () => {
    const fetchImpl = vi.fn();
    const result = await bookSelections(
      { stake: "100", selections: [{ eventId: "sr:match:1", side: "1X" }] },
      fetchImpl as unknown as typeof fetch,
    );
    expect(result.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
