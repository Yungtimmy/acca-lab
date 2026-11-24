"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { priceDraft, resolvedChance, resolvedPrice, useSlipDraft } from "@/lib/client/draft";
import type { BoardLeg, BoardPayload, LogSlip } from "@/lib/data/types";
import { lagosDate, lagosDayLabel } from "@/lib/data/time";
import { formatNgn, formatOdds, formatSignedNgn } from "@/lib/math/format";
import { profit } from "@/lib/math/money";
import { recordStats } from "@/lib/stats";
import { EMPTY_SLIPS, homeBlurb, lagosHeading, positiveEdgeLegs, sharpMatchCount } from "@/lib/ui/present";
import { Icon } from "./icon";
import { PaperTicket } from "./paper-ticket";

export function HomeView({ board, slips, note = null }: { board: BoardPayload; slips: LogSlip[]; note?: string | null }) {
  const router = useRouter();
  const { draft, update } = useSlipDraft(board.bankroll, board.example);
  const today = lagosDate(new Date());
  const recommended = positiveEdgeLegs(
    board.legs,
    today,
    (leg) => resolvedPrice(leg, draft),
    (leg) => resolvedChance(leg, draft).p,
  );
  const draftLegs = draft.legIds.map((id) => board.legs.find((leg) => leg.id === id)).filter((leg): leg is BoardLeg => Boolean(leg));
  const shown = draftLegs.length > 0 ? draftLegs : recommended;
  const custom = draftLegs.length > 0 && !sameIds(draftLegs, recommended);
  const label = custom ? "Slip in progress" : "Best slip today";
  const ticket = priceDraft(shown, draft);
  const stats = recordStats(slips);
  const recent = slips.slice(0, 3);
  const matches = sharpMatchCount(board.legs);

  function openBuilder() {
    if (draft.legIds.length === 0 && recommended.length > 0) {
      update({ legIds: recommended.map((leg) => leg.id), combined: {} });
    }
    router.push("/slip");
  }

  return (
    <div className="stack page">
      <section>
        <div className="title-block">
          <h1>{lagosHeading(new Date())}</h1>
          <p className="sub">{homeBlurb(matches, board.example, board.credits.updatedLabel)}</p>
        </div>
      </section>
      <section className="tiles">
        <div className="card tile">
          <span className="dim">
            <Icon name="board" size={22} />
          </span>
          <div>
            <b className="cond title-18">Board</b>
            <p>Today&apos;s picks with sharp chance and edge</p>
          </div>
          <Link className="btn q sm" href="/board">
            Open board
          </Link>
        </div>
        <div className="card tile">
          <span className="dim">
            <Icon name="build" size={22} />
          </span>
          <div>
            <b className="cond title-18">Build a slip</b>
            <p>Double chance to a target total, then a SportyBet code</p>
          </div>
          <Link className="btn sm" href="/build">
            Build
          </Link>
        </div>
      </section>
      <section>
        <div className="card">
          <Link className="row" href="/converter">
            <span className="dim">
              <Icon name="calc" />
            </span>
            <div className="grow">
              <b>Odds converter</b>
              <div className="note">Change format, see what ₦ stake pays</div>
            </div>
            <span className="dim">
              <Icon name="chev" size={16} />
            </span>
          </Link>
        </div>
      </section>
      {shown.length > 0 ? (
        <section>
          <h2>
            {label}
            {board.example ? <span className="ex">Example data</span> : null}
          </h2>
          <PaperTicket
            label={label}
            bookie={draft.bookie}
            ticket={ticket}
            rows={shown.map((leg) => ({ pick: leg.pick, team: leg.home, odds: resolvedPrice(leg, draft) }))}
          />
          <button type="button" className="btn" onClick={openBuilder}>
            Open in slip builder
          </button>
        </section>
      ) : null}
      <section>
        <h2>
          Recent slips
          <small>
            {stats.slipsWon} of {stats.slipsSettled} won
          </small>
        </h2>
        <div className="card">
          {note ? (
            <div className="row">
              <span className="dim">{note}</span>
            </div>
          ) : recent.length === 0 ? (
            <div className="row">
              <span className="dim">{EMPTY_SLIPS}</span>
            </div>
          ) : (
            recent.map((slip) => (
              <Link className="row" href="/log" key={slip.id}>
                <div className="grow">
                  <b>
                    {slip.legs.length} legs · <span className="mono">{formatOdds(slip.odds)}</span>
                  </b>
                  <div className="note">
                    {lagosDayLabel(slip.placedOn)} · {slip.bookmaker} · {formatNgn(slip.stake)}
                  </div>
                </div>
                <SlipResult slip={slip} />
              </Link>
            ))
          )}
        </div>
      </section>
      <p className="note home-disclaimer">For one person. Not betting advice, and no result is guaranteed. 18+</p>
    </div>
  );
}

function SlipResult({ slip }: { slip: LogSlip }) {
  if (slip.status === "pending") return <span className="tag">Pending</span>;
  if (slip.status === "void") return <span className="mono dim">₦0</span>;
  const won = slip.status === "won";
  return <span className={`mono ${won ? "pos" : "neg"}`}>{formatSignedNgn(profit(slip.stake, slip.odds, won))}</span>;
}

function sameIds(left: BoardLeg[], right: BoardLeg[]): boolean {
  if (left.length !== right.length) return false;
  const ids = new Set(left.map((leg) => leg.id));
  return right.every((leg) => ids.has(leg.id));
}
