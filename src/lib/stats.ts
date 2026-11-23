import { D, Decimal } from "./math/decimal";

export type LegResult = "pending" | "won" | "lost" | "void";
export type SlipStatus = "pending" | "won" | "lost" | "void";

export type StatsSlip = {
  stake: string;
  odds: string;
  status: SlipStatus;
  legs: Array<{ result: LegResult }>;
};

export type RecordStats = {
  staked: Decimal;
  profit: Decimal;
  roi: Decimal | null;
  slipsWon: number;
  slipsSettled: number;
  picksWon: number;
  picksSettled: number;
};

/**
 * Settled win/loss slips only. Pending is left out.
 * A void slip returns the stake and is left out of ROI and hit rate.
 * A void leg inside a won or lost slip is left out of the pick hit rate.
 */
export function recordStats(slips: StatsSlip[]): RecordStats {
  const counted = slips.filter((slip) => slip.status === "won" || slip.status === "lost");
  let staked = new Decimal(0);
  let returned = new Decimal(0);
  let slipsWon = 0;
  let picksWon = 0;
  let picksSettled = 0;

  for (const slip of counted) {
    const stake = D(slip.stake);
    staked = staked.plus(stake);
    if (slip.status === "won") {
      slipsWon += 1;
      returned = returned.plus(stake.mul(D(slip.odds)));
    }
    for (const leg of slip.legs) {
      if (leg.result === "won") {
        picksWon += 1;
        picksSettled += 1;
      } else if (leg.result === "lost") {
        picksSettled += 1;
      }
    }
  }

  const profit = returned.minus(staked);
  return {
    staked,
    profit,
    roi: staked.gt(0) ? profit.div(staked) : null,
    slipsWon,
    slipsSettled: counted.length,
    picksWon,
    picksSettled,
  };
}
