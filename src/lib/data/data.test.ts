import { describe, expect, it } from "vitest";
import { exampleLegs, EXAMPLE_SLIPS } from "./example";
import { fetchWithSingleBackoff, isPullFresh } from "./fresh";
import { currentFootballSeason } from "./leagues";
import { legsFromOddsEvents, type OddsEvent } from "./odds-api";
import { selectBuilderLegs } from "@/lib/slip/build";
import { priceAcca } from "@/lib/math/acca";
import { formatNgn, formatOdds, formatPct } from "@/lib/math/format";
import { recordStats } from "@/lib/stats";
import { poissonScoreline } from "@/lib/model/poisson";
import { lagosDate } from "./time";
import { Decimal } from "@/lib/math/decimal";

describe("example board", () => {
  it("builds the design ten-leg ticket from today's featured prices", () => {
    const legs = exampleLegs();
    const today = lagosDate(new Date());
    const picked = selectBuilderLegs(legs, {
      targetOdds: "2.30",
      maxLegs: 10,
      minSharp: "0.85",
      maxOdds: "1.30",
      today,
      priceOf: (leg) => leg.bookieOdds,
      chanceOf: (leg) => leg.sharpP,
    });
    expect(picked).toHaveLength(10);
    const ticket = priceAcca(picked.map((leg) => ({ id: leg.id, fixtureId: leg.fixtureId, odds: leg.bookieOdds, modelP: leg.sharpP })));
    expect(formatOdds(ticket.combinedOdds!)).toBe("2.35");
    expect(formatPct(ticket.modelHitRate!, 1)).toBe("41.2%");
    expect(ticket.negativeEv).toBe(true);
  });

  it("keeps the sample log on the design totals", () => {
    const stats = recordStats(EXAMPLE_SLIPS);
    expect(formatNgn(stats.staked)).toBe("₦16,500");
    expect(formatNgn(stats.profit)).toBe("₦780");
    expect(formatPct(stats.roi!, 1)).toBe("4.7%");
    expect(stats.slipsWon).toBe(3);
    expect(stats.slipsSettled).toBe(5);
    expect(stats.picksWon).toBe(30);
    expect(stats.picksSettled).toBe(33);
  });
});

describe("ingest policy", () => {
  it("treats a recent successful pull as fresh and a 429 as stale", () => {
    const now = new Date("2026-11-23T08:00:00Z");
    expect(isPullFresh(new Date("2026-11-23T06:00:00Z"), "ok", now)).toBe(true);
    expect(isPullFresh(new Date("2026-11-22T06:00:00Z"), "ok", now)).toBe(false);
    expect(isPullFresh(new Date("2026-11-23T07:30:00Z"), "rate_limited", now)).toBe(false);
    expect(isPullFresh(null, null, now)).toBe(false);
  });

  it("waits once on 429 and then stops", async () => {
    const waits: number[] = [];
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return new Response("{}", { status: 429, headers: { "retry-after": "1" } });
    }) as typeof fetch;
    const result = await fetchWithSingleBackoff("https://example.test", undefined, fetchImpl, async (ms) => {
      waits.push(ms);
    });
    expect(calls).toBe(2);
    expect(waits).toEqual([1000]);
    expect(result.rateLimited).toBe(true);
  });

  it("does not retry a normal response", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return new Response("[]", { status: 200, headers: { "x-requests-remaining": "488" } });
    }) as typeof fetch;
    const result = await fetchWithSingleBackoff("https://example.test", undefined, fetchImpl, async () => {
      throw new Error("should not sleep");
    });
    expect(calls).toBe(1);
    expect(result.retried).toBe(false);
    expect(result.response.headers.get("x-requests-remaining")).toBe("488");
  });

  it("uses the 2026/27 season in November 2026", () => {
    expect(currentFootballSeason(new Date("2026-11-23T12:00:00Z"))).toBe(2026);
    expect(currentFootballSeason(new Date("2026-03-01T12:00:00Z"))).toBe(2025);
  });
});

describe("odds parser", () => {
  it("de-vigs Pinnacle and Betfair together and derives double chance", () => {
    const event: OddsEvent = {
      id: "evt",
      sport_key: "soccer_epl",
      commence_time: "2026-11-23T19:00:00Z",
      home_team: "Arsenal",
      away_team: "Brentford",
      bookmakers: [
        {
          key: "pinnacle",
          markets: [
            {
              key: "h2h",
              outcomes: [
                { name: "Arsenal", price: "1.50" },
                { name: "Draw", price: "4.20" },
                { name: "Brentford", price: "6.50" },
              ],
            },
          ],
        },
        {
          key: "betfair_ex_eu",
          markets: [
            {
              key: "h2h",
              outcomes: [
                { name: "Arsenal", price: "1.52" },
                { name: "Draw", price: "4.10" },
                { name: "Brentford", price: "6.40" },
              ],
            },
          ],
        },
      ],
    };
    const legs = legsFromOddsEvents([event]);
    const h2h = legs.filter((leg) => leg.market === "h2h");
    expect(h2h).toHaveLength(3);
    expect(h2h[0].sharpLabel).toBe("Pinnacle + Betfair");
    const sum = h2h.reduce((total, leg) => total.plus(leg.sharpP!), new Decimal(0));
    expect(sum.minus(1).abs().lt("0.00001")).toBe(true);
    const derived = legs.find((leg) => leg.pick === "Arsenal or draw");
    expect(derived?.sharpLabel).toBe("Derived from 1X2");
    expect(derived?.market).toBe("double_chance");
  });
});

describe("poisson stub", () => {
  it("is not available in v1", () => {
    expect(() => poissonScoreline()).toThrow(/not part of v1/);
  });
});
