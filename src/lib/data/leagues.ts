export type LeagueConfig = {
  id: string;
  name: string;
  country: string;
  oddsApiKey: string;
  apiFootballId: number;
  /** Included in the daily free-tier pull. Four leagues × three markets stays inside 500 credits. */
  dailyPoll: boolean;
};

export const LEAGUES: LeagueConfig[] = [
  { id: "epl", name: "Premier League", country: "England", oddsApiKey: "soccer_epl", apiFootballId: 39, dailyPoll: true },
  { id: "laliga", name: "La Liga", country: "Spain", oddsApiKey: "soccer_spain_la_liga", apiFootballId: 140, dailyPoll: true },
  { id: "bundesliga", name: "Bundesliga", country: "Germany", oddsApiKey: "soccer_germany_bundesliga", apiFootballId: 78, dailyPoll: true },
  { id: "seriea", name: "Serie A", country: "Italy", oddsApiKey: "soccer_italy_serie_a", apiFootballId: 135, dailyPoll: true },
  { id: "ligue1", name: "Ligue 1", country: "France", oddsApiKey: "soccer_france_ligue_one", apiFootballId: 61, dailyPoll: false },
  { id: "ucl", name: "Champions League", country: "Europe", oddsApiKey: "soccer_uefa_champs_league", apiFootballId: 2, dailyPoll: false },
];

export function leagueByOddsKey(sportKey: string): LeagueConfig | undefined {
  return LEAGUES.find((league) => league.oddsApiKey === sportKey);
}

export function leagueByFootballId(id: number): LeagueConfig | undefined {
  return LEAGUES.find((league) => league.apiFootballId === id);
}

/** July–June. November 2026 is the 2026/27 season, so the API season is 2026. */
export function currentFootballSeason(now = new Date(), override?: string | null): number {
  if (override && /^\d{4}$/.test(override)) return Number(override);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "numeric",
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return month >= 7 ? year : year - 1;
}
