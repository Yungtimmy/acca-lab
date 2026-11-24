import { devigMultiplicative, deriveDoubleChance, exchangeMidOdds } from "@/lib/math/devig";
import { Decimal } from "@/lib/math/decimal";
import type { BoardLeg, CreditSnapshot, MarketKey } from "./types";
import { leagueByOddsKey } from "./leagues";
import { fetchWithSingleBackoff, readOddsCredits } from "./fresh";

export type OddsOutcome = { name: string; price: number | string; point?: number | string };
export type OddsMarket = { key: string; outcomes: OddsOutcome[] };
export type OddsBookmaker = { key: string; title?: string; markets: OddsMarket[] };
export type OddsEvent = {
  id: string;
  sport_key: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers?: OddsBookmaker[];
};

const SHARP = new Set(["pinnacle", "betfair_ex_eu", "betfair_ex_uk"]);

function priceOf(value: number | string): Decimal {
  return new Decimal(typeof value === "number" ? value.toString() : value);
}

function lineText(point: Decimal): string {
  const trimmed = point.abs().toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
  return point.isNeg() ? `-${trimmed}` : `+${trimmed}`;
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function bookLabel(keys: string[]): string {
  const pinnacle = keys.includes("pinnacle");
  const betfair = keys.some((key) => key.startsWith("betfair"));
  if (pinnacle && betfair) return "Pinnacle + Betfair";
  if (pinnacle) return "Pinnacle";
  if (betfair) return "Betfair";
  return "No sharp line";
}

type Priced = { name: string; point?: Decimal; prob: Decimal };

function outcomesFor(book: OddsBookmaker, market: string): OddsOutcome[] {
  return book.markets.find((item) => item.key === market)?.outcomes ?? [];
}

function sharpBooks(event: OddsEvent): OddsBookmaker[] {
  return (event.bookmakers ?? []).filter((book) => SHARP.has(book.key));
}

function midOrBack(book: OddsBookmaker, market: string, name: string, point?: Decimal): Decimal | null {
  const backs = outcomesFor(book, market).filter((outcome) => {
    if (outcome.name !== name) return false;
    if (point === undefined || outcome.point === undefined) return point === undefined;
    return priceOf(outcome.point).eq(point);
  });
  if (backs.length === 0) return null;
  const back = priceOf(backs[0].price);
  const layMarket = market === "h2h" ? "h2h_lay" : null;
  if (!layMarket) return back;
  const lay = outcomesFor(book, layMarket).find((outcome) => outcome.name === name);
  if (!lay) return back;
  return exchangeMidOdds(back, priceOf(lay.price));
}

function consensus(groups: Priced[][]): Map<string, Decimal> {
  const names = groups[0].map((item) => item.name);
  const result = new Map<string, Decimal>();
  names.forEach((name, index) => {
    const total = groups.reduce((sum, group) => sum.plus(group[index].prob), new Decimal(0));
    result.set(name, total.div(groups.length));
  });
  return result;
}

function devigBook(outcomes: Array<{ name: string; price: Decimal; point?: Decimal }>): Priced[] | null {
  if (outcomes.length < 2) return null;
  const fair = devigMultiplicative(outcomes.map((outcome) => outcome.price));
  return outcomes.map((outcome, index) => ({ name: outcome.name, point: outcome.point, prob: fair[index] }));
}

function pushLeg(
  legs: BoardLeg[],
  event: OddsEvent,
  market: MarketKey,
  pick: string,
  line: string | null,
  sharpP: string | null,
  sharpLabel: string,
  order: number,
): void {
  const league = leagueByOddsKey(event.sport_key);
  legs.push({
    id: `${event.id}:${market}:${slug(pick)}:${line ?? "na"}`,
    fixtureId: event.id,
    leagueId: league?.id ?? event.sport_key,
    league: league?.name ?? event.sport_key,
    home: event.home_team,
    away: event.away_team,
    kickoff: event.commence_time,
    market,
    pick,
    line,
    sharpP,
    sharpLabel,
    bookieOdds: null,
    featured: true,
    example: false,
    boardOrder: order,
    slipOrder: order,
  });
}

export function legsFromOddsEvents(events: OddsEvent[]): BoardLeg[] {
  const legs: BoardLeg[] = [];
  let order = 0;
  for (const event of events) {
    const books = sharpBooks(event);
    const h2h = devigNamed(books, "h2h");
    if (h2h) {
      for (const [name, prob] of h2h.probs) {
        const pick = name.toLowerCase() === "draw" ? "Draw" : name;
        pushLeg(legs, event, "h2h", pick, null, prob.toFixed(6), h2h.label, order++);
      }
      const home = h2h.probs.get(event.home_team);
      const away = h2h.probs.get(event.away_team);
      const draw = [...h2h.probs.entries()].find(([name]) => name.toLowerCase() === "draw")?.[1];
      if (home && away && draw) {
        const derived = deriveDoubleChance(home, draw, away);
        const apiDc = devigNamed(books, "double_chance");
        if (!apiDc) {
          pushLeg(legs, event, "double_chance", `${event.home_team} or draw`, null, derived.homeOrDraw.toFixed(6), "Derived from 1X2", order++);
          pushLeg(legs, event, "double_chance", `${event.away_team} or draw`, null, derived.awayOrDraw.toFixed(6), "Derived from 1X2", order++);
          pushLeg(legs, event, "double_chance", `${event.home_team} or ${event.away_team}`, null, derived.homeOrAway.toFixed(6), "Derived from 1X2", order++);
        }
      }
    }

    const dc = devigNamed(books, "double_chance");
    if (dc) {
      for (const [name, prob] of dc.probs) {
        pushLeg(legs, event, "double_chance", prettyDoubleChance(name, event), null, prob.toFixed(6), dc.label, order++);
      }
    }

    for (const market of ["spreads", "alternate_spreads"] as const) {
      for (const group of lineGroups(books, market)) {
        for (const [name, prob] of group.probs) {
          const point = group.points.get(name);
          const pick = point ? `${name} ${lineText(point)}` : name;
          pushLeg(legs, event, "spreads", pick, point ? point.toFixed(2) : null, prob.toFixed(6), group.label, order++);
        }
      }
    }

    for (const market of ["totals", "alternate_totals"] as const) {
      for (const group of lineGroups(books, market)) {
        const point = [...group.points.values()][0];
        for (const [name, prob] of group.probs) {
          const total = point ? point.abs().toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1") : "";
          const pick = total ? `${name} ${total}` : name;
          pushLeg(legs, event, "totals", pick, point ? point.abs().toFixed(2) : null, prob.toFixed(6), group.label, order++);
        }
      }
    }

    const btts = devigNamed(books, "btts");
    if (btts) {
      for (const [name, prob] of btts.probs) {
        pushLeg(legs, event, "btts", name, null, prob.toFixed(6), btts.label, order++);
      }
    }
  }
  return legs;
}

function prettyDoubleChance(name: string, event: OddsEvent): string {
  const text = name.replace(/\s*\/\s*/g, " or ").replace(/Home/gi, event.home_team).replace(/Away/gi, event.away_team);
  return text.replace(/\bDraw\b/g, "draw");
}

function devigNamed(books: OddsBookmaker[], market: string): { probs: Map<string, Decimal>; label: string } | null {
  const priced: Priced[][] = [];
  const used: string[] = [];
  for (const book of books) {
    const raw = outcomesFor(book, market);
    if (raw.length < 2) continue;
    const outcomes = raw.map((outcome) => ({
      name: outcome.name,
      price: midOrBack(book, market, outcome.name) ?? priceOf(outcome.price),
    }));
    const fair = devigBook(outcomes);
    if (!fair) continue;
    priced.push(fair);
    used.push(book.key);
  }
  if (priced.length === 0) return null;
  const aligned = alignNames(priced);
  if (!aligned) return null;
  return { probs: consensus(aligned), label: bookLabel(used) };
}

function alignNames(groups: Priced[][]): Priced[][] | null {
  const names = groups[0].map((item) => item.name);
  const aligned: Priced[][] = [];
  for (const group of groups) {
    const next: Priced[] = [];
    for (const name of names) {
      const found = group.find((item) => item.name === name);
      if (!found) return null;
      next.push(found);
    }
    aligned.push(next);
  }
  return aligned;
}

function lineGroups(books: OddsBookmaker[], market: string): Array<{ probs: Map<string, Decimal>; points: Map<string, Decimal>; label: string }> {
  const keys = new Set<string>();
  for (const book of books) {
    for (const outcome of outcomesFor(book, market)) {
      if (outcome.point === undefined) continue;
      keys.add(priceOf(outcome.point).abs().toFixed(2));
    }
  }
  const groups = [];
  for (const key of keys) {
    const priced: Priced[][] = [];
    const used: string[] = [];
    const points = new Map<string, Decimal>();
    for (const book of books) {
      const raw = outcomesFor(book, market).filter((outcome) => outcome.point !== undefined && priceOf(outcome.point).abs().toFixed(2) === key);
      if (raw.length < 2) continue;
      const outcomes = raw.map((outcome) => ({ name: outcome.name, price: priceOf(outcome.price), point: priceOf(outcome.point!) }));
      const fair = devigBook(outcomes);
      if (!fair) continue;
      for (const outcome of outcomes) {
        if (outcome.point) points.set(outcome.name, outcome.point);
      }
      priced.push(fair);
      used.push(book.key);
    }
    const aligned = priced.length ? alignNames(priced) : null;
    if (!aligned) continue;
    groups.push({ probs: consensus(aligned), points, label: bookLabel(used) });
  }
  return groups;
}

/** Event list. The Odds API v4 docs say this endpoint does not count against the quota. */
export function eventsUrl(sportKey: string, apiKey: string): string {
  const url = new URL(`https://api.the-odds-api.com/v4/sports/${sportKey}/events`);
  url.searchParams.set("apiKey", apiKey);
  url.searchParams.set("dateFormat", "iso");
  return url.toString();
}

export async function fetchEvents(
  url: string,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
): Promise<Array<{ commence_time: string }> | null> {
  try {
    const result = await fetchWithSingleBackoff(url, undefined, fetchImpl, sleep);
    if (!result.response.ok) return null;
    const body = (await result.response.json()) as Array<{ commence_time?: string }>;
    if (!Array.isArray(body)) return null;
    return body.filter((event): event is { commence_time: string } => typeof event.commence_time === "string");
  } catch (error) {
    console.error("events list failed", error);
    return null;
  }
}

export function oddsUrl(sportKey: string, apiKey: string, markets: string): string {
  const url = new URL(`https://api.the-odds-api.com/v4/sports/${sportKey}/odds`);
  url.searchParams.set("apiKey", apiKey);
  url.searchParams.set("regions", "eu");
  url.searchParams.set("markets", markets);
  url.searchParams.set("bookmakers", "pinnacle,betfair_ex_eu");
  url.searchParams.set("oddsFormat", "decimal");
  url.searchParams.set("dateFormat", "iso");
  return url.toString();
}

export function eventOddsUrl(sportKey: string, eventId: string, apiKey: string): string {
  const url = new URL(`https://api.the-odds-api.com/v4/sports/${sportKey}/events/${eventId}/odds`);
  url.searchParams.set("apiKey", apiKey);
  url.searchParams.set("regions", "eu");
  url.searchParams.set("markets", "btts,double_chance,alternate_spreads,alternate_totals");
  url.searchParams.set("bookmakers", "pinnacle,betfair_ex_eu");
  url.searchParams.set("oddsFormat", "decimal");
  url.searchParams.set("dateFormat", "iso");
  return url.toString();
}

export async function fetchOdds(
  url: string,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
): Promise<{ events: OddsEvent[]; credits: CreditSnapshot; rateLimited: boolean; status: number }> {
  const result = await fetchWithSingleBackoff(url, undefined, fetchImpl, sleep);
  const credits = readOddsCredits(result.response.headers);
  if (result.rateLimited || !result.response.ok) {
    return { events: [], credits, rateLimited: result.rateLimited || result.response.status === 429, status: result.response.status };
  }
  const events = (await result.response.json()) as OddsEvent[];
  return { events: Array.isArray(events) ? events : [], credits, rateLimited: false, status: result.response.status };
}
