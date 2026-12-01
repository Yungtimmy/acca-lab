"use client";

import { useMemo, useState } from "react";
import { lagosDate, lagosDayLabel, lagosTime, shiftDate } from "@/lib/data/time";
import { Decimal } from "@/lib/math/decimal";
import { formatOdds, formatPct, formatPoints } from "@/lib/math/format";
import { BUILD_TABS, type BuildOutcome, type MarketKey } from "@/lib/sportybet/markets";
import { BOOK_FAILURE, slipText } from "@/lib/sportybet/share";
import { breakEvenTone } from "@/lib/ui/present";

const UNMODELED_NOTE =
  "Legs showing only break-even come from markets the model doesn't rate yet, so the slip can't say whether it loses money on average.";

type BuiltLeg = {
  eventId: string;
  league: string;
  home: string;
  away: string;
  kickoff: string;
  marketKey: MarketKey;
  marketId: string;
  outcomeId: string;
  specifier: string | null;
  pick: string;
  odds: string;
  sharpP: string;
  modeled: boolean;
  group: string;
};

type BuiltSlip = {
  ok: boolean;
  error?: string | null;
  blocked?: boolean;
  targetMet?: boolean;
  combinedOdds?: string | null;
  hitChance?: string | null;
  breakEven?: string | null;
  ev?: string | null;
  modeled?: boolean;
  legs?: BuiltLeg[];
  slip?: string;
};

export function BuildView() {
  const today = lagosDate(new Date());
  const lastDay = shiftDate(today, 14);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [tab, setTab] = useState(BUILD_TABS[1]?.id ?? BUILD_TABS[0].id);
  const [selected, setSelected] = useState<string[]>(() => BUILD_TABS.flatMap((group) => group.outcomes.filter((outcome) => outcome.on).map((outcome) => outcome.id)));
  const [target, setTarget] = useState("10");
  const [maxLegs, setMaxLegs] = useState("12");
  const [minSharp, setMinSharp] = useState("75");
  const [pending, setPending] = useState(false);
  const [slip, setSlip] = useState<BuiltSlip | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const active = BUILD_TABS.find((group) => group.id === tab) ?? BUILD_TABS[0];
  const chosen = useMemo(() => BUILD_TABS.flatMap((group) => group.outcomes.filter((outcome) => selected.includes(outcome.id))), [selected]);
  const legs = slip?.legs ?? [];
  const text = slip?.slip || (legs.length ? slipText(legs, slip?.combinedOdds ?? null) : "");
  const showModel = Boolean(slip?.modeled && slip.hitChance && slip.breakEven);
  const tone = showModel ? breakEvenTone(new Decimal(slip!.hitChance!), new Decimal(slip!.breakEven!)) : "none";
  const sharpLegs = legs.filter((leg) => leg.modeled).length;
  const activeOn = active.outcomes.filter((outcome) => selected.includes(outcome.id)).length;

  function pickFrom(value: string) {
    if (!value) return;
    setFromDate(value);
    if (value > toDate) setToDate(value);
  }

  function pickTo(value: string) {
    if (!value) return;
    setToDate(value);
    if (value < fromDate) setFromDate(value);
  }

  function toggle(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  function setActive(on: boolean) {
    const ids = active.outcomes.map((outcome) => outcome.id);
    setSelected((current) => (on ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id))));
  }

  async function build() {
    setPending(true);
    setCode(null);
    setLink(null);
    setNote(null);
    setSlip(null);
    try {
      const response = await fetch("/api/sportybet/build", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          picks: chosen.map((outcome) => ({ marketKey: outcome.marketKey, outcomeId: outcome.outcomeId, line: outcome.line })),
          targetOdds: target,
          maxLegs: Number(maxLegs) || 12,
          minSharp: Number(minSharp) > 0 ? Number(minSharp) / 100 : 0,
          onePerMatch: true,
          fromDate,
          toDate,
        }),
      });
      const built = ((await response.json().catch(() => null)) as BuiltSlip | null) ?? { ok: false, error: "The builder didn't answer." };
      setSlip(built);
      if (!response.ok || !built.ok || !built.legs?.length || !built.targetMet) return;
      const booked = await fetch("/api/sportybet/book", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          selections: built.legs.map((leg) => ({
            eventId: leg.eventId,
            marketId: leg.marketId,
            outcomeId: leg.outcomeId,
            specifier: leg.specifier,
          })),
        }),
      });
      const ticket = (await booked.json().catch(() => null)) as { ok?: boolean; error?: string; shareCode?: string; shareUrl?: string } | null;
      if (!booked.ok || !ticket?.ok || !ticket.shareCode) setNote(ticket?.error || BOOK_FAILURE);
      else {
        setCode(ticket.shareCode);
        setLink(ticket.shareUrl ?? null);
      }
    } catch {
      setSlip({ ok: false, error: "The builder didn't answer." });
    } finally {
      setPending(false);
    }
  }

  async function copy(value: string) {
    await navigator.clipboard.writeText(value);
    setNote("Copied.");
  }

  return (
    <div className="stack page build-page">
      <section>
        <h1>Build</h1>
        <p className="sub">Pick the outcomes you would take from any market. The builder fills the slip until it hits your target odds.</p>
      </section>

      <section>
        <h2>
          Markets <small>{chosen.length} picked</small>
        </h2>
        <div className="mt" role="tablist" aria-label="Markets">
          {BUILD_TABS.map((group) => {
            const count = group.outcomes.filter((outcome) => selected.includes(outcome.id)).length;
            const on = group.id === active.id;
            return (
              <button key={group.id} type="button" role="tab" aria-selected={on} className={on ? "on" : ""} onClick={() => setTab(group.id)}>
                {group.label}
                {count > 0 ? <i>{count}</i> : null}
              </button>
            );
          })}
        </div>
        <div className="card ol">
          <div className="oh">
            <b>{active.label}</b>
            <button type="button" onClick={() => setActive(activeOn === 0)}>
              {activeOn > 0 ? "Clear" : "Select all"}
            </button>
          </div>
          {active.outcomes.map((outcome) => (
            <OutcomeRow key={outcome.id} outcome={outcome} on={selected.includes(outcome.id)} onToggle={() => toggle(outcome.id)} />
          ))}
          {active.modeled ? null : (
            <p className="model-note">No model for {active.label.toLowerCase()} yet. These legs show odds and break-even only.</p>
          )}
        </div>
        {chosen.length > 0 ? (
          <div className="picked">
            {chosen.map((outcome) => (
              <button key={outcome.id} type="button" className="tag" onClick={() => toggle(outcome.id)}>
                {outcome.label}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      <section>
        <h2>Slip rules</h2>
        <div className="field">
          <label>Match dates</label>
          <div className="pair">
            <div className="input">
              <input type="date" aria-label="First match date" value={fromDate} min={today} max={lastDay} onChange={(event) => pickFrom(event.target.value)} />
            </div>
            <div className="input">
              <input type="date" aria-label="Last match date" value={toDate} min={fromDate} max={lastDay} onChange={(event) => pickTo(event.target.value)} />
            </div>
          </div>
          <p className="note">
            {fromDate === toDate
              ? `${lagosDayLabel(fromDate)} only, Lagos kickoff time.`
              : `${lagosDayLabel(fromDate)} to ${lagosDayLabel(toDate)}, Lagos kickoff time.`}
          </p>
        </div>
        <div className="field">
          <label htmlFor="target-odds">Target odds</label>
          <div className="step">
            <button type="button" className="add" aria-label="Lower target" onClick={() => setTarget(stepTarget(target, -1))}>
              −
            </button>
            <div className="input" id="target-odds">
              {formatOdds(target || "0")}
            </div>
            <button type="button" className="add" aria-label="Raise target" onClick={() => setTarget(stepTarget(target, 1))}>
              +
            </button>
          </div>
        </div>
        <div className="pair">
          <div className="field">
            <label htmlFor="max-legs">Max legs</label>
            <div className="input">
              <input id="max-legs" inputMode="numeric" value={maxLegs} onChange={(event) => setMaxLegs(event.target.value.replace(/[^\d]/g, "").slice(0, 2))} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="min-sharp">Min sharp chance</label>
            <div className="input">
              <input id="min-sharp" inputMode="numeric" value={minSharp} onChange={(event) => setMinSharp(event.target.value.replace(/[^\d]/g, "").slice(0, 2))} />
              <em>%</em>
            </div>
          </div>
        </div>
        <button type="button" className="btn" disabled={pending || chosen.length === 0} onClick={build}>
          {pending ? "Building…" : "Build slip"}
        </button>
      </section>

      {slip?.error ? <p className="note">{slip.blocked ? "SportyBet blocked this network. Copy the slip once prices load." : slip.error}</p> : null}

      {legs.length > 0 ? (
        <section>
          <h2>Your slip</h2>
          <div className="card">
            {legs.map((leg, index) => (
              <div className="leg" key={`${leg.eventId}-${leg.outcomeId}-${leg.specifier ?? ""}-${index}`}>
                <div className="t">
                  <b>{leg.pick}</b>
                  <span className="mono">{formatOdds(leg.odds)}</span>
                </div>
                <div className="s">
                  {leg.home} v {leg.away} · {lagosDayLabel(leg.kickoff)} {lagosTime(leg.kickoff)}
                </div>
                <div className="p">
                  <span className="tag">{leg.group}</span>
                  {leg.modeled ? (
                    <span className="tag g">{formatPct(leg.sharpP, 0)} sharp</span>
                  ) : (
                    <span className="tag">Break-even {formatPct(new Decimal(1).div(leg.odds), 0)}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="card pad">
            <div className="kv">
              <span>Combined odds</span>
              <b>{slip?.combinedOdds ? formatOdds(slip.combinedOdds) : "—"}</b>
            </div>
            <div className="kv">
              <span>Legs with a sharp chance</span>
              <b>
                {sharpLegs} of {legs.length}
              </b>
            </div>
            {showModel ? (
              <>
                <div className="kv">
                  <span>Hit chance</span>
                  <b className={tone === "none" ? undefined : tone}>{formatPct(slip!.hitChance!, 1)}</b>
                </div>
                <div className="kv">
                  <span>EV</span>
                  <b className={tone === "none" ? undefined : tone}>{slip?.ev ? `${formatPoints(new Decimal(slip.ev).mul(100))}%` : "—"}</b>
                </div>
              </>
            ) : null}
          </div>
          {sharpLegs < legs.length ? <p className="note">{UNMODELED_NOTE}</p> : null}
          {slip?.targetMet === false ? <p className="note">No combination reached the target within the leg cap.</p> : null}
          <div className="pair">
            <button type="button" className="btn q" onClick={() => copy(text)}>
              Copy slip
            </button>
            {link ? (
              <a className="btn" href={link} target="_blank" rel="noreferrer">
                Open in SportyBet
              </a>
            ) : (
              <button type="button" className="btn" disabled>
                Open in SportyBet
              </button>
            )}
          </div>
          {code ? <p className="meta">SportyBet code {code}</p> : null}
          {note ? <p className="note">{note}</p> : null}
        </section>
      ) : null}
      <p className="note">For one person. Not betting advice, and no result is guaranteed. 18+</p>
    </div>
  );
}

function OutcomeRow({ outcome, on, onToggle }: { outcome: BuildOutcome; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={on ? "o on" : "o"} aria-pressed={on} onClick={onToggle}>
      <i className="bx" />
      <span>{outcome.label}</span>
    </button>
  );
}

function stepTarget(current: string, delta: number): string {
  const value = Number(current);
  const next = (Number.isFinite(value) ? value : 10) + delta;
  return String(Math.max(2, Math.min(100, next)));
}
