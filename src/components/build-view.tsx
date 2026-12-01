"use client";

import { useMemo, useState } from "react";
import { Decimal } from "@/lib/math/decimal";
import { formatOdds, formatPct } from "@/lib/math/format";
import { losesAbout, runningProducts, withoutWeakest } from "@/lib/sportybet/chance";
import { MARKET_GROUPS, MARKETS, marketByKey, type LineChoice, type MarketKey } from "@/lib/sportybet/markets";
import { BOOK_FAILURE, slipText } from "@/lib/sportybet/share";
import { lagosDate, lagosDayLabel, lagosTime, shiftDate } from "@/lib/data/time";

const TARGETS = ["5", "10", "20", "50"];
const DEFAULT_MARKETS: MarketKey[] = ["1x2", "dc"];

const LINES: Partial<Record<MarketKey, string[]>> = {
  ou: ["0.5", "1.5", "2.5", "3.5", "4.5"],
  fh_ou: ["0.5", "1.5", "2.5"],
  corners_ou: ["8.5", "9.5", "10.5", "11.5"],
  fh_corners_ou: ["3.5", "4.5", "5.5"],
  asian_hcp: ["-1.5", "-0.5", "0.5", "1.5"],
  euro_hcp: ["1:0", "0:1"],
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
  implied: string;
  fair?: boolean;
};

type BuiltSlip = {
  ok: boolean;
  error?: string | null;
  blocked?: boolean;
  targetMet?: boolean;
  withinBand?: boolean;
  combinedOdds?: string | null;
  hitChance?: string | null;
  breakEven?: string | null;
  ev?: string | null;
  legs?: BuiltLeg[];
  slip?: string;
};

export function BuildView() {
  const today = lagosDate(new Date());
  const lastDay = shiftDate(today, 14);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [selected, setSelected] = useState<MarketKey[]>(DEFAULT_MARKETS);
  const [lines, setLines] = useState<Partial<Record<MarketKey, LineChoice>>>({
    ou: ["1.5", "2.5"],
    corners_ou: "all",
  });
  const [target, setTarget] = useState("10");
  const [maxLegs, setMaxLegs] = useState("6");
  const [pending, setPending] = useState(false);
  const [slip, setSlip] = useState<BuiltSlip | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const legs = slip?.legs ?? [];
  const text = slip?.slip || (legs.length ? slipText(legs, slip?.combinedOdds ?? null) : "");
  const lineMarkets = useMemo(() => MARKETS.filter((market) => selected.includes(market.key) && LINES[market.key]), [selected]);
  const modeled = legs.filter(hasSharp);
  const sharpProbs = modeled.map((leg) => Number(leg.sharpP));
  const running = runningProducts(sharpProbs);
  let sharpCursor = 0;
  const runningByLeg = legs.map((leg) => (hasSharp(leg) ? running[sharpCursor++] : null));
  const whole = sharpProbs.length ? running[running.length - 1] : null;
  const fullCoverage = legs.length > 0 && modeled.length === legs.length;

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

  function toggle(key: MarketKey) {
    setSelected((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
  }

  function toggleLine(key: MarketKey, line: string) {
    setLines((current) => {
      const existing = current[key];
      if (line === "all") return { ...current, [key]: "all" };
      const list = existing === "all" || !existing ? [] : [...existing];
      const next = list.includes(line) ? list.filter((item) => item !== line) : [...list, line];
      return { ...current, [key]: next.length ? next : "all" };
    });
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
        body: JSON.stringify({ markets: selected, lines, targetOdds: target, maxLegs: Number(maxLegs) || 6, fromDate, toDate }),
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

  async function copy(value: string, message: string) {
    await navigator.clipboard.writeText(value);
    setNote(message);
  }

  return (
    <div className="stack page build-page">
      <section>
        <h1>Build</h1>
        <p className="sub">Pick the markets, set a total, and open the slip in SportyBet. Nothing is staked.</p>
      </section>
      <section>
        <div className="card pad">
          {MARKET_GROUPS.map((group) => (
            <div className="field" key={group.id}>
              <label>{group.label}</label>
              <div className="chips" aria-label={group.label}>
                {MARKETS.filter((market) => market.group === group.id).map((market) => (
                  <button
                    key={market.key}
                    type="button"
                    className={selected.includes(market.key) ? "chip on" : "chip"}
                    aria-pressed={selected.includes(market.key)}
                    onClick={() => toggle(market.key)}
                  >
                    {market.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {lineMarkets.map((market) => (
            <div className="field" key={`${market.key}-lines`}>
              <label>{market.label} line</label>
              <div className="chips">
                <button type="button" className={lines[market.key] === "all" ? "chip on" : "chip"} onClick={() => toggleLine(market.key, "all")}>
                  All
                </button>
                {LINES[market.key]?.map((line) => {
                  const on = lines[market.key] !== "all" && lines[market.key]?.includes(line);
                  return (
                    <button key={line} type="button" className={on ? "chip on" : "chip"} onClick={() => toggleLine(market.key, line)}>
                      {line}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="field">
            <label>Match dates</label>
            <div className="pair">
              <div className="input">
                <input
                  type="date"
                  aria-label="First match date"
                  value={fromDate}
                  min={today}
                  max={lastDay}
                  onChange={(event) => pickFrom(event.target.value)}
                />
              </div>
              <div className="input">
                <input
                  type="date"
                  aria-label="Last match date"
                  value={toDate}
                  min={fromDate}
                  max={lastDay}
                  onChange={(event) => pickTo(event.target.value)}
                />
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
            <div className="stepper">
              <button type="button" aria-label="Lower target" onClick={() => setTarget(stepTarget(target, -1))}>
                −
              </button>
              <b id="target-odds">{formatOdds(target || "0")}</b>
              <button type="button" aria-label="Raise target" onClick={() => setTarget(stepTarget(target, 1))}>
                +
              </button>
            </div>
            <div className="chips" aria-label="Target presets">
              {TARGETS.map((value) => (
                <button key={value} type="button" className={target === value ? "chip on" : "chip"} onClick={() => setTarget(value)}>
                  {value}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label>Max legs</label>
            <div className="chips" aria-label="Max legs">
              {["4", "5", "6"].map((value) => (
                <button key={value} type="button" className={maxLegs === value ? "chip on" : "chip"} onClick={() => setMaxLegs(value)}>
                  {value}
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="btn" disabled={pending || selected.length === 0} onClick={build}>
            {pending ? "Building…" : "Build"}
          </button>
        </div>
      </section>

      {slip?.error ? (
        <div className="warn a">
          <div>
            <b>{slip.blocked ? "SportyBet blocked this network" : "No slip"}</b>
            {slip.error}
          </div>
        </div>
      ) : null}

      {legs.length > 0 ? (
        <section>
          <h2>Your slip</h2>
          <div className="card sc">
            <div className="sch">
              <span>{fullCoverage ? "Chance this slip wins" : `Chance covers ${modeled.length} of ${legs.length} legs`}</span>
              <span className="mono">{legs.length === 1 ? "1 leg" : `${legs.length} legs`}</span>
            </div>
            {whole !== null ? (
              <div className="big">
                <b className={whole < 0.5 ? "lo" : undefined}>
                  {Math.round(whole * 100)}
                  <em>%</em>
                </b>
                <div className="side">
                  <div>
                    Odds <b className="mono">{slip?.combinedOdds ? formatOdds(slip.combinedOdds) : "—"}</b>
                  </div>
                  <div>
                    Break-even <b className="mono">{slip?.breakEven ? formatPct(slip.breakEven, 0) : "—"}</b>
                  </div>
                </div>
              </div>
            ) : (
              <p className="wn">None of these legs has a sharp chance, so the slip has no win figure.</p>
            )}
            {running.length > 0 ? (
              <>
                <div className="bars" aria-hidden="true">
                  {running.map((chance, index) => (
                    <i key={index} className={chance < 0.5 ? "lo" : undefined} style={{ height: `${Math.round(chance * 100)}%` }} />
                  ))}
                </div>
                <div className="barl">
                  <span>1 leg</span>
                  <span>{running.length === 1 ? "1 leg" : `${running.length} legs`}</span>
                </div>
              </>
            ) : null}
            {fullCoverage && whole !== null ? (
              <p className="wn">{chanceSentence(sharpProbs, whole)}</p>
            ) : modeled.length > 0 ? (
              <p className="wn">The other legs have no sharp chance, so they are left out of this figure.</p>
            ) : null}
            {slip?.targetMet === false ? <p className="note">No combination reached the target within the leg cap.</p> : null}
          </div>
          <div className="card">
            {legs.map((leg, index) => (
              <div className="leg" key={`${leg.eventId}-${leg.marketId}-${leg.outcomeId}-${index}`}>
                <div className="t">
                  <b>{leg.pick}</b>
                  <span className="mono">{formatOdds(leg.odds)}</span>
                </div>
                <div className="s">
                  {leg.home} v {leg.away} · {lagosDayLabel(leg.kickoff)} {lagosTime(leg.kickoff)}
                </div>
                <div className="p">
                  <span className="tag">{groupLabel(leg.marketKey)}</span>
                  {hasSharp(leg) ? <span className="tag g">{formatPct(leg.sharpP, 0)} sharp</span> : <span className="tag">Break-even {formatPct(new Decimal(1).div(leg.odds), 0)}</span>}
                  {runningByLeg[index] != null ? <span className="drop">slip {Math.round(runningByLeg[index] * 100)}%</span> : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {code ? (
        <section>
          <div className="card pad">
            <span className="meta">SportyBet code</span>
            <div className="code-line">{code}</div>
            <div className="pair">
              <button type="button" className="btn" onClick={() => copy(code, "Code copied.")}>
                Copy
              </button>
              {link ? (
                <a className="btn q wrap" href={link} target="_blank" rel="noreferrer">
                  Open in SportyBet
                </a>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {note && !code ? (
        <div className="warn a">
          <div>
            <b>No code</b>
            {note}
          </div>
        </div>
      ) : null}

      {text ? (
        <section>
          <div className="card pad">
            <div className="slip-copy">
              {text.split("\n").map((line, index) => (
                <div key={`${index}-${line}`}>{line}</div>
              ))}
            </div>
            <button type="button" className="btn q" onClick={() => copy(text, "Slip copied.")}>
              Copy slip
            </button>
          </div>
          {note && code ? <p className="note">{note}</p> : null}
        </section>
      ) : null}
    </div>
  );
}

function hasSharp(leg: BuiltLeg): boolean {
  const chance = Number(leg.sharpP);
  return leg.fair !== false && chance > 0 && chance < 1;
}

function groupLabel(key: MarketKey): string {
  const group = marketByKey(key)?.group;
  if (group === "result") return "Main";
  if (group === "goals") return "Goals";
  if (group === "handicap") return "Handicap";
  if (group === "corners") return "Corners";
  if (group === "half") return "1st half";
  return "Market";
}

function chanceSentence(probs: number[], whole: number): string {
  const lose = losesAbout(whole);
  const added = probs.length > 1 ? " Each leg you add cuts the chance." : "";
  if (probs.length < 2) return `${lose}${added}`;
  const drop = probs.length >= 3 ? 2 : 1;
  const left = withoutWeakest(probs, drop);
  const which = drop === 2 ? "two weakest legs" : "weakest leg";
  return `${lose}${added} Removing the ${which} takes it to ${Math.round(left * 100)}%.`;
}

function stepTarget(current: string, delta: number): string {
  const value = Number(current);
  const next = (Number.isFinite(value) ? value : 10) + delta;
  return String(Math.max(2, Math.min(100, next)));
}
