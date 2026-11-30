import { sportyHeaders } from "./catalog";
import { shareCodeUrl } from "./share";

/**
 * Reading a SportyBet share code is anonymous and returns one row per leg:
 * { data: { outcomes: [{ homeTeamName, awayTeamName, estimateStartTime,
 *   markets: [{ desc, outcomes: [{ desc, odds }] }] }] } }
 * The same endpoint the book page loads a code from. No key, no stake.
 */

export type DecodedLeg = {
  home: string;
  away: string;
  market: string;
  pick: string;
  odds: string;
  kickoff: string | null;
  competition: string;
};

export type DecodeOutcome = { status: number; legs: DecodedLeg[]; error?: string };

type RawOutcome = { desc?: unknown; odds?: unknown; isActive?: unknown };
type RawMarket = { desc?: unknown; name?: unknown; outcomes?: RawOutcome[] };
type RawEvent = {
  homeTeamName?: unknown;
  awayTeamName?: unknown;
  estimateStartTime?: unknown;
  categoryName?: unknown;
  tournamentName?: unknown;
  markets?: RawMarket[];
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseShareCode(payload: unknown): { legs: DecodedLeg[] } | { error: string } {
  const root = payload as { bizCode?: unknown; message?: unknown; data?: { outcomes?: unknown } } | null;
  if (!root || root.bizCode !== 10000 || !root.data) {
    return { error: text(root?.message) || "SportyBet didn't recognise that code." };
  }
  const rows = Array.isArray(root.data.outcomes) ? (root.data.outcomes as RawEvent[]) : [];
  const legs: DecodedLeg[] = [];
  for (const event of rows) {
    if (typeof event.homeTeamName !== "string" || typeof event.awayTeamName !== "string") continue;
    const market = (event.markets ?? []).find((item) => Array.isArray(item.outcomes) && item.outcomes.length > 0);
    const outcome = market?.outcomes?.find((item) => String(item.isActive ?? 1) !== "0") ?? market?.outcomes?.[0];
    if (!market || !outcome) continue;
    const odds = typeof outcome.odds === "number" ? String(outcome.odds) : text(outcome.odds);
    const kickoffMs = Number(event.estimateStartTime);
    legs.push({
      home: event.homeTeamName,
      away: event.awayTeamName,
      market: text(market.desc) || text(market.name),
      pick: text(outcome.desc),
      odds: /^\d+(\.\d+)?$/.test(odds) ? odds : "",
      kickoff: Number.isFinite(kickoffMs) && kickoffMs > 0 ? new Date(kickoffMs).toISOString() : null,
      competition: [text(event.categoryName), text(event.tournamentName)].filter(Boolean).join(" · "),
    });
  }
  if (legs.length === 0) return { error: "That code is empty, or every leg in it has already kicked off." };
  legs.sort((a, b) => (a.kickoff ?? "").localeCompare(b.kickoff ?? ""));
  return { legs };
}

export async function decodeShareCode(code: string, fetchImpl: typeof fetch = fetch): Promise<DecodeOutcome> {
  try {
    const response = await fetchImpl(shareCodeUrl(code), {
      headers: sportyHeaders(),
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      return {
        status: 502,
        legs: [],
        error:
          response.status === 401 || response.status === 403
            ? "SportyBet blocked this network (403). Open the code in SportyBet instead."
            : "SportyBet didn't answer.",
      };
    }
    const parsed = parseShareCode(await response.json().catch(() => null));
    if ("error" in parsed) return { status: 422, legs: [], error: parsed.error };
    return { status: 200, legs: parsed.legs };
  } catch {
    return { status: 502, legs: [], error: "SportyBet didn't answer." };
  }
}
