"use client";

import { useMemo, useState } from "react";
import { priceAcca } from "@/lib/math/acca";
import { Decimal } from "@/lib/math/decimal";
import { formatNgn, formatOdds, formatPct, formatWholeNairaInput, wholeNairaDigits } from "@/lib/math/format";
import { payout, profit, timesIn } from "@/lib/math/money";
import { impliedProbability, parseOdds, toAmerican, toFractional, type OddsFormat } from "@/lib/math/odds";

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
  const stakeDigits = wholeNairaDigits(stake);
  const stakeValue = stakeDigits ? new Decimal(stakeDigits) : null;

  return (
    <div className="stack page convert-page">
      <section>
        <div className="title-block">
          <h1>Convert</h1>
          <p className="sub">Change odds format and see what a naira stake pays</p>
        </div>
      </section>
      <div className="convert-grid">
        <section>
          <div className="card pad">
            <div className="field">
              <label htmlFor="odds">Odds</label>
              <div className="input">
                <input id="odds" value={raw} onChange={(event) => setRaw(event.target.value)} />
              </div>
            </div>
            <div className="seg">
              {(["decimal", "fractional", "american"] as OddsFormat[]).map((item) => (
                <button key={item} type="button" className={format === item ? "on" : ""} onClick={() => setFormat(item)}>
                  {item === "decimal" ? "Decimal" : item === "fractional" ? "Fractional" : "American"}
                </button>
              ))}
            </div>
            {decimal ? (
              <div>
                <div className="kv">
                  <span className="dim">Decimal</span>
                  <b>{formatOdds(decimal)}</b>
                </div>
                <div className="kv">
                  <span className="dim">Fractional</span>
                  <b>{toFractional(decimal)}</b>
                </div>
                <div className="kv">
                  <span className="dim">American</span>
                  <b>{toAmerican(decimal)}</b>
                </div>
                <div className="kv">
                  <span className="dim">Book chance</span>
                  <b>{formatPct(impliedProbability(decimal), 2)}</b>
                </div>
              </div>
            ) : (
              <p className="note">Enter a decimal above 1, a fraction such as 3/20, or an American price such as −667.</p>
            )}
            <p className="note">Book chance is 1 ÷ odds and still includes the bookie&apos;s margin, so the real chance is a little lower</p>
          </div>
        </section>
        <section>
          <h2>
            Stake and payout <small>{legs.length} {legs.length === 1 ? "leg" : "legs"}</small>
          </h2>
          <div className="card pad">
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
            <div className="field">
              <label htmlFor="converter-stake">Stake</label>
              <div className="input">
                <em>₦</em>
                <input
                  id="converter-stake"
                  inputMode="numeric"
                  value={formatWholeNairaInput(stake)}
                  onChange={(event) => setStake(wholeNairaDigits(event.target.value))}
                />
              </div>
            </div>
            <div className="summary-head">
              <span className="dim">Payout</span>
              <b className="big">{ticket.combinedOdds && stakeValue ? formatNgn(payout(stakeValue, ticket.combinedOdds)) : "—"}</b>
            </div>
            <div>
              <div className="kv">
                <span className="dim">Combined odds</span>
                <b>{ticket.combinedOdds ? formatOdds(ticket.combinedOdds) : "—"}</b>
              </div>
              <div className="kv">
                <span className="dim">Profit</span>
                <b className="pos">{ticket.combinedOdds && stakeValue ? formatNgn(profit(stakeValue, ticket.combinedOdds, true)) : "—"}</b>
              </div>
              <div className="kv">
                <span className="dim">Needs to win at least</span>
                <b>{ticket.breakEvenP ? `${formatPct(ticket.breakEvenP, 1)} of the time` : "—"}</b>
              </div>
            </div>
            <p className="note">
              {ticket.combinedOdds ? `To break even, this slip has to land about 1 time in ${timesIn(ticket.combinedOdds)}` : "Add a leg to price the slip"}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
