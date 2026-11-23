import { fetchWithSingleBackoff, readFootballRemaining } from "./fresh";
import { currentFootballSeason, leagueByFootballId, type LeagueConfig } from "./leagues";
import { lagosDate, shiftDate } from "./time";

export type FootballFixture = {
  fixture: { id: number; date: string; status: { short: string } };
  league: { id: number; name: string; season: number };
  teams: { home: { name: string }; away: { name: string } };
  goals: { home: number | null; away: number | null };
};

export function footballStatus(short: string): "scheduled" | "live" | "finished" | "postponed" {
  if (["FT", "AET", "PEN", "AWD", "WO"].includes(short)) return "finished";
  if (["1H", "HT", "2H", "ET", "BT", "P", "LIVE", "INT"].includes(short)) return "live";
  if (["PST", "CANC", "ABD"].includes(short)) return "postponed";
  return "scheduled";
}

export function fixtureWindow(now = new Date()): { from: string; to: string } {
  const today = lagosDate(now);
  return { from: today, to: shiftDate(today, 1) };
}

export async function fetchLeagueFixtures(
  league: LeagueConfig,
  apiKey: string,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
  now = new Date(),
): Promise<{ fixtures: FootballFixture[]; remaining: number | null; limit: number | null; rateLimited: boolean; status: number }> {
  const season = currentFootballSeason(now, process.env.API_FOOTBALL_SEASON);
  const { from, to } = fixtureWindow(now);
  const url = new URL("https://v3.football.api-sports.io/fixtures");
  url.searchParams.set("league", String(league.apiFootballId));
  url.searchParams.set("season", String(season));
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  const result = await fetchWithSingleBackoff(
    url.toString(),
    { headers: { "x-apisports-key": apiKey } },
    fetchImpl,
    sleep,
  );
  const quota = readFootballRemaining(result.response.headers);
  if (result.rateLimited || !result.response.ok) {
    return { fixtures: [], ...quota, rateLimited: result.rateLimited || result.response.status === 429, status: result.response.status };
  }
  const body = (await result.response.json()) as { response?: FootballFixture[]; errors?: unknown };
  return {
    fixtures: body.response ?? [],
    ...quota,
    rateLimited: false,
    status: result.response.status,
  };
}

export function matchFixture(home: string, away: string, kickoff: string, fixtures: FootballFixture[]): FootballFixture | undefined {
  const day = kickoff.slice(0, 10);
  return fixtures.find((fixture) => {
    const sameDay = fixture.fixture.date.slice(0, 10) === day || lagosDate(fixture.fixture.date) === lagosDate(kickoff);
    if (!sameDay) return false;
    return closeName(fixture.teams.home.name, home) && closeName(fixture.teams.away.name, away);
  });
}

function closeName(a: string, b: string): boolean {
  const norm = (value: string) =>
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9 ]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const left = norm(a);
  const right = norm(b);
  if (left === right) return true;
  if (left.length > 4 && (right.includes(left) || left.includes(right))) return true;
  const first = (value: string) => value.split(" ")[0];
  return first(left).length > 3 && first(left) === first(right);
}

export function knownLeague(id: number): LeagueConfig | undefined {
  return leagueByFootballId(id);
}
