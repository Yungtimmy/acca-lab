"use client";

import { useMemo, useState } from "react";
import { lagosDate, lagosDayLabel, lagosTime, shiftDate } from "@/lib/data/time";
import { Decimal } from "@/lib/math/decimal";
import { formatOdds, formatPct, formatPoints } from "@/lib/math/format";
import { PICKER, PICKER_CHIPS, type LineChoice, type MarketKey } from "@/lib/sportybet/markets";
import { BOOK_FAILURE, slipText } from "@/lib/sportybet/share";
import { breakEvenTone } from "@/lib/ui/present";

const GOAL_LINES = ["0.5", "1.5", "2.5", "3.5", "4.5"];
const CORNER_LINES = ["7.5", "8.5", "9.5", "10.5"];

const PRESETS: Array<{ id: string; label: string; keys: MarketKey[] }> = [
  { id: "safe", label: "Safe only", keys: ["dc", "ou", "dnb"] },
  { id: "all", label: "Everything", keys: PICKER_CHIPS.flatMap((chip) => chip.keys) },
  { id: "goals", label: "Goals", keys: ["ou", "btts", "team_home", "team_away", "exact"] },
  { id: "corners", label: "Corners & cards", keys: ["corners_ou", "corner_hcp", "first_corner", "cards"] },
  { id: "clear", label: "Clear", keys: [] },
];

const DEFAULT_ON: MarketKey[] = ["1x2", "dc", "dnb", "ou", "btts", "team_home", "team_away", "asian_hcp", "corners_ou", "corner_hcp"];

const GROUP_LABEL: Record<string, string> = {
  result: "Result",
  goals: "Goals",
  handicap: "Handicap",
  corners: "Corners",
  cards: "Cards",
  half: "Half time",
};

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

type Coverage = { group: string; found: number; looked: number };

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
  coverage?: Coverage[];
  legs?: BuiltLeg[];
  slip?: string;
};

export function BuildView() {
  const today = lagosDate(new Date());
  const lastDay = shiftDate(today, 14);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [selected, setSelected] = useState<MarketKey[]>(DEFAULT_ON);
  const [goalLines, setGoalLines] = useState<string[]>(["1.5", "2.5"]);
  const [cornerLines, setCornerLines] = useState<string[]>(["8.5", "9.5"]);
  const [target, setTarget] = useState("10");
  const [maxLegs, setMaxLegs] = useState("12");
  const [minSharp, setMinSharp] = useState("75");
  const [onePerMatch, setOnePerMatch] = useState(true);
  const [pending, setPending] = useState(false);
  const [slip, setSlip] = useState<BuiltSlip | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const legs = slip?.legs ?? [];
  const text = slip?.slip || (legs.length ? slipText(legs, slip?.combinedOdds ?? null) : "");
  const showModel = Boolean(slip?.modeled && slip.hitChance && slip.breakEven);
  const tone = showModel ? breakEvenTone(new Decimal(slip!.hitChance!), new Decimal(slip!.breakEven!)) : "none";
  const onCount = useMemo(() => PICKER_CHIPS.filter((chip) => chip.keys.every((key) => selected.includes(key)) && chip.keys.some((key) => selected.includes(key))).length, [selected]);

  function chipOn(keys: MarketKey[]) {
    return keys.every((key) => selected.includes(key));
  }

  function toggleChip(keys: MarketKey[]) {
    setSelected((current) => {
      const on = keys.every((key) => current.includes(key));
      return on ? current.filter((key) => !keys.includes(key)) : [...new Set([...current, ...keys])];
    });
  }

  function applyPreset(keys: MarketKey[]) {
    setSelected(keys);
  }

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

  function toggleLine(list: string[], line: string, setList: (next: string[]) => void) {
    setList(list.includes(line) ? list.filter((item) => item !== line) : [...list, line]);
  }

  async function build() {
    setPending(true);
    setCode(null);
    setLink(null);
    setNote(null);
    setSlip(null);
    const lines: Partial<Record<MarketKey, LineChoice>> = {
      ou: goalLines.length ? goalLines : "all",
      team_home: goalLines.length ? goalLines : "all",
      team_away: goalLines.length ? goalLines : "all",
      corners_ou: cornerLines.length ? cornerLines : "all",
    };
    try {
      const response = await fetch("/api/sportybet/build", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          markets: selected,
          lines,
          targetOdds: target,
          maxLegs: Number(maxLegs) || 12,
          minSharp: Number(minSharp) > 0 ? Number(minSharp) / 100 : 0,
          onePerMatch,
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

  const goalsOn = selected.includes("ou") || selected.includes("team_home");
  const cornersOn = selected.includes("corners_ou");

  return (
    <div className="stack page build-page">
      <section>
        <h1>Build</h1>
        <p className="sub">Tick every market you would take. The builder picks the legs with the best sharp chance until it reaches your target.</p>
      </section>

      <section>
        <h2>
          Markets <small>{onCount} of {PICKER_CHIPS.length} on</small>
        </h2>
        <div className="chips" aria-label="Presets">
          {PRESETS.map((preset) => {
            const same = sameKeys(selected, preset.keys);
            return (
              <button key={preset.id} type="button" className={same ? "chip on" : "chip"} onClick={() => applyPreset(preset.keys)}>
                {preset.label}
              </button>
            );
          })}
        </div>
        <div className="card mk">
          {PICKER.map((group) => {
            const on = group.chips.filter((chip) => chipOn(chip.keys)).length;
            return (
              <div className="g" key={group.id}>
                <div className="gh">
                  <b>{group.label}</b>
                  <small>
                    {on} of {group.chips.length}
                  </small>
                </div>
                <div className="wrap">
                  {group.chips.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      className={chipOn(chip.keys) ? "chip on" : "chip"}
                      aria-pressed={chipOn(chip.keys)}
                      onClick={() => toggleChip(chip.keys)}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
                {group.id === "goals" && goalsOn ? (
                  <div className="lines">
                    Lines
                    {GOAL_LINES.map((line) => (
                      <button key={line} type="button" className={goalLines.includes(line) ? "ln on" : "ln"} onClick={() => toggleLine(goalLines, line, setGoalLines)}>
                        {line}
                      </button>
                    ))}
                  </div>
                ) : null}
                {group.id === "corners" && cornersOn ? (
                  <div className="lines">
                    Lines
                    {CORNER_LINES.map((line) => (
                      <button key={line} type="button" className={cornerLines.includes(line) ? "ln on" : "ln"} onClick={() => toggleLine(cornerLines, line, setCornerLines)}>
                        {line}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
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
        <div className="card">
          <div className="row">
            <div className="grow">
              <b>One leg per match</b>
              <div className="note">Stops two markets from the same game, which rise and fall together</div>
            </div>
            <button type="button" className={onePerMatch ? "sw on" : "sw"} aria-pressed={onePerMatch} aria-label="One leg per match" onClick={() => setOnePerMatch((value) => !value)} />
          </div>
        </div>
        <button type="button" className="btn" disabled={pending || selected.length === 0} onClick={build}>
          {pending ? "Building…" : "Build slip"}
        </button>
      </section>

      {slip?.error ? (
        <p className="note">{slip.blocked ? "SportyBet blocked this network. Copy the slip once prices load." : slip.error}</p>
      ) : null}

      {legs.length > 0 ? (
        <section>
          <h2>Your slip</h2>
          <div className="card">
            {legs.map((leg, index) => (
              <div className="leg" key={`${leg.eventId}-${leg.outcomeId}-${index}`}>
                <div className="t">
                  <b>{leg.pick}</b>
                  <span className="mono">{formatOdds(leg.odds)}</span>
                </div>
                <div className="s">
                  {leg.home} v {leg.away} · {lagosDayLabel(leg.kickoff)} {lagosTime(leg.kickoff)}
                </div>
                <div className="p">
                  <span className="tag">{GROUP_LABEL[leg.group] ?? leg.group}</span>
                  {leg.modeled ? <span className="tag g">{formatPct(leg.sharpP, 0)} sharp</span> : null}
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
              <span>Legs</span>
              <b>{legs.length}</b>
            </div>
            <div className="kv">
              <span>Break-even</span>
              <b>{slip?.breakEven ? formatPct(slip.breakEven, 1) : "—"}</b>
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
          {slip?.coverage && slip.coverage.length > 0 ? (
            <div className="cov">
              <div>
                <span>Markets found today</span>
                <span />
              </div>
              {slip.coverage.map((row) => (
                <div key={row.group}>
                  <span>{GROUP_LABEL[row.group] ?? row.group}</span>
                  <span>
                    {row.found} of {row.looked}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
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

function sameKeys(selected: MarketKey[], keys: MarketKey[]): boolean {
  const a = [...selected].sort().join(",");
  const b = [...keys].sort().join(",");
  return a === b;
}

function stepTarget(current: string, delta: number): string {
  const value = Number(current);
  const next = (Number.isFinite(value) ? value : 10) + delta;
  return String(Math.max(2, Math.min(100, next)));
}
