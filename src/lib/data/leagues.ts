export type LeagueTier = "lower" | "top" | "europe";

export type LeagueConfig = {
  id: string;
  name: string;
  country: string;
  oddsApiKey: string;
  apiFootballId: number;
  tier: LeagueTier;
  /**
   * Considered on every ingest. Odds are requested only when the free events
   * list shows a game inside the 7-day board. Ligue 1 stays off.
   */
  dailyPoll: boolean;
};

/** Lower leagues first, then the top four, then the European cups. */
export const LEAGUES: LeagueConfig[] = [
  { id: "championship", name: "Championship", country: "England", oddsApiKey: "soccer_efl_champ", apiFootballId: 40, tier: "lower", dailyPoll: true },
  { id: "league1", name: "League One", country: "England", oddsApiKey: "soccer_england_league1", apiFootballId: 41, tier: "lower", dailyPoll: true },
  { id: "league2", name: "League Two", country: "England", oddsApiKey: "soccer_england_league2", apiFootballId: 42, tier: "lower", dailyPoll: true },
  { id: "bundesliga2", name: "2. Bundesliga", country: "Germany", oddsApiKey: "soccer_germany_bundesliga2", apiFootballId: 79, tier: "lower", dailyPoll: true },
  { id: "serieb", name: "Serie B", country: "Italy", oddsApiKey: "soccer_italy_serie_b", apiFootballId: 136, tier: "lower", dailyPoll: true },
  { id: "segunda", name: "Segunda", country: "Spain", oddsApiKey: "soccer_spain_segunda_division", apiFootballId: 141, tier: "lower", dailyPoll: true },
  { id: "eredivisie", name: "Eredivisie", country: "Netherlands", oddsApiKey: "soccer_netherlands_eredivisie", apiFootballId: 88, tier: "lower", dailyPoll: true },
  { id: "primeira", name: "Primeira Liga", country: "Portugal", oddsApiKey: "soccer_portugal_primeira_liga", apiFootballId: 94, tier: "lower", dailyPoll: true },
  { id: "epl", name: "Premier League", country: "England", oddsApiKey: "soccer_epl", apiFootballId: 39, tier: "top", dailyPoll: true },
  { id: "laliga", name: "La Liga", country: "Spain", oddsApiKey: "soccer_spain_la_liga", apiFootballId: 140, tier: "top", dailyPoll: true },
  { id: "bundesliga", name: "Bundesliga", country: "Germany", oddsApiKey: "soccer_germany_bundesliga", apiFootballId: 78, tier: "top", dailyPoll: true },
  { id: "seriea", name: "Serie A", country: "Italy", oddsApiKey: "soccer_italy_serie_a", apiFootballId: 135, tier: "top", dailyPoll: true },
  { id: "ligue1", name: "Ligue 1", country: "France", oddsApiKey: "soccer_france_ligue_one", apiFootballId: 61, tier: "top", dailyPoll: false },
  { id: "ucl", name: "Champions League", country: "Europe", oddsApiKey: "soccer_uefa_champs_league", apiFootballId: 2, tier: "europe", dailyPoll: true },
  { id: "uel", name: "Europa League", country: "Europe", oddsApiKey: "soccer_uefa_europa_league", apiFootballId: 3, tier: "europe", dailyPoll: true },
  { id: "uecl", name: "Conference League", country: "Europe", oddsApiKey: "soccer_uefa_europa_conference_league", apiFootballId: 848, tier: "europe", dailyPoll: true },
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
