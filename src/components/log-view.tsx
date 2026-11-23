"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { LogSlip } from "@/lib/data/types";
import { BOOKS } from "@/lib/data/types";
import { rememberSlip, useLogRows } from "@/lib/client/log-store";
import { lagosDayLabel } from "@/lib/data/time";
import { formatAmountInput, formatNgn, formatOdds, formatPoints, formatSignedNgn } from "@/lib/math/format";
import { profit } from "@/lib/math/money";
import { recordStats } from "@/lib/stats";

export function LogView({ slips, example }: { slips: LogSlip[]; example: boolean }) {
  const router = useRouter();
  const rows = useLogRows(slips);
  const [filter, setFilter] = useState<"all" | "won" | "lost" | "pending">("all");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState({ bookmaker: "SportyBet", stake: "", pick: "", match: "", odds: "" });

  const visible = rows.filter((slip) => (filter === "all" ? true : slip.status === filter));
  const stats = useMemo(() => recordStats(rows), [rows]);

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
    if (!form.pick || !/^\d+(\.\d+)?$/.test(form.odds) || !/^\d+(\.\d+)?$/.test(form.stake)) return;
    const response = await fetch("/api/slips", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        bookmaker: form.bookmaker,
        stake: form.stake,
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
    <>
      <div className="head">
        <div>
          <h1>Slip log</h1>
          <p className="sub">Every slip you book. Mark the result when it settles. Losses stay on the record</p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {example ? <span className="tag a">Example data</span> : null}
          <button type="button" className="btn" onClick={() => setOpen((value) => !value)}>
            Log a slip
          </button>
        </div>
      </div>
      <div className="panel stats">
        <div className="stat">
          <small>Return on stakes</small>
          <b className={stats.roi && stats.roi.gt(0) ? "pos" : stats.roi && stats.roi.lt(0) ? "neg" : ""}>
            {stats.roi ? `${formatPoints(stats.roi.mul(100))}%` : "—"}
          </b>
        </div>
        <div className="stat">
          <small>Profit</small>
          <b>{formatNgn(stats.profit)}</b>
        </div>
        <div className="stat">
          <small>Staked</small>
          <b>{formatNgn(stats.staked)}</b>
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
      </div>
      <div className="panel">
        {open ? (
          <div className="log-form">
            <div className="row">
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
                  <input id="log-stake" value={formatAmountInput(form.stake)} onChange={(event) => setForm({ ...form, stake: event.target.value.replace(/[^\d.]/g, "") })} />
                </div>
              </div>
              <div className="field">
                <label htmlFor="log-odds">Odds</label>
                <div className="input">
                  <input id="log-odds" value={form.odds} onChange={(event) => setForm({ ...form, odds: event.target.value })} />
                </div>
              </div>
            </div>
            <div className="row">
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
              <button type="button" className="btn" style={{ alignSelf: "end" }} onClick={logManual}>
                Save
              </button>
            </div>
          </div>
        ) : null}
        <div className="tbar">
          <h2>Slips</h2>
          <div className="seg">
            {(["all", "won", "lost", "pending"] as const).map((item) => (
              <button key={item} type="button" className={filter === item ? "on" : ""} onClick={() => setFilter(item)}>
                {item === "all" ? "All" : item === "won" ? "Won" : item === "lost" ? "Lost" : "Pending"}
              </button>
            ))}
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Bookmaker</th>
              <th className="n">Legs</th>
              <th className="n">Odds</th>
              <th className="n">Stake</th>
              <th>Result</th>
              <th className="n">Profit</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((slip) => (
              <tr key={slip.id}>
                <td className="mono dim">{lagosDayLabel(slip.placedOn)}</td>
                <td>
                  {slip.bookmaker}
                  {slip.example && !example ? <small className="mk">Example</small> : null}
                </td>
                <td className="n">{slip.legs.length}</td>
                <td className="n">{formatOdds(slip.odds)}</td>
                <td className="n">{formatNgn(slip.stake)}</td>
                <td>
                  {slip.status === "pending" || editing === slip.id ? (
                    <span className="result-actions">
                      <button type="button" className="btn q sm" onClick={() => settle(slip, "won")}>
                        Won
                      </button>
                      <button type="button" className="btn q sm" onClick={() => settle(slip, "lost")}>
                        Lost
                      </button>
                      <button type="button" className="btn q sm" onClick={() => settle(slip, "void")}>
                        Void
                      </button>
                    </span>
                  ) : (
                    <span className={slip.status === "won" ? "tag g" : slip.status === "lost" ? "tag r" : "tag"}>
                      {slip.status === "won" ? "Won" : slip.status === "lost" ? "Lost" : "Void"}
                    </span>
                  )}
                </td>
                <td className="n mono">
                  {slip.status === "pending" ? (
                    <span className="dim">—</span>
                  ) : slip.status === "void" ? (
                    <span className="dim">₦0</span>
                  ) : (
                    <span className={slip.status === "won" ? "pos" : "neg"}>{formatSignedNgn(profit(slip.stake, slip.odds, slip.status === "won"))}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {editing ? (
          <div className="log-form">
            <p className="note">Which legs missed. Uncheck a leg that lost, then save. Losses stay on the record.</p>
            {(rows.find((slip) => slip.id === editing)?.legs ?? []).map((leg) => (
              <label key={leg.id} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={leg.result !== "lost"}
                  onChange={(event) => {
                    const slip = rows.find((item) => item.id === editing);
                    if (!slip) return;
                    rememberSlip(
                      {
                        ...slip,
                        legs: slip.legs.map((item) =>
                          item.id === leg.id ? { ...item, result: event.target.checked ? "won" : "lost" } : item,
                        ),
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
            <button
              type="button"
              className="btn sm"
              style={{ alignSelf: "flex-start" }}
              onClick={() => {
                const slip = rows.find((item) => item.id === editing);
                if (slip) void saveLegResults(slip);
              }}
            >
              Save result
            </button>
          </div>
        ) : null}
      </div>
      <p className="note" style={{ marginTop: 12 }}>
        Return on stakes counts settled slips only. Pending slips are left out until they settle
      </p>
    </>
  );
}
