import { D } from "@/lib/math/decimal";
import { isAllowedShare } from "./markets";

export const SHARE_URL = "https://www.sportybet.com/api/ng/orders/share";
export const BOOK_FAILURE = "SportyBet didn't return a code. Copy the slip instead.";
export const RATE_LIMIT_MESSAGE = "Too many code requests. Wait a minute, or copy the slip.";

const WINDOW_MS = 60_000;
const LIMIT = 4;
const hits: number[] = [];

export type ShareSelection = {
  eventId: string;
  marketId: string;
  outcomeId: string;
  specifier: string | null;
};

export function shareLink(code: string): string {
  return `https://www.sportybet.com/ng/?shareCode=${encodeURIComponent(code)}`;
}

export type ShareLeg = {
  eventId: string;
  marketId: string;
  specifier: string | null;
  outcomeId: string;
};

/** The body POST /orders/share receives. No stake and no cookies. */
export function shareBody(selections: ShareSelection[]): { selections: ShareLeg[] } {
  if (selections.length === 0) throw new Error("Nothing to book");
  const body = {
    selections: selections.map((selection) => {
      if (!/^sr:match:\d+$/.test(selection.eventId)) throw new Error("Bad event id");
      const specifier = selection.specifier === "" ? null : selection.specifier;
      if (!isAllowedShare(selection.marketId, selection.outcomeId, specifier)) throw new Error("Bad market");
      return {
        eventId: selection.eventId,
        marketId: selection.marketId,
        specifier,
        outcomeId: selection.outcomeId,
      };
    }),
  };
  if (JSON.stringify(body).includes("stake")) throw new Error("Share payload must not contain a stake");
  return body;
}

export function shareCodeUrl(code: string): string {
  return `${SHARE_URL}/${encodeURIComponent(code)}`;
}

export function containsStake(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  if (Object.prototype.hasOwnProperty.call(body, "stake")) return true;
  const selections = (body as { selections?: unknown }).selections;
  if (!Array.isArray(selections)) return false;
  return selections.some((row) => row && typeof row === "object" && Object.prototype.hasOwnProperty.call(row, "stake"));
}

export function takeBookSlot(now = Date.now()): boolean {
  while (hits.length > 0 && hits[0] <= now - WINDOW_MS) hits.shift();
  if (hits.length >= LIMIT) return false;
  hits.push(now);
  return true;
}

export function resetBookSlots(): void {
  hits.length = 0;
}

export function readShareCode(payload: unknown): string | null {
  const body = payload as { bizCode?: number; data?: { shareCode?: unknown } };
  if (!body || body.bizCode !== 10000) return null;
  const code = body.data?.shareCode;
  if (typeof code !== "string" || !/^[A-Za-z0-9]+$/.test(code)) return null;
  return code;
}

export function slipText(
  legs: Array<{ pick: string; home: string; away: string; odds: string }>,
  combinedOdds: string | null,
): string {
  const lines = legs.map((leg) => `${leg.pick} — ${leg.home} v ${leg.away} — ${D(leg.odds).toFixed(2)}`);
  if (combinedOdds) lines.push(`Combined ${D(combinedOdds).toFixed(2)}`);
  return lines.join("\n");
}
