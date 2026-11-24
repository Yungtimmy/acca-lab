"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { priceDraft, resolvedChance, resolvedPrice, useSlipDraft, type SlipDraft } from "@/lib/client/draft";
import { rememberSlip } from "@/lib/client/log-store";
import { MARKET_LABEL, type BoardLeg, type BoardPayload, type LogSlip } from "@/lib/data/types";
import { lagosDate } from "@/lib/data/time";
import { Decimal } from "@/lib/math/decimal";
import { edgePoints, formatNgn, formatOdds, formatPct, formatPoints, formatWholeNairaInput, wholeNairaDigits } from "@/lib/math/format";
import { suggestedStake, type KellySplit } from "@/lib/math/kelly";
import { payout } from "@/lib/math/money";
import { selectBuilderLegs } from "@/lib/slip/build";
import { EMPTY_SLIP_BODY, EMPTY_SLIP_TITLE, stakeFigure } from "@/lib/ui/present";
import { BreakEven } from "./break-even";
import { Icon } from "./icon";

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
  const ticket = useMemo(() => priceDraft(slipLegs, draft), [slipLegs, draft]);
  const stakeValue = parseWhole(draft.stake);
  const bankrollValue = parseWhole(draft.bankroll);
  const suggestion =
    ticket.sameMatch || !bankrollValue || slipLegs.length === 0
      ? null
      : suggestedStake({
          modelP: ticket.modelHitRate,
          decimalOdds: ticket.combinedOdds,
          bankroll: bankrollValue,
          split: draft.kelly,
          expectedReturn: ticket.expectedReturn,
        });

  const indexes = new Map<string, number[]>();
  slipLegs.forEach((leg, index) => {
    const list = indexes.get(leg.fixtureId) ?? [];
    list.push(index + 1);
    indexes.set(leg.fixtureId, list);
  });
  const duplicateIds = new Set(ticket.sameMatchFixtureIds);
  const firstClash = ticket.sameMatchFixtureIds[0];
  const clashLegs = slipLegs.filter((leg) => leg.fixtureId === firstClash);
  const clashName = clashLegs[0] ? `${clashLegs[0].home} v ${clashLegs[0].away}` : "A match";
  const clashIndexes = indexes.get(firstClash ?? "") ?? [];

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
        stake: stakeValue.toFixed(0),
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
  const positiveTicket = priceDraft(positive, { ...draft, combined: {} });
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
  const stakeText = stakeFigure({
    legs: slipLegs.length,
    sameMatch: ticket.sameMatch,
    combined: Boolean(ticket.combinedOdds),
    suggestion,
  });

  const title = (
    <div className="title-row slip-title">
      <h1>Slip</h1>
      {data.example ? <span className="ex">Example data</span> : null}
    </div>
  );

  return (
    <div className={`stack page slip-page${slipLegs.length > 0 ? " has-legs" : ""}`}>
      {slipLegs.length === 0 ? (
        <>
          <section>
            {title}
            <div className="card pad-lg">
              <b className="cond title-18">{EMPTY_SLIP_TITLE}</b>
              <p className="sub">{EMPTY_SLIP_BODY}</p>
              <Link className="btn" href="/board">
                Open board
              </Link>
            </div>
            <div className="card pad">
              <div className="kv">
                <span className="dim">Combined odds</span>
                <b className="dim">—</b>
              </div>
              <div className="kv">
                <span className="dim">Model hit rate</span>
                <b className="dim">—</b>
              </div>
              <div className="kv">
                <span className="dim">Expected return</span>
                <b className="dim">—</b>
              </div>
              <div className="kv">
                <span className="dim">Suggested stake</span>
                <b className="dim">{stakeText}</b>
              </div>
            </div>
          </section>
          <Builder target={target} maxLegs={maxLegs} minSharp={minSharp} maxOdds={maxOdds} empty onTarget={setTarget} onMaxLegs={setMaxLegs} onMinSharp={setMinSharp} onMaxOdds={setMaxOdds} onBuild={build} />
        </>
      ) : (
        <div className="slip-layout has-legs">
          {title}
          <div className="slip-summary">
            {ticket.sameMatch ? (
              <div className="warn a">
                <Icon name="alert" />
                <div>
                  <b>{clashIndexes.length === 2 ? "Two legs are from the same match" : "Some legs are from the same match"}</b>
                  Legs {clashIndexes.join(" and ")} are both {clashName}. They win or lose together, so hit rate and expected return can&apos;t be multiplied out
                </div>
              </div>
            ) : ticket.negativeEv ? (
              <div className="warn r">
                <Icon name="alert" />
                <div>
                  <b>Loses money on average</b>
                  If the model is right, you get back about {about}% less than you stake.
                  {ticket.negativeEdgeLegs > 0
                    ? ` ${ticket.negativeEdgeLegs === 1 ? "One leg has" : `${ticket.negativeEdgeLegs} legs have`} a sharp chance below what your odds imply`
                    : ""}
                </div>
              </div>
            ) : null}

            <div className="card pad">
              <div className="summary-head">
                <span className="dim">Combined odds</span>
                <b className="big">{ticket.combinedOdds ? formatOdds(ticket.combinedOdds) : "—"}</b>
              </div>
              {ticket.sameMatch ? (
                <div>
                  <div className="kv">
                    <span className="dim">Model hit rate</span>
                    <b className="dim">—</b>
                  </div>
                  <div className="kv">
                    <span className="dim">Break-even</span>
                    <b>{ticket.breakEvenP ? formatPct(ticket.breakEvenP, 1) : "—"}</b>
                  </div>
                  <div className="kv">
                    <span className="dim">Expected return</span>
                    <b className="dim">—</b>
                  </div>
                  <div className="kv">
                    <span className="dim">Suggested stake</span>
                    <b className="dim">—</b>
                  </div>
                </div>
              ) : (
                <>
                  <BreakEven model={ticket.modelHitRate} breakEven={ticket.breakEvenP} />
                  <div>
                    <div className="kv">
                      <span className="dim">Expected return</span>
                      <b className={ticket.expectedReturn ? (ticket.expectedReturn.lt(0) ? "neg" : "pos") : "dim"}>
                        {ticket.expectedReturn ? `${formatPoints(ticket.expectedReturn.mul(100))}%` : "—"}
                      </b>
                    </div>
                    <div className="kv">
                      <span className="dim">Pays if every leg wins</span>
                      <b>{ticket.combinedOdds && stakeValue ? formatNgn(payout(stakeValue, ticket.combinedOdds)) : "—"}</b>
                    </div>
                    <div className="kv">
                      <span className="dim">Average you get back</span>
                      <b className={ticket.expectedReturn && ticket.expectedReturn.lt(0) ? "neg" : ""}>
                        {ticket.modelHitRate && ticket.combinedOdds && stakeValue ? formatNgn(stakeValue.mul(ticket.modelHitRate).mul(ticket.combinedOdds)) : "—"}
                      </b>
                    </div>
                    <div className="kv">
                      <span className="dim">Suggested stake</span>
                      <b className={stakeText === "—" ? "dim" : ""}>{stakeText}</b>
                    </div>
                  </div>
                  <div className="pair">
                    <div className="field">
                      <label htmlFor="stake">Your stake</label>
                      <div className="input">
                        <em>₦</em>
                        <input id="stake" inputMode="numeric" value={formatWholeNairaInput(draft.stake)} onChange={(event) => update({ stake: wholeNairaDigits(event.target.value) })} />
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor="bankroll">Bankroll</label>
                      <div className="input">
                        <em>₦</em>
                        <input
                          id="bankroll"
                          inputMode="numeric"
                          value={formatWholeNairaInput(draft.bankroll)}
                          onChange={(event) => update({ bankroll: wholeNairaDigits(event.target.value) })}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="kelly-line">
                    <span className="dim">Kelly fraction</span>
                    <div className="seg kelly">
                      {(["quarter", "half", "full"] as KellySplit[]).map((split) => (
                        <button key={split} type="button" className={draft.kelly === split ? "on" : ""} onClick={() => update({ kelly: split })}>
                          {split === "quarter" ? "¼" : split === "half" ? "½" : "Full"}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              {ticket.sameMatch ? (
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="btn sm" style={{ flex: 1 }} onClick={removeOneDuplicate}>
                    Remove a leg
                  </button>
                  <button type="button" className="btn q sm" style={{ flex: 1 }} onClick={() => setShowJoint(true)}>
                    Treat as one market
                  </button>
                </div>
              ) : null}
              {ticket.sameMatch && showJoint ? (
                <div className="pair">
                  <div className="field">
                    <label htmlFor="joint-odds">One price</label>
                    <div className="input">
                      <input id="joint-odds" value={jointOdds} onChange={(event) => setJointOdds(event.target.value)} placeholder="1.25" />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="joint-p">Manual chance</label>
                    <div className="input">
                      <input id="joint-p" value={jointChance} onChange={(event) => setJointChance(event.target.value)} placeholder="80" />
                      <em>%</em>
                    </div>
                  </div>
                  <button type="button" className="btn sm span-2" style={{ gridColumn: "span 2" }} onClick={applyJoint}>
                    Use this
                  </button>
                </div>
              ) : null}
            </div>

            {!ticket.sameMatch && ticket.negativeEv && positive.length > 0 && positive.length < slipLegs.length && positiveTicket.combinedOdds ? (
              <div className="card pad keep">
                <p>
                  Keep only the {positive.length} legs with an edge: odds <span className="mono">{formatOdds(positiveTicket.combinedOdds)}</span>, hit rate{" "}
                  <span className="mono">{positiveTicket.modelHitRate ? formatPct(positiveTicket.modelHitRate, 1) : "—"}</span>, expected{" "}
                  <span className="mono pos">{positiveTicket.expectedReturn ? `${formatPoints(positiveTicket.expectedReturn.mul(100))}%` : "—"}</span>, stake{" "}
                  <span className="mono">{formatNgn(positiveStake)}</span> at {kellyWord} Kelly
                </p>
                <button type="button" className="btn" onClick={() => update({ legIds: positive.map((leg) => leg.id) })}>
                  Keep {positive.length} legs
                </button>
              </div>
            ) : null}
          </div>

          <section className="slip-legs">
            <h2>
              Legs <small>{slipLegs.length} · max 10</small>
            </h2>
            <div className="card">
              {slipLegs.map((leg, index) => {
                const price = resolvedPrice(leg, draft);
                const chance = resolvedChance(leg, draft);
                const edge = price && chance.p ? edgePoints(chance.p, price) : null;
                const flagged = duplicateIds.has(leg.fixtureId);
                const others = (indexes.get(leg.fixtureId) ?? []).filter((number) => number !== index + 1);
                return (
                  <div className={flagged ? "row leg same" : "row leg"} key={leg.id}>
                    <span className="mono dim leg-no">{index + 1}</span>
                    <div className="grow">
                      <b>{leg.pick}</b>
                      <div className="note">
                        {leg.home} v {leg.away} · {chance.label}
                      </div>
                      {flagged ? <div className="same-flag">Same match as leg {others.join(" and ")}</div> : null}
                      <div className="nums">
                        <div>
                          <small>Sharp</small>
                          <b>{chance.p ? formatPct(chance.p, 1) : "—"}</b>
                        </div>
                        <div>
                          <small>Odds</small>
                          <b>{price ? formatOdds(price) : "—"}</b>
                        </div>
                        <div>
                          <small>Edge</small>
                          <b className={edge ? (edge.gt(0) ? "pos" : edge.lt(0) ? "neg" : "") : "dim"}>{edge ? formatPoints(edge) : "—"}</b>
                        </div>
                      </div>
                    </div>
                    <button type="button" className="x" aria-label={`Remove ${leg.pick}`} onClick={() => remove(leg.id)}>
                      <Icon name="x" size={16} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <Builder
            target={target}
            maxLegs={maxLegs}
            minSharp={minSharp}
            maxOdds={maxOdds}
            onTarget={setTarget}
            onMaxLegs={setMaxLegs}
            onMinSharp={setMinSharp}
            onMaxOdds={setMaxOdds}
            onBuild={build}
          />

          <section className="slip-actions">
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
          </section>
        </div>
      )}
    </div>
  );
}

function Builder({
  target,
  maxLegs,
  minSharp,
  maxOdds,
  empty = false,
  onTarget,
  onMaxLegs,
  onMinSharp,
  onMaxOdds,
  onBuild,
}: {
  target: string;
  maxLegs: string;
  minSharp: string;
  maxOdds: string;
  empty?: boolean;
  onTarget: (value: string) => void;
  onMaxLegs: (value: string) => void;
  onMinSharp: (value: string) => void;
  onMaxOdds: (value: string) => void;
  onBuild: () => void;
}) {
  return (
    <section className="slip-build">
      <div className="card">
        <div className="builder-grid">
          <div className="field">
            <label htmlFor="target">Target odds</label>
            <div className="input">
              <input id="target" value={target} onChange={(event) => onTarget(event.target.value)} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="max-legs">Max legs</label>
            <div className="input">
              <input id="max-legs" value={maxLegs} onChange={(event) => onMaxLegs(event.target.value)} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="min-sharp">Min sharp chance</label>
            <div className="input">
              <input id="min-sharp" value={minSharp} onChange={(event) => onMinSharp(event.target.value)} />
              <em>%</em>
            </div>
          </div>
          <div className="field">
            <label htmlFor="max-odds">Max odds per leg</label>
            <div className="input">
              <input id="max-odds" value={maxOdds} onChange={(event) => onMaxOdds(event.target.value)} />
            </div>
          </div>
          <button type="button" className="btn q span-2" onClick={onBuild}>
            {empty ? "Build from board" : "Rebuild from board"}
          </button>
        </div>
      </div>
    </section>
  );
}

function parseWhole(value: string): Decimal | null {
  const digits = wholeNairaDigits(value);
  if (!digits) return null;
  return new Decimal(digits);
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
