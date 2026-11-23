"use client";

import { useMemo, useState } from "react";
import { Decimal } from "@/lib/math/decimal";
import { formatAmountInput, formatNgn, formatOdds, formatPct } from "@/lib/math/format";
import { payout, profit, timesIn } from "@/lib/math/money";
import { impliedProbability, parseOdds, toAmerican, toFractional, type OddsFormat } from "@/lib/math/odds";
import { priceAcca } from "@/lib/math/acca";

export function ConverterView() {
  const [raw, setRaw] = useState("1.15");
  const [format, setFormat] = useState<OddsFormat>("decimal");
  const [legs, setLegs] = useState<string[]>(Array.from({ length: 10 }, () => "1.15"));
  const [stake, setStake] = useState("5000");

  const decimal = parseOdds(raw, format);
  const ticket = useMemo(
    () =>
      priceAcca(
        legs.map((odds, index) => ({
          id: String(index),
          fixtureId: `converter-${index}`,
          odds,
          modelP: null,
        })),
      ),
    [legs],
  );
  const stakeValue = /^\d+(\.\d+)?$/.test(stake) ? new Decimal(stake) : null;

  return (
    <>
      <div className="head">
        <div>
          <h1>Odds converter</h1>
          <p className="sub">Change odds format and work out what a naira stake pays</p>
        </div>
      </div>
      <div className="convert">
        <div className="panel card">
          <h2>Convert one price</h2>
          <div className="field">
            <label htmlFor="odds">Odds</label>
            <div className="input">
              <input id="odds" value={raw} onChange={(event) => setRaw(event.target.value)} />
            </div>
          </div>
          <div className="seg" style={{ alignSelf: "flex-start" }}>
            {(["decimal", "fractional", "american"] as OddsFormat[]).map((item) => (
              <button key={item} type="button" className={format === item ? "on" : ""} onClick={() => setFormat(item)}>
                {item === "decimal" ? "Decimal" : item === "fractional" ? "Fractional" : "American"}
              </button>
            ))}
          </div>
          {decimal ? (
            <div className="fmt">
              <div>
                <span>Decimal</span>
                <b>{formatOdds(decimal)}</b>
              </div>
              <div>
                <span>Fractional</span>
                <b>{toFractional(decimal)}</b>
              </div>
              <div>
                <span>American</span>
                <b>{toAmerican(decimal)}</b>
              </div>
              <div>
                <span>Book chance</span>
                <b>{formatPct(impliedProbability(decimal), 2)}</b>
              </div>
            </div>
          ) : (
            <p className="note">Enter a decimal above 1, a fraction such as 3/20, or an American price such as −667.</p>
          )}
          <p className="note">Book chance is 1 ÷ odds and still includes the bookmaker&apos;s margin, so the real chance is a little lower</p>
        </div>
        <div className="panel card">
          <h2>Stake and payout</h2>
          <div className="field">
            <label>Leg odds</label>
            <div className="legs">
              {legs.map((leg, index) => (
                <button key={`${leg}-${index}`} type="button" onClick={() => setLegs(legs.filter((_, item) => item !== index))} title="Remove leg">
                  {leg}
                </button>
              ))}
              <button
                type="button"
                className="add"
                onClick={() => {
                  if (decimal) setLegs([...legs, formatOdds(decimal)]);
                }}
              >
                Add leg
              </button>
            </div>
          </div>
          <div className="field">
            <label htmlFor="converter-stake">Stake</label>
            <div className="input">
              <em>₦</em>
              <input id="converter-stake" value={formatAmountInput(stake)} onChange={(event) => setStake(event.target.value.replace(/[^\d.]/g, ""))} />
            </div>
          </div>
          <div className="out">
            <div>
              <span>Combined odds</span>
              <b>{ticket.combinedOdds ? formatOdds(ticket.combinedOdds) : "—"}</b>
            </div>
            <div className="pay">
              <span>Payout</span>
              <b>{ticket.combinedOdds && stakeValue ? formatNgn(payout(stakeValue, ticket.combinedOdds)) : "—"}</b>
            </div>
            <div>
              <span>Profit</span>
              <b className="pos">{ticket.combinedOdds && stakeValue ? formatNgn(profit(stakeValue, ticket.combinedOdds, true)) : "—"}</b>
            </div>
            <div>
              <span>Needs to win at least</span>
              <b>{ticket.breakEvenP ? `${formatPct(ticket.breakEvenP, 1)} of the time` : "—"}</b>
            </div>
          </div>
          <p className="note">
            {ticket.combinedOdds ? `To break even, this slip has to land about 1 time in ${timesIn(ticket.combinedOdds)}` : "Add a leg to price the slip"}
          </p>
        </div>
      </div>
    </>
  );
}
