"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { rememberSlip } from "@/lib/client/log-store";
import { lagosDayLabel, lagosTime } from "@/lib/data/time";
import type { BoardPayload, LogSlip } from "@/lib/data/types";
import { Decimal } from "@/lib/math/decimal";
import { formatOdds, formatPct, formatPoints, formatWholeNairaInput, wholeNairaDigits } from "@/lib/math/format";
import { BOOK_FAILURE, slipText } from "@/lib/sportybet/share";
import { breakEvenTone } from "@/lib/ui/present";
import { Icon } from "./icon";

const MARKETS = [
  { id: "double_chance", label: "Double chance" },
  { id: "h2h", label: "1X2" },
  { id: "totals", label: "Over/under" },
] as const;

const TARGETS = ["5", "10", "20", "50"];

type MarketId = (typeof MARKETS)[number]["id"];

type BuiltLeg = {
  fixtureId: string;
  eventId: string;
  league: string;
  home: string;
  away: string;
  kickoff: string;
  side: "1X" | "12" | "X2";
  pick: string;
  odds: string;
  sharpP: string;
  sharpLabel: string;
  edge: string;
};

type BuiltSlip = {
  ok: boolean;
  error?: string | null;
  example?: boolean;
  blocked?: boolean;
  targetMet?: boolean;
  withinBand?: boolean;
  combinedOdds?: string | null;
  hitChance?: string | null;
  breakEven?: string | null;
  ev?: string | null;
  unmatched?: number;
  legs?: BuiltLeg[];
  slip?: string;
};

export function BuildView({ data }: { data: BoardPayload }) {
  const router = useRouter();
  const [market, setMarket] = useState<MarketId>("double_chance");
  const [target, setTarget] = useState("10");
  const [maxLegs, setMaxLegs] = useState("");
  const [stake, setStake] = useState("");
  const [pending, setPending] = useState(false);
  const [slip, setSlip] = useState<BuiltSlip | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const legs = slip?.legs ?? [];
  const text = slip?.slip || (legs.length ? slipText(legs, slip?.combinedOdds ?? null) : "");
  const tone =
    slip?.hitChance && slip.breakEven ? breakEvenTone(new Decimal(slip.hitChance), new Decimal(slip.breakEven)) : "none";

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
          market,
          targetOdds: target,
          maxLegs: maxLegs.trim() ? Number(maxLegs) : null,
        }),
      });
      const body = (await response.json().catch(() => null)) as BuiltSlip | null;
      const built = body ?? { ok: false, error: "The builder didn't answer." };
      setSlip(built);
      if (!response.ok || !built.ok || !built.legs?.length || !built.targetMet) return;
      const booked = await fetch("/api/sportybet/book", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          selections: built.legs.map((leg) => ({ eventId: leg.eventId, side: leg.side })),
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

  async function save() {
    const amount = wholeNairaDigits(stake);
    if (!amount || !slip?.combinedOdds || legs.length === 0) return;
    const response = await fetch("/api/slips", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        bookmaker: "SportyBet",
        stake: amount,
        legs: legs.map((leg) => ({
          fixtureId: leg.fixtureId,
          pick: leg.pick,
          market: "Double chance",
          matchLabel: `${leg.home} v ${leg.away}`,
          odds: leg.odds,
          sharpP: leg.sharpP,
          sharpLabel: leg.sharpLabel,
        })),
      }),
    });
    const body = (await response.json()) as { error?: string; persisted?: boolean; slip?: LogSlip };
    if (!response.ok) {
      setNote(body.error ?? "The slip was not saved.");
      return;
    }
    if (body.persisted === false && body.slip) rememberSlip(body.slip, "extra");
    router.push("/log");
    router.refresh();
  }

  return (
    <div className="stack page">
      <section>
        <div className="title-row">
          <h1>Build</h1>
          {data.example ? <span className="ex">Example data</span> : null}
        </div>
        <p className="sub">Double chance from the sharp 1X2, priced on SportyBet. A share code is not a placed bet.</p>
      </section>

      <section>
        <div className="card pad">
          <div className="field">
            <label>Market</label>
            <div className="seg markets" role="group" aria-label="Market">
              {MARKETS.map((item) => (
                <button key={item.id} type="button" className={market === item.id ? "on" : ""} onClick={() => setMarket(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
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
            <label htmlFor="max-legs">Max legs</label>
            <div className="input">
              <input
                id="max-legs"
                inputMode="numeric"
                placeholder="12"
                value={maxLegs}
                onChange={(event) => setMaxLegs(event.target.value.replace(/[^\d]/g, "").slice(0, 2))}
              />
            </div>
          </div>
          <button type="button" className="btn" disabled={pending} onClick={build}>
            {pending ? "Building…" : "Build"}
          </button>
        </div>
      </section>

      {slip?.error ? (
        <div className="warn a">
          <Icon name="alert" />
          <div>
            <b>{slip.blocked ? "SportyBet blocked this network" : "No slip"}</b>
            {slip.error}
          </div>
        </div>
      ) : null}

      {legs.length > 0 ? (
        <section>
          <div className="card">
            {legs.map((leg, index) => {
            return (
                <div className="row leg" key={leg.eventId}>
                  <span className="leg-no mono dim">{index + 1}</span>
                  <div className="grow">
                    <b>
                      {leg.home} v {leg.away}
                    </b>
                    <div className="meta">
                      {leg.league} · {lagosDayLabel(leg.kickoff)} {lagosTime(leg.kickoff)} · {leg.pick}
                    </div>
                    <div className="nums">
                      <div>
                        <small>Pick</small>
                        <b>{leg.side}</b>
                      </div>
                      <div>
                        <small>Odds</small>
                        <b>{formatOdds(leg.odds)}</b>
                      </div>
                      <div>
                        <small>Sharp</small>
                        <b>{formatPct(leg.sharpP, 1)}</b>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="card pad">
            <div className="kv">
              <span>Combined odds</span>
              <b>{slip?.combinedOdds ? formatOdds(slip.combinedOdds) : "—"}</b>
            </div>
            <div className="kv">
              <span>Sharp hit chance</span>
              <b className={tone === "none" ? undefined : tone}>{slip?.hitChance ? formatPct(slip.hitChance, 1) : "—"}</b>
            </div>
            <div className="kv">
              <span>Break-even</span>
              <b>{slip?.breakEven ? formatPct(slip.breakEven, 1) : "—"}</b>
            </div>
            <div className="kv">
              <span>EV</span>
              <b className={tone === "none" ? undefined : tone}>{slip?.ev ? `${formatPoints(new Decimal(slip.ev).mul(100))}%` : "—"}</b>
            </div>
            {slip?.targetMet && slip.withinBand === false ? <p className="note">Combined odds sit more than 10% over the target.</p> : null}
            {slip?.targetMet === false ? <p className="note">No combination reached the target within the leg cap.</p> : null}
            {slip?.unmatched ? <p className="note">{slip.unmatched} sharp matches had no SportyBet price.</p> : null}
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
          <Icon name="alert" />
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
          <div className="field">
            <label htmlFor="build-stake">Stake to log</label>
            <div className="input">
              <em>₦</em>
              <input
                id="build-stake"
                inputMode="numeric"
                value={stake}
                onChange={(event) => setStake(formatWholeNairaInput(event.target.value))}
              />
            </div>
          </div>
          <button type="button" className="btn q" disabled={!wholeNairaDigits(stake)} onClick={save}>
            Save to Log
          </button>
          {note && code ? <p className="note">{note}</p> : null}
        </section>
      ) : null}
    </div>
  );
}

function stepTarget(current: string, delta: number): string {
  const value = Number(current);
  const next = (Number.isFinite(value) ? value : 10) + delta;
  return String(Math.max(2, Math.min(100, next)));
}
