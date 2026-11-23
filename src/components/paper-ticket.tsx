import type { AccaTicket } from "@/lib/math/acca";
import { formatOdds, formatPoints } from "@/lib/math/format";
import { BreakEven } from "./break-even";

export function PaperTicket({
  label,
  bookie,
  rows,
  ticket,
}: {
  label: string;
  bookie: string;
  rows: Array<{ pick: string; team: string; odds: string | null }>;
  ticket: AccaTicket;
}) {
  const expected = ticket.expectedReturn;
  return (
    <div className="ticket">
      <div className="tt">
        <div className="ticket-top">
          <span className="dim ticket-kicker">
            {label} · {rows.length} {rows.length === 1 ? "leg" : "legs"}
          </span>
          <span className="mono dim ticket-book">
            {bookie}
          </span>
        </div>
        <div className="odds-line">
          <b className="big">{ticket.combinedOdds ? formatOdds(ticket.combinedOdds) : "—"}</b>
          {expected ? (
            <span className={`mono expected ${expected.gt(0) ? "pos" : "neg"}`}>{formatPoints(expected.mul(100))}% expected</span>
          ) : (
            <span className="mono dim expected">—</span>
          )}
        </div>
        <BreakEven model={ticket.modelHitRate} breakEven={ticket.breakEvenP} paper />
      </div>
      <div className="ticket-split">
        <span className="notch l" />
        <span className="notch r" />
        <div className="perf" />
      </div>
      <div className="tb">
        {rows.map((row) => (
          <div className="kv" key={`${row.pick}-${row.team}`}>
            <span>
              {row.pick} <span className="dim">· {row.team}</span>
            </span>
            <b>{row.odds ? formatOdds(row.odds) : "—"}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
