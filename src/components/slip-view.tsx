"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MARKET_LABEL, type BoardLeg, type BoardPayload, type LogSlip } from "@/lib/data/types";
import { lagosDate } from "@/lib/data/time";
import { resolvedChance, resolvedPrice, useSlipDraft, type SlipDraft } from "@/lib/client/draft";
import { rememberSlip } from "@/lib/client/log-store";
import { priceAcca, type AccaTicket } from "@/lib/math/acca";
import { Decimal } from "@/lib/math/decimal";
import { edgePoints, formatAmountInput, formatNgn, formatOdds, formatPct, formatPoints } from "@/lib/math/format";
import { suggestedStake, type KellySplit } from "@/lib/math/kelly";
import { payout } from "@/lib/math/money";
import { selectBuilderLegs } from "@/lib/slip/build";

export function SlipView({ data }: { data: BoardPayload }) {
  const router = useRouter();
  const { draft, update } = useSlipDraft(data.bankroll, data.example);
  const [target, setTarget] = useState("2.30");
  const [maxLegs, setMaxLegs] = useState("10");
  const [minSharp, setMinSharp] = useState("85");
  const [maxOdds, setMaxOdds] = useState("1.30");
  const [jointOdds, setJointOdds] = useState("");
  const [jointChance, setJointChance] = useState("");
  const [showJoint, setShowJoint] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const slipLegs = draft.legIds.map((id) => data.legs.find((leg) => leg.id === id)).filter((leg): leg is BoardLeg => Boolean(leg));
  const ticket = useMemo(() => price(slipLegs, draft), [slipLegs, draft]);
  const stakeValue = parseAmount(draft.stake);
  const bankrollValue = parseAmount(draft.bankroll);
  const suggestion =
    ticket.sameMatch || !bankrollValue
      ? null
      : suggestedStake({
          modelP: ticket.modelHitRate,
          decimalOdds: ticket.combinedOdds,
          bankroll: bankrollValue,
          split: draft.kelly,
          expectedReturn: ticket.expectedReturn,
        });

  const duplicateIds = new Set(ticket.sameMatchFixtureIds);
  const duplicateNames = slipLegs
    .filter((leg) => duplicateIds.has(leg.fixtureId))
    .map((leg) => `${leg.home} v ${leg.away}`);
  const duplicateLabel = [...new Set(duplicateNames)];
  const repeatCount = slipLegs.filter((leg) => leg.fixtureId === ticket.sameMatchFixtureIds[0]).length;
  const repeatWord = repeatCount === 2 ? "twice" : `${repeatCount} times`;

  function build() {
    const min = new Decimal(minSharp || "0").div(100);
    const picked = selectBuilderLegs(data.legs, {
      targetOdds: target || "1",
      maxLegs: Number(maxLegs) || 1,
      minSharp: min.toFixed(6),
      maxOdds: maxOdds || "100",
      today: lagosDate(new Date()),
      priceOf: (leg) => resolvedPrice(leg, draft),
      chanceOf: (leg) => resolvedChance(leg, draft).p,
    });
    update({ legIds: picked.map((leg) => leg.id), combined: {} });
  }

  function remove(id: string) {
    update((current) => ({ ...current, legIds: current.legIds.filter((legId) => legId !== id) }));
  }

  function removeOneDuplicate() {
    const fixtureId = ticket.sameMatchFixtureIds[0];
    const match = slipLegs.filter((leg) => leg.fixtureId === fixtureId);
    const drop = match[match.length - 1];
    if (drop) remove(drop.id);
  }

  function applyJoint() {
    const fixtureId = ticket.sameMatchFixtureIds[0];
    if (!fixtureId) return;
    if (!/^\d+(\.\d+)?$/.test(jointOdds) || Number(jointOdds) <= 1) return;
    const chance = jointChance.replace("%", "");
    if (!/^\d+(\.\d+)?$/.test(chance)) return;
    const probability = new Decimal(chance).div(100);
    if (probability.lte(0) || probability.gte(1)) return;
    update((current) => ({
      ...current,
      combined: { ...current.combined, [fixtureId]: { odds: jointOdds, p: probability.toFixed(6) } },
    }));
    setShowJoint(false);
  }

  async function save() {
    if (ticket.sameMatch || !ticket.combinedOdds || !stakeValue || stakeValue.lte(0)) return;
    const payloadLegs = collapse(slipLegs, draft);
    const response = await fetch("/api/slips", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        bookmaker: draft.bookie,
        stake: stakeValue.toFixed(2),
        legs: payloadLegs,
      }),
    });
    const body = (await response.json()) as { error?: string; persisted?: boolean; slip?: LogSlip };
    if (!response.ok) {
      setMessage(body.error ?? "The slip was not saved.");
      return;
    }
    if (body.persisted === false && body.slip) rememberSlip(body.slip, "extra");
    router.push("/log");
    router.refresh();
  }

  async function copyPicks() {
    const lines = slipLegs.map((leg) => {
      const price = resolvedPrice(leg, draft);
      return `${leg.pick} — ${leg.home} v ${leg.away} — ${price ? formatOdds(price) : "no price"}`;
    });
    if (ticket.combinedOdds) lines.push(`Combined ${formatOdds(ticket.combinedOdds)}`);
    await navigator.clipboard.writeText(lines.join("\n"));
    setMessage("Picks copied.");
  }

  const positive = slipLegs.filter((leg) => {
    const price = resolvedPrice(leg, draft);
    const chance = resolvedChance(leg, draft).p;
    if (!price || !chance) return false;
    return edgePoints(chance, price).gt(0);
  });
  const positiveTicket = price(positive, { ...draft, combined: {} });
  const positiveStake = bankrollValue
    ? suggestedStake({
        modelP: positiveTicket.modelHitRate,
        decimalOdds: positiveTicket.combinedOdds,
        bankroll: bankrollValue,
        split: draft.kelly,
        expectedReturn: positiveTicket.expectedReturn,
      })
    : new Decimal(0);

  const about = ticket.expectedReturn ? ticket.expectedReturn.abs().mul(100).toDecimalPlaces(0).toFixed(0) : "0";
  const kellyWord = draft.kelly === "quarter" ? "¼" : draft.kelly === "half" ? "½" : "full";

  return (
    <>
      <div className="head">
        <div>
          <h1>Slip builder</h1>
          <p className="sub">Set a target, then check the honest numbers before you book it on {draft.bookie}</p>
        </div>
        {data.example ? <span className="tag a">Example data</span> : null}
      </div>
      <div className="builder">
        <div className="panel">
          <div className="controls">
            <div className="field">
              <label htmlFor="target">Target odds</label>
              <div className="input">
                <input id="target" value={target} onChange={(event) => setTarget(event.target.value)} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="max-legs">Max legs</label>
              <div className="input">
                <input id="max-legs" value={maxLegs} onChange={(event) => setMaxLegs(event.target.value)} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="min-sharp">Min sharp chance</label>
              <div className="input">
                <input id="min-sharp" value={minSharp} onChange={(event) => setMinSharp(event.target.value)} />
                <em>%</em>
              </div>
            </div>
            <div className="field">
              <label htmlFor="max-odds">Max odds per leg</label>
              <div className="input">
                <input id="max-odds" value={maxOdds} onChange={(event) => setMaxOdds(event.target.value)} />
              </div>
            </div>
            <span style={{ flex: 1 }} />
            <button type="button" className="btn q" onClick={build}>
              Build from board
            </button>
          </div>
          <table>
            <thead>
              <tr>
                <th style={{ width: 32 }}>#</th>
                <th>Leg</th>
                <th className="n">Sharp chance</th>
                <th className="n">Your odds</th>
                <th className="n">Bookie %</th>
                <th className="n">Edge</th>
                <th className="n" />
              </tr>
            </thead>
            <tbody>
              {slipLegs.map((leg, index) => {
                const price = resolvedPrice(leg, draft);
                const chance = resolvedChance(leg, draft);
                const edge = price && chance.p ? edgePoints(chance.p, price) : null;
                const flagged = duplicateIds.has(leg.fixtureId);
                return (
                  <tr key={leg.id} className={flagged ? "flag" : ""}>
                    <td className="mono dim">{index + 1}</td>
                    <td className="match">
                      <b>{leg.pick}</b>
                      <small>
                        {leg.home} v {leg.away} · {MARKET_LABEL[leg.market]}
                      </small>
                      {flagged ? <span className="same">Same match as another leg</span> : null}
                      {chance.manual ? <span className="same">Manual override</span> : null}
                    </td>
                    <td className="n">
                      {chance.p ? formatPct(chance.p, 1) : "—"}
                      <small className="mk">{chance.label}</small>
                    </td>
                    <td className="n mono">{price ? formatOdds(price) : "—"}</td>
                    <td className="n">{price ? formatPct(new Decimal(1).div(price), 1) : "—"}</td>
                    <td className={edge ? `n ${edge.gt(0) ? "pos" : edge.lt(0) ? "neg" : ""}` : "n"}>{edge ? formatPoints(edge) : "—"}</td>
                    <td className="n">
                      <button type="button" className="x" onClick={() => remove(leg.id)}>
                        Remove
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="panel ticket">
          {ticket.sameMatch ? (
            <div className="warn amber">
              <div>
                <b>{duplicateLabel.length === 1 ? "Two legs are from the same match" : "Some legs are from the same match"}</b>
                <br />
                {duplicateLabel[0] ?? "A match"} is in {repeatWord}. Those picks move together, so the hit rate and expected return can&apos;t be worked out by multiplying
              </div>
            </div>
          ) : ticket.negativeEv ? (
            <div className="warn">
              <div>
                <b>Loses money on average</b>
                <br />
                If the model is right, you get back about {about}% less than you stake.
                {ticket.negativeEdgeLegs > 0
                  ? ` ${ticket.negativeEdgeLegs === 1 ? "One leg has" : `${ticket.negativeEdgeLegs} legs have`} a sharp chance below what your odds imply`
                  : ""}
              </div>
            </div>
          ) : null}

          <div className="big">
            <small>Combined odds</small>
            <b>{ticket.combinedOdds ? formatOdds(ticket.combinedOdds) : "—"}</b>
          </div>
          <div className="grid2">
            <div className="stat">
              <small>Model hit rate</small>
              <b className={ticket.modelHitRate ? "" : "dim"}>{ticket.modelHitRate ? formatPct(ticket.modelHitRate, 1) : "—"}</b>
            </div>
            <div className="stat">
              <small>Break-even hit rate</small>
              <b>{ticket.breakEvenP ? formatPct(ticket.breakEvenP, 1) : "—"}</b>
            </div>
            <div className="stat">
              <small>Expected return</small>
              <b className={ticket.expectedReturn ? (ticket.expectedReturn.lt(0) ? "neg" : "pos") : "dim"}>
                {ticket.expectedReturn ? `${formatPoints(ticket.expectedReturn.mul(100))}%` : "—"}
              </b>
            </div>
            <div className="stat">
              <small>Suggested stake</small>
              <b className={suggestion === null ? "dim" : ""}>{suggestion === null ? "—" : formatNgn(suggestion)}</b>
            </div>
          </div>

          {ticket.sameMatch ? (
            <div className="fix">
              <p>
                Remove one of the {duplicateLabel[0] ?? "same-match"} legs, or treat the pair as one market with one price and one chance you enter yourself
              </p>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn sm" onClick={removeOneDuplicate}>
                  Remove a leg
                </button>
                <button type="button" className="btn q sm" onClick={() => setShowJoint(true)}>
                  Treat as one market
                </button>
              </div>
              {showJoint ? (
                <div className="row" style={{ display: "flex", gap: 8 }}>
                  <div className="field" style={{ flex: 1 }}>
                    <label htmlFor="joint-odds">One price</label>
                    <div className="input">
                      <input id="joint-odds" value={jointOdds} onChange={(event) => setJointOdds(event.target.value)} placeholder="1.25" />
                    </div>
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <label htmlFor="joint-p">Manual chance</label>
                    <div className="input">
                      <input id="joint-p" value={jointChance} onChange={(event) => setJointChance(event.target.value)} placeholder="80" />
                      <em>%</em>
                    </div>
                  </div>
                  <button type="button" className="btn sm" style={{ alignSelf: "end" }} onClick={applyJoint}>
                    Use this
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <>
              <div>
                <div style={{ display: "flex", gap: 12 }}>
                  <div className="field" style={{ flex: 1 }}>
                    <label htmlFor="stake">Your stake</label>
                    <div className="input">
                      <em>₦</em>
                      <input id="stake" value={formatAmountInput(draft.stake)} onChange={(event) => update({ stake: event.target.value.replace(/[^\d.]/g, "") })} />
                    </div>
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <label htmlFor="bankroll">Bankroll</label>
                    <div className="input">
                      <em>₦</em>
                      <input id="bankroll" value={formatAmountInput(draft.bankroll)} onChange={(event) => update({ bankroll: event.target.value.replace(/[^\d.]/g, "") })} />
                    </div>
                  </div>
                </div>
                <div className="line">
                  <span className="dim">Pays if every leg wins</span>
                  <b className="mono">{ticket.combinedOdds && stakeValue ? formatNgn(payout(stakeValue, ticket.combinedOdds)) : "—"}</b>
                </div>
                <div className="line">
                  <span className="dim">Average you get back</span>
                  <b className={ticket.expectedReturn && ticket.expectedReturn.lt(0) ? "mono neg" : "mono"}>
                    {ticket.modelHitRate && ticket.combinedOdds && stakeValue
                      ? formatNgn(stakeValue.mul(ticket.modelHitRate).mul(ticket.combinedOdds))
                      : "—"}
                  </b>
                </div>
                <div className="line">
                  <span className="dim">Kelly fraction</span>
                  <div className="seg">
                    {(["quarter", "half", "full"] as KellySplit[]).map((split) => (
                      <button key={split} type="button" className={draft.kelly === split ? "on" : ""} onClick={() => update({ kelly: split })}>
                        {split === "quarter" ? "¼" : split === "half" ? "½" : "Full"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {ticket.negativeEv && positive.length > 0 && positive.length < slipLegs.length && positiveTicket.combinedOdds ? (
                <div className="fix">
                  <p>
                    Keep only the {positive.length} legs with an edge: odds {formatOdds(positiveTicket.combinedOdds)}, hit rate{" "}
                    {positiveTicket.modelHitRate ? formatPct(positiveTicket.modelHitRate, 1) : "—"}, expected return{" "}
                    <b className="pos">{positiveTicket.expectedReturn ? `${formatPoints(positiveTicket.expectedReturn.mul(100))}%` : "—"}</b>, suggested stake{" "}
                    {formatNgn(positiveStake)} at {kellyWord} Kelly
                  </p>
                  <button type="button" className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => update({ legIds: positive.map((leg) => leg.id) })}>
                    Keep {positive.length} legs
                  </button>
                </div>
              ) : null}
            </>
          )}

          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn q" style={{ flex: 1 }} disabled={ticket.sameMatch || !ticket.combinedOdds} onClick={save}>
              Save to log
            </button>
            <button type="button" className="btn q" style={{ flex: 1 }} onClick={copyPicks}>
              Copy picks
            </button>
          </div>
          <p className="note">
            {ticket.sameMatch
              ? "Saving is off until the same-match legs are sorted out"
              : "Legs from different matches are treated as independent. Matches on the same weekend can still move together"}
          </p>
          {message ? <p className="note">{message}</p> : null}
        </div>
      </div>
    </>
  );
}

function price(legs: BoardLeg[], draft: SlipDraft): AccaTicket {
  return priceAcca(
    legs.map((leg) => ({
      id: leg.id,
      fixtureId: leg.fixtureId,
      odds: resolvedPrice(leg, draft),
      modelP: resolvedChance(leg, draft).p,
    })),
    Object.entries(draft.combined).map(([fixtureId, value]) => ({ fixtureId, odds: value.odds, modelP: value.p })),
  );
}

function parseAmount(value: string): Decimal | null {
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  return new Decimal(value);
}

function collapse(legs: BoardLeg[], draft: SlipDraft) {
  const seen = new Set<string>();
  const rows = [];
  for (const leg of legs) {
    const joint = draft.combined[leg.fixtureId];
    const duplicates = legs.filter((item) => item.fixtureId === leg.fixtureId).length > 1;
    if (duplicates && joint) {
      if (seen.has(leg.fixtureId)) continue;
      seen.add(leg.fixtureId);
      rows.push({
        fixtureId: leg.fixtureId,
        pick: `${leg.home} v ${leg.away} combined`,
        market: "combined",
        matchLabel: `${leg.home} v ${leg.away}`,
        odds: joint.odds,
        sharpP: joint.p,
        sharpLabel: "Manual override",
        manualOverride: true,
      });
      continue;
    }
    const price = resolvedPrice(leg, draft);
    const chance = resolvedChance(leg, draft);
    if (!price) continue;
    rows.push({
      fixtureId: leg.fixtureId,
      pick: leg.pick,
      market: MARKET_LABEL[leg.market],
      matchLabel: `${leg.home} v ${leg.away}`,
      odds: price,
      sharpP: chance.p,
      sharpLabel: chance.label,
      manualOverride: chance.manual,
    });
  }
  return rows;
}
