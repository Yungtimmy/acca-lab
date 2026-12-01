/**
 * Actual divided by predicted hit rate of the highest-fair double-chance side,
 * from scripts/backtest/run.ts. Clipped to 0.80–1.00. Regenerate with that script.
 */
export const LEAGUE_TRUST: Readonly<Record<string, number>> = {
  epl: 1.000,
  championship: 1.000,
  league1: 1.000,
  league2: 0.982,
  bundesliga: 0.998,
  bundesliga2: 0.982,
  seriea: 1.000,
  serieb: 1.000,
  laliga: 1.000,
  segunda: 1.000,
  ligue2: 1.000,
  eredivisie: 1.000,
  primeira: 1.000,
};

export function leagueTrust(leagueId: string): number {
  const weight = LEAGUE_TRUST[leagueId] ?? 1;
  return weight > 0 && weight <= 1 ? weight : 1;
}
