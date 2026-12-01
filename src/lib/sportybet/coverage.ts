import { MAX_LEGS_PER_LEAGUE, type Gate } from "./gates";

/** Gates the builder can drop a candidate for, in the order the summary shows them. */
export const DROP_KEYS = [
  "no-sharp",
  "value",
  "draw",
  "draw-league",
  "low-goals",
  "short",
  "away-favourite",
  "half",
  "min-sharp",
  "league-cap",
  "event-cap",
] as const;

export type DropKey = (typeof DROP_KEYS)[number];

export const DROP_LABELS: Record<DropKey, string> = {
  "no-sharp": "No sharp match",
  value: "Value",
  draw: "Draw",
  "draw-league": "Draw league",
  "low-goals": "Low goals",
  short: "Short price",
  "away-favourite": "Away favourite",
  half: "1st half",
  "min-sharp": "Min sharp chance",
  "league-cap": "League cap",
  "event-cap": "Not priced",
};

export type DropRow = { key: DropKey; label: string; count: number; note?: string };

export type DropTally = Record<Gate, number> & { candidates: number; kept: number };

export function emptyTally(): DropTally {
  return {
    candidates: 0,
    kept: 0,
    "no-sharp": 0,
    value: 0,
    draw: 0,
    "draw-league": 0,
    "low-goals": 0,
    short: 0,
    "away-favourite": 0,
    half: 0,
  };
}

export function noteDrop(tally: DropTally, dropped: Gate[]): void {
  tally.candidates += 1;
  if (dropped.length === 0) {
    tally.kept += 1;
    return;
  }
  for (const gate of dropped) tally[gate] += 1;
}

/**
 * A fair chance of 75% means fair odds of about 1.33. Six of those stay under a
 * target of 10, so a floor that removes every modelled leg is not applied.
 */
export function applyMinSharp<T extends { fair: boolean; impliedP: string }, G extends { offers: T[] }>(
  groups: G[],
  minSharp: number,
): { groups: G[]; dropped: number; relaxed: boolean } {
  if (!(minSharp > 0)) return { groups, dropped: 0, relaxed: false };
  let dropped = 0;
  let fairKept = 0;
  let fairDropped = 0;
  const next = groups
    .map((group): G => ({
      ...group,
      offers: group.offers.filter((offer) => {
        const chance = Number(offer.impliedP);
        if (Number.isFinite(chance) && chance + 1e-9 >= minSharp) {
          if (offer.fair) fairKept += 1;
          return true;
        }
        dropped += 1;
        if (offer.fair) fairDropped += 1;
        return false;
      }),
    }))
    .filter((group) => group.offers.length > 0);
  if (fairKept === 0 && fairDropped > 0) return { groups, dropped: fairDropped, relaxed: true };
  return { groups: next, dropped, relaxed: false };
}

/** Matches left on the bench once a league already has its selected legs. */
export function leagueCapDrops(leagueIds: string[], selected: boolean[], cap = MAX_LEGS_PER_LEAGUE): number {
  const used = new Map<string, number>();
  leagueIds.forEach((leagueId, index) => {
    if (!selected[index] || !leagueId) return;
    used.set(leagueId, (used.get(leagueId) ?? 0) + 1);
  });
  let drops = 0;
  leagueIds.forEach((leagueId, index) => {
    if (selected[index] || !leagueId) return;
    if ((used.get(leagueId) ?? 0) >= cap) drops += 1;
  });
  return drops;
}

/**
 * Price fixtures that already have a stored sharp 1X2 before the rest.
 * The detail cap used to fill up on the first lower-league page, so a game
 * with stored odds later in the list was never fetched.
 */
export function chooseFixtures<T extends { leagueRank: number }>(
  events: T[],
  matched: (event: T) => boolean,
  cap: number,
): T[] {
  return events
    .map((event, index) => ({ event, index, hit: matched(event) ? 0 : 1 }))
    .sort((a, b) => a.hit - b.hit || a.event.leagueRank - b.event.leagueRank || a.index - b.index)
    .slice(0, cap)
    .map((item) => item.event);
}

export function dropRows(input: {
  gates: DropTally;
  minSharp: number;
  minSharpRelaxed: boolean;
  leagueCap: number;
  eventCap: number;
}): DropRow[] {
  const rows: DropRow[] = [];
  for (const key of DROP_KEYS) {
    if (key === "min-sharp") {
      if (input.minSharp <= 0) continue;
      rows.push({
        key,
        label: DROP_LABELS[key],
        count: input.minSharp,
        note: input.minSharpRelaxed ? "None of the sharp chances cleared the floor, so it was not applied." : undefined,
      });
      continue;
    }
    const count = key === "league-cap" ? input.leagueCap : key === "event-cap" ? input.eventCap : input.gates[key];
    if (count > 0) rows.push({ key, label: DROP_LABELS[key], count });
  }
  return rows.filter((row) => row.count > 0 || row.note);
}
