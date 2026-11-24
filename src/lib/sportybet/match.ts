import type { SportyEvent } from "./catalog";
import { DC_SIDES, type DcSide } from "./ids";
import { canonicalTeam, expandAliases, foldTeam, sameTeam } from "./names";
import { sportyTournamentId } from "./tournaments";

export const KICKOFF_WINDOW_MS = 15 * 60 * 1000;

export type SharpSide = { sharpP: string; sharpLabel: string };

export type SharpFixture = {
  fixtureId: string;
  leagueId: string;
  league: string;
  home: string;
  away: string;
  kickoff: string;
  sides: Partial<Record<DcSide, SharpSide>>;
};

export type Unmatched = {
  fixtureId: string;
  league: string;
  home: string;
  away: string;
  kickoff: string;
  reason: "no-tournament" | "no-event" | "no-price";
};

export type PricedOutcome = {
  side: DcSide;
  sharpP: string;
  sharpLabel: string;
  odds: string;
  outcomeId: string;
};

export type PricedMatch = {
  fixtureId: string;
  eventId: string;
  leagueId: string;
  league: string;
  home: string;
  away: string;
  kickoff: string;
  outcomes: PricedOutcome[];
};

export function dcSideFromPick(pick: string, home: string, away: string): DcSide | null {
  const text = expandAliases(foldTeam(pick));
  if (text === "1x" || text === "home or draw") return "1X";
  if (text === "x2" || text === "draw or away" || text === "away or draw") return "X2";
  if (text === "12" || text === "home or away") return "12";
  const mentionsDraw = text.split(" ").includes("draw");
  const mentionsHome = mentionsName(text, home);
  const mentionsAway = mentionsName(text, away);
  if (mentionsDraw && mentionsHome && !mentionsAway) return "1X";
  if (mentionsDraw && mentionsAway && !mentionsHome) return "X2";
  if (!mentionsDraw && mentionsHome && mentionsAway) return "12";
  return null;
}

function mentionsName(text: string, name: string): boolean {
  const folded = foldTeam(name);
  const canonical = canonicalTeam(name);
  if (folded && text.includes(folded)) return true;
  return Boolean(canonical && canonical !== folded && text.includes(canonical));
}

export function pickLabel(side: DcSide, home: string, away: string): string {
  if (side === "1X") return `${home} or draw`;
  if (side === "X2") return `Draw or ${away}`;
  return `${home} or ${away}`;
}

export function logUnmatched(rows: Unmatched[]): void {
  for (const row of rows) {
    console.info(`sportybet unmatched: ${row.league} ${row.home} vs ${row.away} ${row.kickoff} (${row.reason})`);
  }
}

export function matchFixtures(
  fixtures: SharpFixture[],
  events: SportyEvent[],
  windowMs = KICKOFF_WINDOW_MS,
): { matches: PricedMatch[]; unmatched: Unmatched[] } {
  const pairs: Array<{ fixture: SharpFixture; event: SportyEvent; delta: number }> = [];
  const unmatched: Unmatched[] = [];

  for (const fixture of fixtures) {
    const tournamentId = sportyTournamentId(fixture.leagueId);
    if (!tournamentId) {
      unmatched.push(unmatchedRow(fixture, "no-tournament"));
      continue;
    }
    const kickoff = new Date(fixture.kickoff).getTime();
    if (!Number.isFinite(kickoff)) {
      unmatched.push(unmatchedRow(fixture, "no-event"));
      continue;
    }
    let found = false;
    for (const event of events) {
      if (event.tournamentId !== tournamentId) continue;
      if (!sameTeam(fixture.home, event.home) || !sameTeam(fixture.away, event.away)) continue;
      const delta = Math.abs(kickoff - event.kickoffMs);
      if (delta > windowMs) continue;
      pairs.push({ fixture, event, delta });
      found = true;
    }
    if (!found) unmatched.push(unmatchedRow(fixture, "no-event"));
  }

  pairs.sort((a, b) => a.delta - b.delta || a.event.eventId.localeCompare(b.event.eventId));
  const usedFixtures = new Set<string>();
  const usedEvents = new Set<string>();
  const matches: PricedMatch[] = [];
  for (const pair of pairs) {
    if (usedFixtures.has(pair.fixture.fixtureId) || usedEvents.has(pair.event.eventId)) continue;
    const outcomes = priceOutcomes(pair.fixture, pair.event);
    usedFixtures.add(pair.fixture.fixtureId);
    usedEvents.add(pair.event.eventId);
    if (outcomes.length === 0) {
      unmatched.push(unmatchedRow(pair.fixture, "no-price"));
      continue;
    }
    matches.push({
      fixtureId: pair.fixture.fixtureId,
      eventId: pair.event.eventId,
      leagueId: pair.fixture.leagueId,
      league: pair.fixture.league,
      home: pair.fixture.home,
      away: pair.fixture.away,
      kickoff: pair.fixture.kickoff,
      outcomes,
    });
  }

  const matchedIds = new Set(matches.map((match) => match.fixtureId));
  const listed = new Set(unmatched.map((row) => row.fixtureId));
  for (const fixture of fixtures) {
    if (matchedIds.has(fixture.fixtureId) || listed.has(fixture.fixtureId)) continue;
    unmatched.push(unmatchedRow(fixture, "no-event"));
  }

  return { matches, unmatched };
}

function priceOutcomes(fixture: SharpFixture, event: SportyEvent): PricedOutcome[] {
  const outcomes: PricedOutcome[] = [];
  for (const side of DC_SIDES) {
    const sharp = fixture.sides[side];
    const price = event.prices.find((item) => item.side === side);
    if (!sharp || !price) continue;
    outcomes.push({
      side,
      sharpP: sharp.sharpP,
      sharpLabel: sharp.sharpLabel,
      odds: price.odds,
      outcomeId: price.outcomeId,
    });
  }
  return outcomes;
}

function unmatchedRow(fixture: SharpFixture, reason: Unmatched["reason"]): Unmatched {
  return {
    fixtureId: fixture.fixtureId,
    league: fixture.league,
    home: fixture.home,
    away: fixture.away,
    kickoff: fixture.kickoff,
    reason,
  };
}
