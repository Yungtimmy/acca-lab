"use client";

import { useState } from "react";
import { lagosDate, lagosDayLabel, lagosTime, shiftDate } from "@/lib/data/time";
import { nearestGap } from "@/lib/math/arb";
import { formatNgn, formatOdds, formatWholeNairaInput } from "@/lib/math/format";
import { BOOK_FAILURE } from "@/lib/sportybet/share";

type ArbLeg = {
  book: string;
  pick: string;
  odds: string;
  stake: string;
  returns: string;
  marketId?: string;
  outcomeId?: string;
  specifier?: string | null;
};

type Opportunity = {
  eventId: string;
  league: string;
  home: string;
  away: string;
  kickoff: string;
  structure: string;
  bookPct: string;
  margin: string;
  arb: boolean;
  legs: ArbLeg[];
};

type Scan = {
  ok: boolean;
  sport?: string;
  error?: string | null;
  message?: string | null;
  blocked?: boolean;
  listed?: number;
  matched?: number;
  calls?: number;
  gaps?: number;
  credits?: { remaining: number | null };
  oddsError?: string | null;
  opportunities?: Opportunity[];
};

type Ticket = { code?: string; link?: string; note?: string };

export function ArbView() {
  const today = lagosDate(new Date());
  const lastDay = shiftDate(today, 7);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [sport, setSport] = useState<"basketball" | "football" | "combat">("basketball");
  const [bankroll, setBankroll] = useState("10,000");
  const [onlyGaps, setOnlyGaps] = useState(true);
  const [pending, setPending] = useState(false);
  const [scan, setScan] = useState<Scan | null>(null);
  const [tickets, setTickets] = useState<Record<string, Ticket>>({});
  const [note, setNote] = useState<string | null>(null);

  const opportunities = scan?.opportunities ?? [];
  const shown = onlyGaps ? opportunities.filter((item) => item.arb) : opportunities;
  const gaps = opportunities.filter((item) => item.arb).length;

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

  async function find() {
    setPending(true);
    setNote(null);
    setScan(null);
    setTickets({});
    try {
      const response = await fetch(scanUrl(sport), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sport, bankroll, fromDate, toDate }),
      });
      const payload = ((await response.json().catch(() => null)) as Scan | null) ?? {
        ok: false,
        error: "The scan didn't answer.",
      };
      setScan(payload);
    } catch {
      setScan({ ok: false, error: "The scan didn't answer." });
    } finally {
      setPending(false);
    }
  }

  async function book(opportunity: Opportunity, leg: ArbLeg) {
    const key = ticketKey(opportunity, leg);
    if (!leg.marketId || !leg.outcomeId) return;
    setNote(null);
    try {
      const response = await fetch("/api/sportybet/book", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          selections: [
            { eventId: opportunity.eventId, marketId: leg.marketId, outcomeId: leg.outcomeId, specifier: leg.specifier ?? null },
          ],
        }),
      });
      const ticket = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string; shareCode?: string; shareUrl?: string }
        | null;
      if (!response.ok || !ticket?.ok || !ticket.shareCode) {
        setTickets((current) => ({ ...current, [key]: { note: ticket?.error || BOOK_FAILURE } }));
        return;
      }
      setTickets((current) => ({
        ...current,
        [key]: { code: ticket.shareCode, link: ticket.shareUrl },
      }));
    } catch {
      setTickets((current) => ({ ...current, [key]: { note: BOOK_FAILURE } }));
    }
  }

  async function copy(value: string) {
    await navigator.clipboard.writeText(value);
    setNote("Copied.");
  }

  return (
    <div className="stack page arb-page">
      <section>
        <h1>Arb</h1>
        <p className="sub">
          Every result covered at the better of the two prices: SportyBet in naira, Pinnacle as the sharp side. Nothing is
          placed here. You get the picks, the stakes and a SportyBet code.
        </p>
      </section>

      <section>
        <h2>Scan</h2>
        <div className="chips" aria-label="Sport">
          {(["basketball", "football", "combat"] as const).map((id) => (
            <button
              key={id}
              type="button"
              className={sport === id ? "chip on" : "chip"}
              onClick={() => {
                setSport(id);
                setScan(null);
              }}
            >
              {id === "basketball" ? "Basketball" : id === "football" ? "Football" : "Boxing & MMA"}
            </button>
          ))}
        </div>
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
          <label htmlFor="arb-bankroll">Total to stake</label>
          <div className="input">
            <em>₦</em>
            <input
              id="arb-bankroll"
              inputMode="numeric"
              placeholder="10,000"
              value={bankroll}
              onChange={(event) => setBankroll(formatWholeNairaInput(event.target.value))}
            />
          </div>
        </div>
        <div className="chips" aria-label="Filter">
          <button type="button" className={onlyGaps ? "chip on" : "chip"} onClick={() => setOnlyGaps(true)}>
            Only 5%+ arbs
          </button>
          <button type="button" className={onlyGaps ? "chip" : "chip on"} onClick={() => setOnlyGaps(false)}>
            Every match
          </button>
        </div>
        <button type="button" className="btn" disabled={pending} onClick={find}>
          {pending ? "Scanning…" : "Find arbs"}
        </button>
      </section>

      {scan?.error ? <p className="note">{scan.error}</p> : null}

      {scan?.ok ? (
        <section>
          <h2>
            Prices <small>{summary(scan, gaps)}</small>
          </h2>
          {shown.length === 0 ? (
            <p className="note">
              {opportunities.length === 0
                ? scan.message ?? "No fixture matched a Pinnacle line, so there is nothing to compare."
                : "No arb above 5% in these matches. Switch to Every match to see how close they came."}
            </p>
          ) : null}
          <div className="stack arbs">
            {shown.map((opportunity) => {
              const margin = Number(opportunity.margin);
              const gap = opportunity.arb
                ? null
                : nearestGap(opportunity.legs.map((leg) => ({ book: leg.book, pick: leg.pick, odds: leg.odds })));
              const sportyLegs = opportunity.legs.filter((leg) => leg.book === "SportyBet" && leg.marketId);
              return (
                <article className="card pad arb-card" key={opportunity.eventId}>
                  <div className="arb-head">
                    <div>
                      <b>
                        {opportunity.home} v {opportunity.away}
                      </b>
                      <p className="note">
                        {opportunity.league} · {lagosDayLabel(opportunity.kickoff)} {lagosTime(opportunity.kickoff)} ·{" "}
                        {opportunity.structure}
                      </p>
                    </div>
                    <div className={opportunity.arb ? "arb-gap on" : "arb-gap"}>
                      <b>
                        {margin >= 0 ? "+" : "−"}
                        {Math.abs(margin * 100).toFixed(2)}%
                      </b>
                      <span>{opportunity.arb ? "arb 5%+" : "under 5%"}</span>
                    </div>
                  </div>
                  <div className="arb-legs">
                    {opportunity.legs.map((leg, index) => (
                      <div className="arb-leg" key={`${leg.book}-${leg.pick}-${index}`}>
                        <div className="arb-pick">
                          <span className="tag">{leg.book}</span>
                          <b>{leg.pick}</b>
                          <span className="mono">{formatOdds(leg.odds)}</span>
                        </div>
                        <div className="arb-money">
                          <span className="mono">{formatNgn(leg.stake)}</span>
                          <span className="note">pays {formatNgn(leg.returns)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="arb-foot">
                    <span className="note">
                      Book {Number(Number(opportunity.bookPct) * 100).toFixed(2)}% · {cashLine(opportunity, bankroll)}
                      {gap ? ` · needs ${gap.pick} at ${formatOdds(gap.needed)} (now ${formatOdds(gap.odds)})` : ""}
                    </span>
                    <button type="button" className="btn sm" onClick={() => copy(slipText(opportunity))}>
                      Copy picks
                    </button>
                  </div>
                  {sportyLegs.length > 0 ? (
                    <div className="arb-codes">
                      {sportyLegs.map((leg) => {
                        const ticket = tickets[ticketKey(opportunity, leg)];
                        return (
                          <div className="arb-code" key={ticketKey(opportunity, leg)}>
                            {ticket?.code ? (
                              <p className="meta">
                                {leg.pick} code <b>{ticket.code}</b>
                                {ticket.link ? (
                                  <>
                                    {" · "}
                                    <a href={ticket.link} target="_blank" rel="noreferrer">
                                      Open in SportyBet
                                    </a>
                                  </>
                                ) : null}
                              </p>
                            ) : ticket?.note ? (
                              <p className="note">{ticket.note}</p>
                            ) : (
                              <button type="button" className="btn sm" onClick={() => book(opportunity, leg)}>
                                Get {leg.pick} code
                              </button>
                            )}
                          </div>
                        );
                      })}
                      {sportyLegs.length > 1 ? (
                        <p className="note">
                          Two SportyBet legs are on this cover, so each one gets its own code. Place them as two separate
                          bets.
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="note">Every leg is on Pinnacle, so there is no SportyBet code for this one.</p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {scan?.oddsError ? <p className="note">{scan.oddsError}</p> : null}
      {note ? <p className="note">{note}</p> : null}
      <p className="note">
        The percentage is the guaranteed return on the whole stake: 1 ÷ (sum of 1/odds) − 1. Only a cover that returns more
        than 5% is marked “arb 5%+”. A card marked “under 5%” either returns less than that or loses that share whatever the
        result, and names the single price that has to move to take it above 5%. 5% on ₦10,000 is ₦500.
      </p>
      <p className="note">
        Football, basketball, boxing and MMA. Wrestling is not priced by either feed, so it can’t be listed here.
      </p>
      <p className="note">
        Pinnacle prices can be a minute or two behind. Check the price on the book before you stake, and expect the gap to
        close if either side moves. A voided leg leaves the other side uncovered.
      </p>
      <p className="note">For one person. Not betting advice, and no result is guaranteed. 18+</p>
    </div>
  );
}

function scanUrl(sport: "basketball" | "football" | "combat"): string {
  if (sport === "basketball") return "/api/arb/basketball";
  if (sport === "combat") return "/api/arb/combat";
  return "/api/arb";
}

function summary(scan: Scan, gaps: number): string {
  const bits = [`${scan.matched ?? 0} of ${scan.listed ?? 0} matched Pinnacle`];
  bits.push(gaps === 1 ? "1 arb above 5%" : `${gaps} arbs above 5%`);
  if (scan.credits?.remaining != null) bits.push(`${scan.credits.remaining} calls left`);
  return bits.join(" · ");
}

function cashLine(opportunity: Opportunity, bankroll: string): string {
  const total = Number(bankrollValue(bankroll));
  const back = total / Number(opportunity.bookPct);
  const diff = back - total;
  return diff >= 0
    ? `${formatNgn(back.toFixed(2))} back · locks in ${formatNgn(diff.toFixed(2))}`
    : `${formatNgn(back.toFixed(2))} back · loses ${formatNgn(Math.abs(diff).toFixed(2))}`;
}

function ticketKey(opportunity: Opportunity, leg: ArbLeg): string {
  return `${opportunity.eventId}:${leg.marketId ?? ""}:${leg.outcomeId ?? ""}`;
}

function bankrollValue(value: string): string {
  const digits = value.replace(/[^\d]/g, "");
  return digits || "0";
}

function slipText(opportunity: Opportunity): string {
  const lines = [`${opportunity.home} v ${opportunity.away} — ${lagosDayLabel(opportunity.kickoff)} ${lagosTime(opportunity.kickoff)}`];
  for (const leg of opportunity.legs) {
    lines.push(`${leg.pick}: ${leg.book} @ ${formatOdds(leg.odds)} — ${formatNgn(leg.stake)} (pays ${formatNgn(leg.returns)})`);
  }
  lines.push(`Book ${Number(Number(opportunity.bookPct) * 100).toFixed(2)}%, margin ${Number(opportunity.margin) > 0 ? "+" : ""}${(Number(opportunity.margin) * 100).toFixed(1)}%`);
  return lines.join("\n");
}
