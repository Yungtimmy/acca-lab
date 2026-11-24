"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { rememberSlip, useLogRows } from "@/lib/client/log-store";
import { BOOKS, type LogSlip } from "@/lib/data/types";
import { lagosDayLabel } from "@/lib/data/time";
import { formatNgn, formatOdds, formatPoints, formatSignedNgn, formatWholeNairaInput, wholeNairaDigits } from "@/lib/math/format";
import { EMPTY_SLIPS } from "@/lib/ui/present";
import { profit } from "@/lib/math/money";
import { recordStats } from "@/lib/stats";

export function LogView({ slips, example, note = null }: { slips: LogSlip[]; example: boolean; note?: string | null }) {
  const router = useRouter();
  const rows = useLogRows(slips);
  const [filter, setFilter] = useState<"all" | "won" | "lost" | "pending">("all");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState({ bookmaker: "SportyBet", stake: "", pick: "", match: "", odds: "" });

  const visible = rows.filter((slip) => (filter === "all" ? true : slip.status === filter));
  const stats = useMemo(() => recordStats(rows), [rows]);
  const editingSlip = rows.find((slip) => slip.id === editing) ?? null;

  async function settle(slip: LogSlip, status: "won" | "lost" | "void") {
    const legs =
      status === "won"
        ? slip.legs.map((leg) => ({ ...leg, result: "won" as const }))
        : status === "void"
          ? slip.legs.map((leg) => ({ ...leg, result: "void" as const }))
          : slip.legs.map((leg, index) => ({ ...leg, result: index === slip.legs.length - 1 ? ("lost" as const) : ("won" as const) }));
    const next = { ...slip, status, legs };
    const response = await fetch(`/api/slips/${slip.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status, legs: legs.map((leg) => ({ id: leg.id, result: leg.result })) }),
    });
    const body = (await response.json()) as { persisted?: boolean };
    if (body.persisted === false) rememberSlip(next, "overlay");
    if (status === "lost") setEditing(slip.id);
    else setEditing(null);
    if (body.persisted) router.refresh();
  }

  async function saveLegResults(slip: LogSlip) {
    const lost = slip.legs.some((leg) => leg.result === "lost");
    const status = lost ? "lost" : "won";
    const next = { ...slip, status: status as LogSlip["status"] };
    const response = await fetch(`/api/slips/${slip.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status, legs: slip.legs.map((leg) => ({ id: leg.id, result: leg.result })) }),
    });
    const body = (await response.json()) as { persisted?: boolean };
    if (body.persisted === false) rememberSlip(next, "overlay");
    setEditing(null);
    if (body.persisted) router.refresh();
  }

  async function logManual() {
    const stake = wholeNairaDigits(form.stake);
    if (!form.pick || !/^\d+(\.\d+)?$/.test(form.odds) || !stake) return;
    const response = await fetch("/api/slips", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        bookmaker: form.bookmaker,
        stake,
        legs: [
          {
            fixtureId: null,
            pick: form.pick,
            market: "Manual",
            matchLabel: form.match || "Manual",
            odds: form.odds,
            sharpP: null,
            sharpLabel: "No sharp line",
            manualOverride: false,
          },
        ],
      }),
    });
    const body = (await response.json()) as { slip?: LogSlip; persisted?: boolean };
    if (body.slip && body.persisted === false) rememberSlip(body.slip, "extra");
    setOpen(false);
    if (body.persisted) router.refresh();
  }

  return (
    <div className="stack page">
      <section>
        <div className="title-block">
          <div className="title-row">
            <h1>Log</h1>
            {example ? <span className="ex">Example data</span> : null}
          </div>
          <p className="sub">Every slip you book. Mark the result when it settles</p>
        </div>
      </section>
      <section className="statgrid">
        <div className="stat">
          <small>Return on stakes</small>
          <b className={stats.roi && stats.roi.gt(0) ? "pos" : stats.roi && stats.roi.lt(0) ? "neg" : ""}>
            {slips.length === 0 ? "0%" : stats.roi ? `${formatPoints(stats.roi.mul(100))}%` : "—"}
          </b>
        </div>
        <div className="stat">
          <small>Profit</small>
          <b>{formatNgn(stats.profit)}</b>
        </div>
        <div className="stat">
          <small>Slip hit rate</small>
          <b>
            {stats.slipsWon} of {stats.slipsSettled}
          </b>
        </div>
        <div className="stat">
          <small>Pick hit rate</small>
          <b>
            {stats.picksWon} of {stats.picksSettled}
          </b>
        </div>
      </section>
      <section>
        <div className="seg">
          {(["all", "won", "lost", "pending"] as const).map((item) => (
            <button key={item} type="button" className={filter === item ? "on" : ""} onClick={() => setFilter(item)}>
              {item === "all" ? "All" : item === "won" ? "Won" : item === "lost" ? "Lost" : "Pending"}
            </button>
          ))}
        </div>
        <div className="card">
          {note ? (
            <div className="row">
              <span className="dim">{note}</span>
            </div>
          ) : null}
          {!open && visible.length === 0 && !note ? (
            <div className="row">
              <span className="dim">{EMPTY_SLIPS}</span>
            </div>
          ) : null}
          {open ? (
            <div className="log-form">
              <div className="fields">
                <div className="field">
                  <label htmlFor="log-book">Bookmaker</label>
                  <div className="input">
                    <select id="log-book" value={form.bookmaker} onChange={(event) => setForm({ ...form, bookmaker: event.target.value })}>
                      {BOOKS.map((book) => (
                        <option key={book}>{book}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="log-stake">Stake</label>
                  <div className="input">
                    <em>₦</em>
                    <input
                      id="log-stake"
                      inputMode="numeric"
                      value={formatWholeNairaInput(form.stake)}
                      onChange={(event) => setForm({ ...form, stake: wholeNairaDigits(event.target.value) })}
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="log-odds">Odds</label>
                  <div className="input">
                    <input id="log-odds" value={form.odds} onChange={(event) => setForm({ ...form, odds: event.target.value })} />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="log-pick">Pick</label>
                  <div className="input">
                    <input id="log-pick" value={form.pick} onChange={(event) => setForm({ ...form, pick: event.target.value })} />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="log-match">Match</label>
                  <div className="input">
                    <input id="log-match" value={form.match} onChange={(event) => setForm({ ...form, match: event.target.value })} />
                  </div>
                </div>
              </div>
              <button type="button" className="btn sm" style={{ alignSelf: "flex-start" }} onClick={logManual}>
                Save
              </button>
            </div>
          ) : null}
          {visible.map((slip) => (
            <div className="row" key={slip.id}>
              <div className="grow">
                <b>
                  {slip.legs.length} legs · <span className="mono">{formatOdds(slip.odds)}</span>
                </b>
                <div className="note">
                  {lagosDayLabel(slip.placedOn)} · {slip.bookmaker} · {formatNgn(slip.stake)}
                  {slip.example && !example ? " · Example" : ""}
                </div>
              </div>
              {slip.status === "pending" || editing === slip.id ? (
                <div className="log-actions">
                  <button type="button" className="btn q sm" onClick={() => settle(slip, "won")}>
                    Won
                  </button>
                  <button type="button" className="btn q sm" onClick={() => settle(slip, "lost")}>
                    Lost
                  </button>
                  <button type="button" className="btn q sm" onClick={() => settle(slip, "void")}>
                    Void
                  </button>
                </div>
              ) : (
                <div className="log-right">
                  {slip.status === "void" ? (
                    <b className="mono dim">₦0</b>
                  ) : (
                    <b className={`mono ${slip.status === "won" ? "pos" : "neg"}`}>{formatSignedNgn(profit(slip.stake, slip.odds, slip.status === "won"))}</b>
                  )}
                  <span className={slip.status === "won" ? "tag g" : slip.status === "lost" ? "tag r" : "tag"}>
                    {slip.status === "won" ? "Won" : slip.status === "lost" ? "Lost" : "Void"}
                  </span>
                </div>
              )}
            </div>
          ))}
          {editingSlip ? (
            <div className="editor">
              <p className="note">Which legs missed. Uncheck a leg that lost, then save. Losses stay on the record.</p>
              {editingSlip.legs.map((leg) => (
                <label key={leg.id}>
                  <input
                    type="checkbox"
                    checked={leg.result !== "lost"}
                    onChange={(event) => {
                      rememberSlip(
                        {
                          ...editingSlip,
                          legs: editingSlip.legs.map((item) => (item.id === leg.id ? { ...item, result: event.target.checked ? "won" : "lost" } : item)),
                        },
                        "overlay",
                      );
                    }}
                  />
                  <span>
                    {leg.pick} <span className="dim">{leg.match}</span>
                  </span>
                </label>
              ))}
              <button type="button" className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => void saveLegResults(editingSlip)}>
                Save result
              </button>
            </div>
          ) : null}
        </div>
        <p className="note">
          Return counts settled slips only. {formatNgn(stats.staked)} staked so far
        </p>
        <button type="button" className="btn" onClick={() => setOpen((value) => !value)}>
          Log a slip
        </button>
      </section>
    </div>
  );
}
