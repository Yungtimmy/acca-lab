/**
 * Stub for a later goals model.
 * v1's model probability is the de-vigged Pinnacle / Betfair consensus
 * (or a founder override). odds_snapshots.model_p and model_name are there
 * so a Poisson or xG probability can be stored beside the sharp price
 * without reshaping the slip tables.
 */
export function poissonScoreline(): never {
  throw new Error("Poisson model is not part of v1");
}
