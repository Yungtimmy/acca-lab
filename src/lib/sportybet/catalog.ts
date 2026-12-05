import { dcSideFromIds, type DcSide } from "./ids";

export const SPORTY_ORIGIN = "https://www.sportybet.com";
export const SPORTY_API = `${SPORTY_ORIGIN}/api/ng`;

const PAGE_SIZE = 100;
const MAX_PAGES = 5;

export type SportyDcPrice = {
  side: DcSide;
  odds: string;
  outcomeId: string;
};

export type SportyEvent = {
  eventId: string;
  tournamentId: string;
  tournament: string;
  home: string;
  away: string;
  kickoffMs: number;
  prices: SportyDcPrice[];
};

export class SportyHttpError extends Error {
  status: number;
  constructor(status: number) {
    super(`SportyBet returned HTTP ${status}`);
    this.status = status;
  }
}

export const SPORTY_PAGE = `${SPORTY_ORIGIN}/ng/`;

export function sportyHeaders(json = false): Record<string, string> {
  return {
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "en-NG,en;q=0.9",
    Origin: SPORTY_ORIGIN,
    Referer: SPORTY_PAGE,
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
}

/**
 * Prematch fixture list for one tournament. Market 1 is only the list; prices come from /event.
 * An unfiltered pcUpcomingEvents call only returns top-flight games on page 1,
 * so every request names a tournament. commonThumbnailEvents is a live list,
 * and wapConfigurableEventsByOrder is blocked from datacentre addresses.
 */
export function upcomingUrl(tournamentId: string, page: number): string {
  if (!/^sr:tournament:\d+$/.test(tournamentId)) {
    throw new Error("SportyBet catalogue needs a tournament id");
  }
  const url = new URL(`${SPORTY_API}/factsCenter/pcUpcomingEvents`);
  url.searchParams.set("sportId", "sr:sport:1");
  url.searchParams.set("marketId", "1");
  url.searchParams.set("pageSize", String(PAGE_SIZE));
  url.searchParams.set("pageNum", String(page));
  url.searchParams.set("tournamentId", tournamentId);
  return url.toString();
}

type RawOutcome = { id?: string; odds?: string; isActive?: number; desc?: string };
type RawMarket = { id?: string; status?: number | string; outcomes?: RawOutcome[] };
type RawEvent = {
  eventId?: string;
  homeTeamName?: string;
  awayTeamName?: string;
  estimateStartTime?: number;
  status?: number | string;
  matchStatus?: string;
  markets?: RawMarket[];
};
type RawTournament = { id?: string; name?: string; events?: RawEvent[] };

export function parseUpcoming(payload: unknown, tournamentId: string): { total: number; events: SportyEvent[] } {
  const body = payload as { bizCode?: number; data?: { totalNum?: number; tournaments?: RawTournament[] } };
  if (!body || body.bizCode !== 10000 || !body.data) return { total: 0, events: [] };
  const total = Number(body.data.totalNum ?? 0);
  const events: SportyEvent[] = [];
  for (const tour of body.data.tournaments ?? []) {
    if (tour.id && tour.id !== tournamentId) continue;
    for (const event of tour.events ?? []) {
      const parsed = parseEvent(event, tour.id || tournamentId, tour.name || "");
      if (parsed) events.push(parsed);
    }
  }
  return { total, events };
}

function parseEvent(event: RawEvent, tournamentId: string, tournament: string): SportyEvent | null {
  if (!event.eventId || !event.eventId.startsWith("sr:match:")) return null;
  if (!event.homeTeamName || !event.awayTeamName) return null;
  if (event.status !== undefined && String(event.status) !== "0") return null;
  if (event.matchStatus && event.matchStatus !== "Not start") return null;
  const kickoffMs = Number(event.estimateStartTime);
  if (!Number.isFinite(kickoffMs)) return null;
  const prices: SportyDcPrice[] = [];
  for (const market of event.markets ?? []) {
    if (String(market.id) !== "10") continue;
    if (market.status !== undefined && String(market.status) !== "0") continue;
    for (const outcome of market.outcomes ?? []) {
      if (outcome.isActive === 0) continue;
      const side = dcSideFromIds("10", String(outcome.id ?? ""));
      const odds = outcome.odds;
      if (!side || !odds || !/^\d+(\.\d+)?$/.test(odds) || Number(odds) <= 1) continue;
      prices.push({ side, odds, outcomeId: String(outcome.id) });
    }
  }
  if (prices.length === 0) return null;
  return { eventId: event.eventId, tournamentId, tournament, home: event.homeTeamName, away: event.awayTeamName, kickoffMs, prices };
}

export type ListedEvent = {
  eventId: string;
  tournamentId: string;
  home: string;
  away: string;
  kickoffMs: number;
};

/** Fixture list only. Prices are read later from /factsCenter/event. */
export function parseListed(payload: unknown, tournamentId: string): ListedEvent[] {
  const body = payload as { bizCode?: number; data?: { tournaments?: RawTournament[] } };
  if (!body || body.bizCode !== 10000) return [];
  const events: ListedEvent[] = [];
  for (const tour of body.data?.tournaments ?? []) {
    if (tour.id && tour.id !== tournamentId) continue;
    for (const event of tour.events ?? []) {
      if (!event.eventId?.startsWith("sr:match:") || !event.homeTeamName || !event.awayTeamName) continue;
      if (event.status !== undefined && String(event.status) !== "0") continue;
      if (event.matchStatus && event.matchStatus !== "Not start") continue;
      const kickoffMs = Number(event.estimateStartTime);
      if (!Number.isFinite(kickoffMs) || kickoffMs < Date.now() - 2 * 60 * 1000) continue;
      events.push({
        eventId: event.eventId,
        tournamentId,
        home: event.homeTeamName,
        away: event.awayTeamName,
        kickoffMs,
      });
    }
  }
  return events;
}

export async function fetchListed(tournamentId: string, fetchImpl: typeof fetch = fetch): Promise<ListedEvent[]> {
  const response = await fetchImpl(upcomingUrl(tournamentId, 1), {
    headers: sportyHeaders(),
    cache: "no-store",
    credentials: "omit",
  });
  if (!response.ok) throw new SportyHttpError(response.status);
  return parseListed(await response.json(), tournamentId);
}

export async function fetchTournamentDc(tournamentId: string, fetchImpl: typeof fetch = fetch): Promise<SportyEvent[]> {
  const collected: SportyEvent[] = [];
  const seen = new Set<string>();
  let total = Number.POSITIVE_INFINITY;
  for (let page = 1; page <= MAX_PAGES && collected.length < total; page += 1) {
    const response = await fetchImpl(upcomingUrl(tournamentId, page), {
      headers: sportyHeaders(),
      cache: "no-store",
      credentials: "omit",
    });
    if (!response.ok) {
      if (page === 1) throw new SportyHttpError(response.status);
      break;
    }
    const payload = (await response.json()) as unknown;
    const parsed = parseUpcoming(payload, tournamentId);
    total = parsed.total || parsed.events.length;
    if (parsed.events.length === 0) break;
    for (const event of parsed.events) {
      if (seen.has(event.eventId)) continue;
      seen.add(event.eventId);
      collected.push(event);
    }
  }
  return collected;
}

const eventCache = new Map<string, { at: number; markets: unknown }>();
const EVENT_TTL_MS = 10 * 60 * 1000;

export function eventUrl(eventId: string): string {
  if (!/^sr:match:\d+$/.test(eventId)) throw new Error("Bad event id");
  const url = new URL(`${SPORTY_API}/factsCenter/event`);
  url.searchParams.set("eventId", eventId);
  return url.toString();
}

/** Full market list for one event. Cached for ten minutes so a build does not refetch it. */
export async function fetchEventMarkets(eventId: string, fetchImpl: typeof fetch = fetch): Promise<unknown[]> {
  const cached = eventCache.get(eventId);
  if (cached && Date.now() - cached.at < EVENT_TTL_MS) return cached.markets as unknown[];
  const response = await fetchImpl(eventUrl(eventId), { headers: sportyHeaders(), cache: "no-store", credentials: "omit" });
  if (!response.ok) throw new SportyHttpError(response.status);
  const body = (await response.json()) as { bizCode?: number; data?: { markets?: unknown[] } };
  const markets = body.bizCode === 10000 && Array.isArray(body.data?.markets) ? body.data.markets : [];
  eventCache.set(eventId, { at: Date.now(), markets });
  return markets;
}

export function clearEventCache(): void {
  eventCache.clear();
}

export async function fetchLeagueEvents(
  tournamentIds: string[],
  fetchImpl: typeof fetch = fetch,
): Promise<{ events: SportyEvent[]; blocked: boolean }> {
  const unique = [...new Set(tournamentIds)];
  const events: SportyEvent[] = [];
  let blocked = false;
  let cursor = 0;
  async function worker() {
    while (cursor < unique.length) {
      const index = cursor;
      cursor += 1;
      const tournamentId = unique[index];
      try {
        const rows = await fetchTournamentDc(tournamentId, fetchImpl);
        events.push(...rows);
      } catch (error) {
        if (error instanceof SportyHttpError && (error.status === 403 || error.status === 401)) blocked = true;
        else console.info(`sportybet catalogue failed: ${tournamentId}`);
      }
    }
  }
  const workers = Math.min(3, unique.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return { events, blocked };
}

export type SportListedEvent = ListedEvent & { tournament: string };

/** Fixture list for a whole sport, across every league SportyBet groups under it. */
export function sportUpcomingUrl(sportId: string, page: number): string {
  if (!/^sr:sport:\d+$/.test(sportId)) throw new Error("SportyBet catalogue needs a sport id");
  const url = new URL(`${SPORTY_API}/factsCenter/pcUpcomingEvents`);
  url.searchParams.set("sportId", sportId);
  url.searchParams.set("marketId", "1");
  url.searchParams.set("pageSize", String(PAGE_SIZE));
  url.searchParams.set("pageNum", String(page));
  return url.toString();
}

export function parseSportListed(payload: unknown, sportId: string): SportListedEvent[] {
  const body = payload as { bizCode?: number; data?: { tournaments?: RawTournament[] } };
  if (!body || body.bizCode !== 10000) return [];
  const events: SportListedEvent[] = [];
  for (const tour of body.data?.tournaments ?? []) {
    for (const event of tour.events ?? []) {
      if (!event.eventId?.startsWith("sr:match:") || !event.homeTeamName || !event.awayTeamName) continue;
      if (event.status !== undefined && String(event.status) !== "0") continue;
      if (event.matchStatus && event.matchStatus !== "Not start") continue;
      const kickoffMs = Number(event.estimateStartTime);
      if (!Number.isFinite(kickoffMs) || kickoffMs < Date.now() - 2 * 60 * 1000) continue;
      events.push({
        eventId: event.eventId,
        tournamentId: tour.id || sportId,
        tournament: tour.name || "",
        home: event.homeTeamName,
        away: event.awayTeamName,
        kickoffMs,
      });
    }
  }
  return events;
}

export async function fetchSportListed(sportId: string, fetchImpl: typeof fetch = fetch): Promise<SportListedEvent[]> {
  const response = await fetchImpl(sportUpcomingUrl(sportId, 1), {
    headers: sportyHeaders(),
    cache: "no-store",
    credentials: "omit",
  });
  if (!response.ok) throw new SportyHttpError(response.status);
  return parseSportListed(await response.json(), sportId);
}
