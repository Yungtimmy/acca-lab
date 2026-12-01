import { describe, expect, it, vi } from "vitest";
import { LEAGUES } from "@/lib/data/leagues";
import type { SportyEvent } from "./catalog";
import { upcomingUrl } from "./catalog";
import { dcSideFromPick, logUnmatched, matchFixtures, type SharpFixture } from "./match";
import { sameTeam } from "./names";
import { sportyTournamentId } from "./tournaments";

const kickoff = "2026-11-24T19:45:00.000Z";

function fixture(overrides: Partial<SharpFixture> = {}): SharpFixture {
  return {
    fixtureId: "fix-1",
    leagueId: "championship",
    league: "Championship",
    home: "Norwich City",
    away: "Queens Park Rangers",
    kickoff,
    sides: { "1X": { sharpP: "0.70", sharpLabel: "Derived from 1X2" } },
    ...overrides,
  };
}

function event(overrides: Partial<SportyEvent> = {}): SportyEvent {
  return {
    eventId: "sr:match:72340064",
    tournamentId: "sr:tournament:18",
    tournament: "Championship",
    home: "Norwich",
    away: "Queens Park Rangers",
    kickoffMs: Date.parse(kickoff),
    prices: [{ side: "1X", odds: "1.31", outcomeId: "9" }],
    ...overrides,
  };
}

describe("team matching", () => {
  it("folds aliases and a trailing club suffix", () => {
    expect(sameTeam("Man Utd", "Manchester United")).toBe(true);
    expect(sameTeam("Wolves", "Wolverhampton Wanderers")).toBe(true);
    expect(sameTeam("QPR", "Queens Park Rangers")).toBe(true);
    expect(sameTeam("West Ham", "West Ham United")).toBe(true);
    expect(sameTeam("Norwich", "Norwich City")).toBe(true);
    expect(sameTeam("Manchester United", "Manchester City")).toBe(false);
    expect(sameTeam("Sheffield United", "Sheffield Wednesday")).toBe(false);
    expect(sameTeam("Sheffield Utd", "Sheffield United")).toBe(true);
    expect(sameTeam("Brighton", "Brighton and Hove Albion")).toBe(true);
  });

  it("reads a derived Double Chance pick", () => {
    expect(dcSideFromPick("Norwich City or draw", "Norwich City", "Queens Park Rangers")).toBe("1X");
    expect(dcSideFromPick("Draw or Queens Park Rangers", "Norwich City", "Queens Park Rangers")).toBe("X2");
    expect(dcSideFromPick("Man City or draw", "Manchester City", "Fulham")).toBe("1X");
    expect(dcSideFromPick("Home or away", "Norwich City", "Queens Park Rangers")).toBe("12");
  });

  it("matches on names, kickoff, and league, and logs the miss", () => {
    const close = matchFixtures([fixture()], [event({ kickoffMs: Date.parse(kickoff) + 10 * 60 * 1000 })]);
    expect(close.matches).toHaveLength(1);
    expect(close.matches[0].eventId).toBe("sr:match:72340064");
    expect(close.unmatched).toHaveLength(0);

    const late = matchFixtures([fixture()], [event({ kickoffMs: Date.parse(kickoff) + 20 * 60 * 1000 })]);
    expect(late.matches).toHaveLength(0);
    expect(late.unmatched[0].reason).toBe("no-event");

    const otherLeague = matchFixtures([fixture()], [event({ tournamentId: "sr:tournament:17" })]);
    expect(otherLeague.matches).toHaveLength(0);

    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    logUnmatched(late.unmatched);
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("sportybet unmatched: Championship Norwich City vs Queens Park Rangers"));
    spy.mockRestore();
  });

  it("asks for Double Chance prices one tournament at a time", () => {
    const url = upcomingUrl("sr:tournament:18", 1);
    expect(url).toContain("/factsCenter/pcUpcomingEvents");
    expect(url).toContain("sportId=sr%3Asport%3A1");
    expect(url).toContain("marketId=1");
    expect(url).toContain("pageSize=100");
    expect(url).toContain("pageNum=1");
    expect(url).toContain("tournamentId=sr%3Atournament%3A18");
    expect(url).not.toContain("liveOrPrematchEvents");
    expect(url).not.toContain("commonThumbnailEvents");
    expect(url).not.toContain("wapConfigurableEventsByOrder");
    expect(() => upcomingUrl("", 1)).toThrow(/tournament id/);
    for (const league of LEAGUES) {
      expect(sportyTournamentId(league.id)).toMatch(/^sr:tournament:\d+$/);
    }
    expect(sportyTournamentId("championship")).toBe("sr:tournament:18");
  });
});
