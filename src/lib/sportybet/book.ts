import { isBasketballShare } from "./basketball-markets";
import { isFightShare } from "./combat-markets";
import { sportyHeaders } from "./catalog";
import { isAllowedShare } from "./markets";
import {
  BOOK_FAILURE,
  RATE_LIMIT_MESSAGE,
  SHARE_URL,
  containsStake,
  readShareCode,
  shareBody,
  shareCodeUrl,
  shareLink,
  takeBookSlot,
  type ShareSelection,
} from "./share";

export type BookResult = {
  status: number;
  body: { ok: boolean; error?: string; shareCode?: string; shareUrl?: string };
};

export async function bookSelections(payload: unknown, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<BookResult> {
  if (containsStake(payload)) {
    return { status: 400, body: { ok: false, error: "This does not place a stake." } };
  }
  const selections = readSelections(payload);
  if (!selections) {
    return { status: 400, body: { ok: false, error: "Each leg needs a SportyBet event, market, and outcome." } };
  }
  if (!takeBookSlot(now)) {
    return { status: 429, body: { ok: false, error: RATE_LIMIT_MESSAGE } };
  }
  try {
    const response = await fetchImpl(SHARE_URL, {
      method: "POST",
      headers: sportyHeaders(true),
      body: JSON.stringify(shareBody(selections)),
      cache: "no-store",
      credentials: "omit",
    });
    if (!response.ok) return { status: 502, body: { ok: false, error: BOOK_FAILURE } };
    const json = (await response.json().catch(() => null)) as unknown;
    const code = readShareCode(json);
    if (!code) return { status: 502, body: { ok: false, error: BOOK_FAILURE } };
    const loaded = await fetchImpl(shareCodeUrl(code), {
      headers: sportyHeaders(),
      cache: "no-store",
      credentials: "omit",
    });
    if (!loaded.ok) return { status: 502, body: { ok: false, error: BOOK_FAILURE } };
    const ticket = (await loaded.json().catch(() => null)) as unknown;
    if (readShareCode(ticket) !== code) return { status: 502, body: { ok: false, error: BOOK_FAILURE } };
    return { status: 200, body: { ok: true, shareCode: code, shareUrl: shareLink(code) } };
  } catch {
    return { status: 502, body: { ok: false, error: BOOK_FAILURE } };
  }
}

function readSelections(payload: unknown): ShareSelection[] | null {
  const rows = (payload as { selections?: unknown } | null)?.selections;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 15) return null;
  const selections: ShareSelection[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const selection = oneSelection(row);
    if (!selection || seen.has(selection.eventId)) return null;
    seen.add(selection.eventId);
    selections.push(selection);
  }
  return selections;
}

function oneSelection(row: unknown): ShareSelection | null {
  if (!row || typeof row !== "object") return null;
  const record = row as { eventId?: unknown; marketId?: unknown; outcomeId?: unknown; specifier?: unknown };
  const eventId = typeof record.eventId === "string" ? record.eventId : "";
  const marketId = typeof record.marketId === "string" ? record.marketId : "";
  const outcomeId = typeof record.outcomeId === "string" ? record.outcomeId : "";
  const specifier = record.specifier === null || record.specifier === undefined || record.specifier === "" ? null : String(record.specifier);
  if (
    !isAllowedShare(marketId, outcomeId, specifier) &&
    !isBasketballShare(marketId, outcomeId, specifier) &&
    !isFightShare(marketId, outcomeId, specifier)
  ) {
    return null;
  }
  return { eventId, marketId, outcomeId, specifier };
}
