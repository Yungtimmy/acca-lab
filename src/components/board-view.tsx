"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { priceDraft, resolvedChance, resolvedPrice, useSlipDraft } from "@/lib/client/draft";
import { LEAGUES } from "@/lib/data/leagues";
import { BOOKS, MARKET_LABEL, type BoardLeg, type BoardPayload } from "@/lib/data/types";
import { lagosDate, lagosTime } from "@/lib/data/time";
import { Decimal } from "@/lib/math/decimal";
import { edgePoints, formatOdds, formatPct, formatPoints } from "@/lib/math/format";
import { BOARD_CHIPS, apiCallsLine, boardEmptyMessage, boardRows, dayTabs, groupByLeague, oddsStatusLine, successClock, teamCode, type BoardChip } from "@/lib/ui/present";
import { Icon } from "./icon";

export function BoardView({ data }: { data: BoardPayload }) {
  const router = useRouter();
  const { draft, update } = useSlipDraft(data.bankroll, data.example);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [league, setLeague] = useState("all");
  const [chip, setChip] = useState<BoardChip>("all");
  const [query, setQuery] = useState("");
  const [minSharp, setMinSharp] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [chanceFor, setChanceFor] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const tabs = useMemo(() => dayTabs(data.legs.map((leg) => leg.kickoff)), [data.legs]);
  const dayKey = pickedDay && tabs.some((tab) => tab.key === pickedDay) ? pickedDay : (tabs[0]?.key ?? lagosDate(new Date()));
  const pullSucceeded = !data.example && Boolean(successClock(data.pull.lastSuccessLabel));
  const leagueNames = useMemo(() => {
    const present = new Set(data.legs.map((leg) => leg.league));
    return LEAGUES.map((item) => item.name).filter((name) => present.has(name));
  }, [data.legs]);

  const rows = useMemo(
    () =>
      boardRows(data.legs, {
        dayKey,
        chip,
        league,
        query,
        minSharp,
        chanceOf: (leg) => resolvedChance(leg, draft).p,
        edgeOf: (leg) => {
          const price = resolvedPrice(leg, draft);
          const chance = resolvedChance(leg, draft).p;
          if (!price || !chance) return null;
          return edgePoints(chance, price);
        },
      }),
    [data.legs, dayKey, chip, league, query, minSharp, draft],
  );
  const groups = groupByLeague(rows);
  const slipLegs = draft.legIds.map((id) => data.legs.find((leg) => leg.id === id)).filter((leg): leg is BoardLeg => Boolean(leg));
  const ticket = priceDraft(slipLegs, draft);

  async function refresh() {
    setRefreshing(true);
    const response = await fetch("/api/refresh", { method: "POST" });
    const body = (await response.json()) as { noop?: boolean };
    setRefreshing(false);
    if (!body.noop) router.refresh();
  }

  function toggle(id: string) {
    update((current) => ({
      ...current,
      legIds: current.legIds.includes(id) ? current.legIds.filter((legId) => legId !== id) : [...current.legIds, id],
    }));
  }

  const dayHasGames = data.legs.some((leg) => lagosDate(leg.kickoff) === dayKey);
  const emptyCopy =
    rows.length === 0
      ? boardEmptyMessage({
          example: data.example,
          pullSucceeded,
          gamesInRange: data.legs.length,
          filteredOut: dayHasGames,
        })
      : null;
  const creditsText = apiCallsLine(data.credits, { example: data.example, pullSucceeded });
  const statusLine = oddsStatusLine({
    example: data.example,
    failed: data.pull.failed,
    lastSuccessLabel: data.pull.lastSuccessLabel,
  });

  return (
    <div className="stack page wide">
      <section>
        <div className="title-block">
          <div className="title-row">
            <h1>Board</h1>
            {data.example ? <span className="ex">Example data</span> : null}
          </div>
          <p className="sub">
            Sharp chance is Pinnacle and Betfair with the margin removed. Type your {draft.bookie} price to see the edge
          </p>
        </div>
        <p className="meta">
          {creditsText ? <>{creditsText} · </> : null}
          <button type="button" className="text-btn" onClick={refresh} disabled={refreshing}>
            {refreshing ? "Refreshing" : "Refresh"}
          </button>
        </p>
        {statusLine ? <p className="meta">{statusLine}</p> : null}
        {data.message ? <p className="note">{data.message}</p> : null}
        {tabs.length > 0 ? (
          <div className="day-tabs" role="tablist" aria-label="Match days">
            {tabs.map((tab) => (
              <button key={tab.key} type="button" role="tab" aria-selected={tab.key === dayKey} className={tab.key === dayKey ? "on" : ""} onClick={() => setPickedDay(tab.key)}>
                {tab.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="search-row">
          <label className="input text">
            <Icon name="search" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search team or league"
              aria-label="Search team or league"
            />
          </label>
          <button type="button" className="input filter-btn" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>
            <Icon name="sliders" />
            Filters
          </button>
        </div>
        {filtersOpen ? (
          <div className="card filter-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="field">
              <label>Bookie</label>
              <div className="seg">
                {BOOKS.map((book) => (
                  <button key={book} type="button" className={draft.bookie === book ? "on" : ""} onClick={() => update({ bookie: book })}>
                    {book}
                  </button>
                ))}
              </div>
            </div>
            <button type="button" className={minSharp ? "chip on" : "chip"} onClick={() => setMinSharp((on) => !on)}>
              Sharp chance above 85%
            </button>
          </div>
        ) : null}
        {leagueNames.length > 0 ? (
          <div className="chips" aria-label="Leagues">
            <button type="button" className={league === "all" ? "chip on" : "chip"} onClick={() => setLeague("all")}>
              All leagues
            </button>
            {leagueNames.map((name) => (
              <button key={name} type="button" className={league === name ? "chip on" : "chip"} onClick={() => setLeague(name)}>
                {name}
              </button>
            ))}
          </div>
        ) : null}
        <div className="chips">
          {BOARD_CHIPS.map((item) => (
            <button key={item.id} type="button" className={chip === item.id ? "chip on" : "chip"} onClick={() => setChip(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <div className="board-layout">
        <div className="stack">
          {slipLegs.length > 0 ? (
            <section className="slip-banner">
              <div className="card banner">
                <div className="grow">
                  <b>Slip in progress</b>
                  <div className="note mono">
                    {slipLegs.length} legs
                    {ticket.combinedOdds ? ` · ${formatOdds(ticket.combinedOdds)}` : ""}
                    {ticket.expectedReturn ? (
                      <>
                        {" · "}
                        <span className={ticket.expectedReturn.gt(0) ? "pos" : "neg"}>{formatPoints(ticket.expectedReturn.mul(100))}% expected</span>
                      </>
                    ) : null}
                  </div>
                </div>
                <Link className="btn sm" href="/slip">
                  Open
                </Link>
              </div>
            </section>
          ) : null}
          {groups.length === 0 ? (
            <section>
              <div className="card empty-note">
                <p>{emptyCopy}</p>
              </div>
            </section>
          ) : (
            groups.map((group) => (
              <section key={group.league}>
                <h2>
                  {group.league} <small>{group.legs.length}</small>
                </h2>
                <div className="league-cards">
                  {group.legs.map((leg) => (
                    <MatchCard
                      key={leg.id}
                      leg={leg}
                      price={resolvedPrice(leg, draft)}
                      chance={resolvedChance(leg, draft)}
                      inSlip={draft.legIds.includes(leg.id)}
                      editing={editing === leg.id}
                      settingChance={chanceFor === leg.id}
                      onToggle={() => toggle(leg.id)}
                      onEdit={() => setEditing(leg.id)}
                      onChance={() => setChanceFor(leg.id)}
                      onPrice={(next) => {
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
                      }}
                      onCloseEdit={() => setEditing(null)}
                      onSaveChance={(probability) => {
                        update((current) => ({ ...current, chances: { ...current.chances, [leg.id]: probability } }));
                        setChanceFor(null);
                      }}
                      onCloseChance={() => setChanceFor(null)}
                    />
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
        <aside className="slip-side">
          {slipLegs.length > 0 ? (
            <>
              <div className="card pad">
                <b>Slip in progress</b>
                <div>
                  {slipLegs.map((leg) => (
                    <div className="kv" key={leg.id}>
                      <span className="dim">
                        {leg.pick} · {leg.home}
                      </span>
                      <b>{resolvedPrice(leg, draft) ? formatOdds(resolvedPrice(leg, draft)!) : "—"}</b>
                    </div>
                  ))}
                </div>
                <div>
                  <div className="kv">
                    <span className="dim">Combined odds</span>
                    <b>{ticket.combinedOdds ? formatOdds(ticket.combinedOdds) : "—"}</b>
                  </div>
                  <div className="kv">
                    <span className="dim">Model hit rate</span>
                    <b>{ticket.modelHitRate ? formatPct(ticket.modelHitRate, 1) : "—"}</b>
                  </div>
                  <div className="kv">
                    <span className="dim">Expected return</span>
                    <b className={ticket.expectedReturn ? (ticket.expectedReturn.gt(0) ? "pos" : "neg") : "dim"}>
                      {ticket.expectedReturn ? `${formatPoints(ticket.expectedReturn.mul(100))}%` : "—"}
                    </b>
                  </div>
                </div>
              </div>
              <Link className="btn" href="/slip">
                Open in slip builder
              </Link>
            </>
          ) : (
            <div className="card empty-note">
              <b className="cond title-18">No legs yet</b>
              <p className="sub">Add picks from the board.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function MatchCard({
  leg,
  price,
  chance,
  inSlip,
  editing,
  settingChance,
  onToggle,
  onEdit,
  onChance,
  onPrice,
  onCloseEdit,
  onSaveChance,
  onCloseChance,
}: {
  leg: BoardLeg;
  price: string | null;
  chance: { p: string | null; label: string; manual: boolean };
  inSlip: boolean;
  editing: boolean;
  settingChance: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onChance: () => void;
  onPrice: (odds: string) => void;
  onCloseEdit: () => void;
  onSaveChance: (probability: string) => void;
  onCloseChance: () => void;
}) {
  const edge = price && chance.p ? edgePoints(chance.p, price) : null;
  const canAdd = edge !== null && edge.gt(0);
  return (
    <article className="card mc">
      <div className="h">
        <div className="teams">
          <div className="tm">
            <span className="crest">{teamCode(leg.home)}</span>
            <span className="name">{leg.home}</span>
          </div>
          <div className="tm">
            <span className="crest">{teamCode(leg.away)}</span>
            <span className="name">{leg.away}</span>
          </div>
        </div>
        <span className="meta kick">{lagosTime(leg.kickoff)}</span>
      </div>
      <div className="f">
        <div className="pk">
          <b>{leg.pick}</b>
          <small>
            {MARKET_LABEL[leg.market]} · {chance.label}
          </small>
        </div>
        <div className="nums">
          <div>
            <small>Sharp</small>
            {chance.p ? <b>{formatPct(chance.p, 1)}</b> : <b className="dim">—</b>}
          </div>
          <div>
            <small>Odds</small>
            {editing ? (
              <input
                className="odds-edit"
                autoFocus
                inputMode="decimal"
                defaultValue={price ?? ""}
                aria-label={`Price for ${leg.pick}`}
                onBlur={(event) => {
                  const next = event.target.value.trim();
                  if (/^\d+(\.\d+)?$/.test(next) && Number(next) > 1) onPrice(next);
                  onCloseEdit();
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
              />
            ) : price ? (
              <button type="button" className="odds-hit" onClick={onEdit}>
                {formatOdds(price)}
              </button>
            ) : (
              <button type="button" className="addp" onClick={onEdit}>
                Add price
              </button>
            )}
          </div>
          <div>
            <small>Edge</small>
            {edge ? <b className={edge.gt(0) ? "pos" : edge.lt(0) ? "neg" : ""}>{formatPoints(edge)}</b> : <b className="dim">—</b>}
          </div>
        </div>
        {inSlip ? (
          <button type="button" className="add on" aria-label={`Remove ${leg.pick} from the slip`} onClick={onToggle}>
            <Icon name="check" size={16} />
          </button>
        ) : (
          <button type="button" className="add" aria-label={`Add ${leg.pick} to the slip`} disabled={!canAdd} onClick={onToggle}>
            <Icon name="plus" size={16} />
          </button>
        )}
      </div>
      {!chance.p ? (
        <div className="own">
          {settingChance ? (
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
                  if (probability.gt(0) && probability.lt(1)) onSaveChance(probability.toFixed(6));
                  else onCloseChance();
                } else onCloseChance();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          ) : (
            <button type="button" className="btn q sm" style={{ width: "100%" }} onClick={onChance}>
              Set my own chance
            </button>
          )}
        </div>
      ) : null}
    </article>
  );
}
