import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", () => ({
  requireApiSession: async () => null,
}));

import { POST } from "./route";
import { BOOK_FAILURE, resetBookSlots } from "@/lib/sportybet/share";

beforeEach(() => {
  resetBookSlots();
  vi.unstubAllGlobals();
});

describe("POST /api/sportybet/book", () => {
  it("returns the copy-slip message when SportyBet responds with an error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("blocked", { status: 403 })),
    );
    const response = await POST(
      new Request("http://localhost/api/sportybet/book", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ selections: [{ eventId: "sr:match:72340064", marketId: "10", outcomeId: "9", specifier: null }] }),
      }),
    );
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ ok: false, error: BOOK_FAILURE });
  });
});
