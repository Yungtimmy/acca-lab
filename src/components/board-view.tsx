"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BOOKS, MARKET_LABEL, type BoardLeg, type BoardPayload, type MarketKey } from "@/lib/data/types";
import { lagosDate, lagosTime, shiftDate } from "@/lib/data/time";
import { resolvedChance, resolvedPrice, useSlipDraft } from "@/lib/client/draft";
import { priceAcca } from "@/lib/math/acca";
import { Decimal } from "@/lib/math/decimal";
import { edgePoints, formatOdds, formatPct, formatPoints } from "@/lib/math/format";

const FILTERS: Array<{ id: "all" | MarketKey; label: string }> = [
  { id: "all", label: "All markets" },
  { id: "h2h", label: "1X2" },
  { id: "double_chance", label: "Double chance" },
  { id: "spreads", label: "Handicap" },
  { id: "totals", label: "Over/under" },
  { id: "btts", label: "Both teams to score" },
];

export function BoardView({ data }: { data: BoardPayload }) {
  const router = useRouter();
  const { draft, update } = useSlipDraft(data.bankroll, data.example);
  const [day, setDay] = useState<"today" | "tomorrow">("today");
  const [market, setMarket] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [minSharp, setMinSharp] = useState(false);
  const [booksOpen, setBooksOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [chanceFor, setChanceFor] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(data.message);
  const [refreshing, setRefreshing] = useState(false);

  const today = lagosDate(new Date());
  const tomorrow = shiftDate(today, 1);
  const dayKey = day === "today" ? today : tomorrow;

  const rows = useMemo(() => {
    return data.legs
      .filter((leg) => lagosDate(leg.kickoff) === dayKey)
      .filter((leg) => (market === "all" ? leg.featured || !leg.example : leg.market === market))
      .filter((leg) => {
        if (!minSharp) return true;
        const chance = resolvedChance(leg, draft).p;
        if (!chance) return true;
        return new Decimal(chance).gte("0.85");
      })
      .sort((a, b) => a.boardOrder - b.boardOrder);
  }, [data.legs, dayKey, market, minSharp, draft]);

  const slipLegs = draft.legIds
    .map((id) => data.legs.find((leg) => leg.id === id))
    .filter((leg): leg is BoardLeg => Boolean(leg));
  const ticket = priceTicket(slipLegs, draft);

  async function refresh() {
    setRefreshing(true);
    const response = await fetch("/api/refresh", { method: "POST" });
    const body = (await response.json()) as { message?: string; noop?: boolean };
    setNote(body.message ?? null);
    setRefreshing(false);
    if (!body.noop) router.refresh();
  }

  function add(id: string) {
    update((current) => ({ ...current, legIds: current.legIds.includes(id) ? current.legIds : [...current.legIds, id] }));
  }

  return (
    <>
      <div className="head">
        <div>
          <h1>Board</h1>
          <p className="sub">Sharp chance is Pinnacle and Betfair with the margin removed. Type your bookie&apos;s price to see the edge</p>
        </div>
        <div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end" }}>
            {data.example ? <span className="tag a">Example data</span> : null}
            <div className="seg">
              <button type="button" className={day === "today" ? "on" : ""} onClick={() => setDay("today")}>
                Today
              </button>
              <button type="button" className={day === "tomorrow" ? "on" : ""} onClick={() => setDay("tomorrow")}>
                Tomorrow
              </button>
            </div>
          </div>
          <p className="credits mono">
            Odds updated {data.credits.updatedLabel} · {data.credits.remaining ?? "—"} of {data.credits.budget} credits left
            {" · "}
            <button type="button" onClick={refresh} disabled={refreshing}>
              {refreshing ? "Refreshing" : "Refresh"}
            </button>
          </p>
          {note ? <p className="credits">{note}</p> : null}
        </div>
      </div>
      <div className="wrap">
        <div className="panel">
          <div className="bar">
            {FILTERS.map((filter) => (
              <button key={filter.id} type="button" className={market === filter.id ? "chip on" : "chip"} onClick={() => setMarket(filter.id)}>
                {filter.label}
              </button>
            ))}
            <span className="sp" />
            <div className="book-menu">
              <button type="button" className="chip" onClick={() => setBooksOpen((open) => !open)}>
                Bookie: {draft.bookie}
              </button>
              {booksOpen ? (
                <div className="menu">
                  {BOOKS.map((book) => (
                    <button
                      key={book}
                      type="button"
                      onClick={() => {
                        update({ bookie: book });
                        setBooksOpen(false);
                      }}
                    >
                      {book}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <button type="button" className={minSharp ? "chip on" : "chip"} onClick={() => setMinSharp((on) => !on)}>
              Sharp chance above 85%
            </button>
          </div>
          <table>
            <thead>
              <tr>
                <th>Kick-off</th>
                <th>Match</th>
                <th>Pick</th>
                <th className="n">Sharp chance</th>
                <th className="n">Bookie odds</th>
                <th className="n">Bookie %</th>
                <th className="n">Edge</th>
                <th className="n" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="dim">
                    Nothing on the board for this day.
                  </td>
                </tr>
              ) : (
                rows.map((leg) => {
                  const price = resolvedPrice(leg, draft);
                  const chance = resolvedChance(leg, draft);
                  const edge = price && chance.p ? edgePoints(chance.p, price) : null;
                  const inSlip = draft.legIds.includes(leg.id);
                  const faint = edge !== null && edge.lte(0);
                  return (
                    <tr key={leg.id} className={faint ? "faint" : ""}>
                      <td className="mono dim">{lagosTime(leg.kickoff)}</td>
                      <td className="match">
                        <b>
                          {leg.home} v {leg.away}
                        </b>
                        <small>{leg.league}</small>
                      </td>
                      <td>
                        {leg.pick}
                        <small className="mk">{MARKET_LABEL[leg.market]}</small>
                      </td>
                      <td className="n">
                        {chance.p ? formatPct(chance.p, 1) : <span className="dim">—</span>}
                        <small className="mk">{chance.label}</small>
                      </td>
                      <td className="n">
                        {editing === leg.id ? (
                          <input
                            className="odds-edit"
                            autoFocus
                            inputMode="decimal"
                            defaultValue={price ?? ""}
                            aria-label={`Price for ${leg.pick}`}
                            onBlur={(event) => {
                              const next = event.target.value.trim();
                              if (/^\d+(\.\d+)?$/.test(next) && Number(next) > 1) {
                                update((current) => ({ ...current, prices: { ...current.prices, [leg.id]: next } }));
                                void fetch("/api/prices", {
                                  method: "POST",
                                  headers: { "content-type": "application/json" },
                                  body: JSON.stringify({
                                    fixtureId: leg.fixtureId,
                                    market: leg.market,
                                    selection: leg.pick,
                                    bookmaker: draft.bookie,
                                    odds: next,
                                  }),
                                });
                              }
                              setEditing(null);
                            }}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") event.currentTarget.blur();
                            }}
                          />
                        ) : price ? (
                          <button type="button" className="mono" style={{ background: "none", border: 0 }} onClick={() => setEditing(leg.id)}>
                            {formatOdds(price)}
                          </button>
                        ) : (
                          <button type="button" className="addp" onClick={() => setEditing(leg.id)}>
                            Add price
                          </button>
                        )}
                      </td>
                      <td className="n">{price ? formatPct(new Decimal(1).div(price), 1) : <span className="dim">—</span>}</td>
                      <td className="n">
                        {edge ? <span className={edge.gt(0) ? "pos" : edge.lt(0) ? "neg" : ""}>{formatPoints(edge)}</span> : <span className="dim">—</span>}
                      </td>
                      <td className="n">
                        {inSlip ? (
                          <span className="tag g">In slip</span>
                        ) : edge && edge.gt(0) ? (
                          <button type="button" className="btn q sm" onClick={() => add(leg.id)}>
                            Add
                          </button>
                        ) : !chance.p ? (
                          chanceFor === leg.id ? (
                            <input
                              className="odds-edit"
                              autoFocus
                              inputMode="decimal"
                              placeholder="85"
                              aria-label={`Your chance for ${leg.pick}`}
                              onBlur={(event) => {
                                const next = event.target.value.trim().replace("%", "");
                                if (/^\d+(\.\d+)?$/.test(next)) {
                                  const probability = new Decimal(next).div(100);
                                  if (probability.gt(0) && probability.lt(1)) {
                                    update((current) => ({
                                      ...current,
                                      chances: { ...current.chances, [leg.id]: probability.toFixed(6) },
                                    }));
                                  }
                                }
                                setChanceFor(null);
                              }}
                            />
                          ) : (
                            <button type="button" className="btn q sm" onClick={() => setChanceFor(leg.id)}>
                              Set my own chance
                            </button>
                          )
                        ) : edge && edge.lte(0) ? (
                          <span className="note">No edge</span>
                        ) : (
                          <span className="note">Needs your price</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="panel side">
          <h2>
            Current slip <span className="tag">{slipLegs.length} legs</span>
          </h2>
          <ul className="mini">
            {slipLegs.map((leg) => {
              const price = resolvedPrice(leg, draft);
              return (
                <li key={leg.id}>
                  <span>
                    {leg.pick} <span className="dim">· {leg.home}</span>
                  </span>
                  <b>{price ? formatOdds(price) : "—"}</b>
                </li>
              );
            })}
          </ul>
          <div>
            <div className="kv">
              <span>Combined odds</span>
              <b>{ticket.combinedOdds ? formatOdds(ticket.combinedOdds) : "—"}</b>
            </div>
            <div className="kv">
              <span>Model hit rate</span>
              <b>{ticket.modelHitRate ? formatPct(ticket.modelHitRate, 1) : "—"}</b>
            </div>
            <div className="kv">
              <span>Break-even hit rate</span>
              <b>{ticket.breakEvenP ? formatPct(ticket.breakEvenP, 1) : "—"}</b>
            </div>
            <div className="kv">
              <span>Expected return</span>
              <b className={ticket.expectedReturn ? (ticket.expectedReturn.gt(0) ? "pos" : ticket.expectedReturn.lt(0) ? "neg" : "") : ""}>
                {ticket.expectedReturn ? `${formatPoints(ticket.expectedReturn.mul(100))}%` : "—"}
              </b>
            </div>
          </div>
          <Link className="btn" href="/slip">
            Open in slip builder
          </Link>
          <p className="note">Edge is sharp chance minus bookie %, in points. Bookie % is 1 ÷ your odds and still includes the margin</p>
          {ticket.sameMatch ? (
            <p className="note">Same-match legs are in this slip, so the hit rate is not the product of the chances.</p>
          ) : null}
        </div>
      </div>
    </>
  );
}

function priceTicket(legs: BoardLeg[], draft: ReturnType<typeof useSlipDraft>["draft"]) {
  const combined = Object.entries(draft.combined).map(([fixtureId, value]) => ({
    fixtureId,
    odds: value.odds,
    modelP: value.p,
  }));
  return priceAcca(
    legs.map((leg) => ({
      id: leg.id,
      fixtureId: leg.fixtureId,
      odds: resolvedPrice(leg, draft),
      modelP: resolvedChance(leg, draft).p,
    })),
    combined,
  );
}
