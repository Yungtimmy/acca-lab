/** Sportradar tournament ids SportyBet Nigeria listed on 24 Nov 2026. */
export const SPORTY_TOURNAMENT_BY_LEAGUE: Readonly<Record<string, string>> = {
  championship: "sr:tournament:18",
  league1: "sr:tournament:24",
  league2: "sr:tournament:25",
  bundesliga2: "sr:tournament:44",
  serieb: "sr:tournament:53",
  segunda: "sr:tournament:54",
  eredivisie: "sr:tournament:37",
  primeira: "sr:tournament:238",
  epl: "sr:tournament:17",
  laliga: "sr:tournament:8",
  bundesliga: "sr:tournament:35",
  seriea: "sr:tournament:23",
  ligue1: "sr:tournament:34",
  ucl: "sr:tournament:7",
  uel: "sr:tournament:679",
  uecl: "sr:tournament:34480",
};

export function sportyTournamentId(leagueId: string): string | null {
  return SPORTY_TOURNAMENT_BY_LEAGUE[leagueId] ?? null;
}
