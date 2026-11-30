/**
 * BetRelay converts a booking code between Nigerian bookmakers on their own
 * servers, because the books block each other and block hosts outside Nigeria.
 * Docs: https://betrelay.com.ng/api-docs — POST /api/v1/convert.
 * BETRELAY_API_KEY is read here, on the server, and is never sent to the browser.
 */

export const CONVERT_URL = "https://betrelay.com.ng/api/v1/convert";
export const CONVERT_FAILURE = "The converter didn't answer. Try again in a moment.";

export type ConvertBook = "betking" | "bet9ja" | "msport" | "1xbet" | "bangbet" | "football";

export const CONVERT_BOOKS: Array<{ key: ConvertBook; label: string }> = [
  { key: "betking", label: "BetKing" },
  { key: "bet9ja", label: "Bet9ja" },
  { key: "msport", label: "MSport" },
  { key: "1xbet", label: "1xBet" },
  { key: "bangbet", label: "Bangbet" },
  { key: "football", label: "Football.com" },
];

const BOOK_KEYS = new Set<string>(CONVERT_BOOKS.map((book) => book.key));

export function isConvertBook(value: string): value is ConvertBook {
  return BOOK_KEYS.has(value);
}

/** Codes are letters and digits. Upper-case, drop spaces, and refuse anything that can't be a code. */
export function normalizeCode(value: string): string {
  const clean = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return clean.length >= 4 && clean.length <= 20 ? clean : "";
}

export type ConvertedLeg = {
  home: string;
  away: string;
  market: string;
  pick: string;
  sourceOdds: string;
  targetOdds: string;
};

export type ConvertBody = {
  ok: boolean;
  error?: string;
  code?: string;
  shareUrl?: string | null;
  legs?: ConvertedLeg[];
  dailyRemaining?: number | null;
};

export type ConvertResult = { status: number; body: ConvertBody };

/** The body POST /api/v1/convert receives. No stake, no cookies, no account. */
export function convertBody(code: string, to: ConvertBook): { code: string; from: string; to: string; country: string } {
  return { code, from: "sportybet", to, country: "ng" };
}

export function readConversion(
  payload: unknown,
): { code: string; shareUrl: string | null; legs: ConvertedLeg[]; dailyRemaining: number | null } | null {
  const root = payload as
    | {
        message?: unknown;
        data?: { shareCode?: unknown; shareURL?: unknown; selections?: unknown };
        usage?: { daily_remaining?: unknown };
      }
    | null;
  if (!root || root.message !== "success" || !root.data) return null;
  const code = typeof root.data.shareCode === "string" ? root.data.shareCode.trim() : "";
  if (!/^[A-Za-z0-9]{3,20}$/.test(code)) return null;
  const legs: ConvertedLeg[] = [];
  for (const row of Array.isArray(root.data.selections) ? root.data.selections : []) {
    const item = row as {
      home?: unknown;
      away?: unknown;
      market?: unknown;
      pick?: unknown;
      sourceOdds?: unknown;
      targetOdds?: unknown;
    };
    if (typeof item.home !== "string" || typeof item.away !== "string") continue;
    legs.push({
      home: item.home,
      away: item.away,
      market: typeof item.market === "string" ? item.market : "",
      pick: typeof item.pick === "string" ? item.pick : "",
      sourceOdds: decimalText(item.sourceOdds),
      targetOdds: decimalText(item.targetOdds),
    });
  }
  return {
    code,
    shareUrl: typeof root.data.shareURL === "string" && root.data.shareURL ? root.data.shareURL : null,
    legs,
    dailyRemaining: typeof root.usage?.daily_remaining === "number" ? root.usage.daily_remaining : null,
  };
}

function decimalText(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && /^\d+(\.\d+)?$/.test(value)) return value;
  return "";
}

export function readError(status: number, payload: unknown): string {
  const error = (payload as { error?: unknown } | null)?.error;
  const message = typeof error === "string" ? error : "";
  if (status === 401 || status === 403) return "The converter rejected the API key. Check BETRELAY_API_KEY.";
  if (status === 429) return "The converter's limit is used up for now. Try again later.";
  if (status === 422) return message || "That code couldn't be converted. Check it, or a leg may not be on that book.";
  if (status >= 500) return CONVERT_FAILURE;
  return message || CONVERT_FAILURE;
}

export async function convertCode(
  code: string,
  to: ConvertBook,
  fetchImpl: typeof fetch = fetch,
  key: string | undefined = process.env.BETRELAY_API_KEY,
): Promise<ConvertResult> {
  if (!key) {
    return { status: 503, body: { ok: false, error: "Conversion isn't set up yet: add BETRELAY_API_KEY." } };
  }
  try {
    const response = await fetchImpl(CONVERT_URL, {
      method: "POST",
      headers: { "X-API-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify(convertBody(code, to)),
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(20_000),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const status = response.status === 422 || response.status === 429 ? response.status : 502;
      return { status, body: { ok: false, error: readError(response.status, payload) } };
    }
    const converted = readConversion(payload);
    if (!converted) return { status: 502, body: { ok: false, error: CONVERT_FAILURE } };
    return { status: 200, body: { ok: true, ...converted } };
  } catch {
    return { status: 502, body: { ok: false, error: CONVERT_FAILURE } };
  }
}
