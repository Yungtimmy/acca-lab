/**
 * Betloy converts a booking code between Nigerian bookmakers on their servers,
 * because the books block each other and block hosts outside Nigeria.
 * Docs: https://betloy.com/api — POST /api/v1/convert with X-API-Key.
 * Free tier: 10 conversions a month, charged only when a conversion succeeds.
 * BETLOY_API_KEY is read here, on the server, and never sent to the browser.
 */

export const BETLOY_API = "https://betloy.com/api/v1";
export const BETLOY_FAILURE = "The converter didn't answer. Try again in a moment.";

export type ConvertTarget = "betking" | "bet9ja" | "msport" | "1xbet" | "bangbet" | "football";

type Target = { key: ConvertTarget; label: string; aliases: string[] };

/** Alias matching is on lower-case alphanumerics only, so "Bet King" and "betking" both hit. */
export const CONVERT_BOOKS: Target[] = [
  { key: "betking", label: "BetKing", aliases: ["betking"] },
  { key: "bet9ja", label: "Bet9ja", aliases: ["bet9ja"] },
  { key: "msport", label: "MSport", aliases: ["msport"] },
  { key: "1xbet", label: "1xBet", aliases: ["1xbet"] },
  { key: "bangbet", label: "Bangbet", aliases: ["bangbet"] },
  { key: "football", label: "Football.com", aliases: ["footballcom", "football"] },
];

const SOURCE_ALIASES = ["sportybet"];

const BOOK_KEYS = new Set<string>(CONVERT_BOOKS.map((book) => book.key));

export function isConvertTarget(value: string): value is ConvertTarget {
  return BOOK_KEYS.has(value);
}

export function bookLabel(target: ConvertTarget): string {
  return CONVERT_BOOKS.find((book) => book.key === target)?.label ?? target;
}

/** Codes are up to 12 letters and digits. Upper-case, drop spaces, refuse the rest. */
export function normalizeCode(value: string): string {
  const clean = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return clean.length >= 4 && clean.length <= 12 ? clean : "";
}

export type Bookmaker = { id: number; name: string };

export type ConvertOutcome = {
  status: number;
  code?: string;
  shareUrl?: string | null;
  creditsRemaining?: number | null;
  error?: string;
};

function clean(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** The bookmaker list is free, but its envelope is not documented, so accept the usual shapes. */
export function parseBookmakers(payload: unknown): Bookmaker[] {
  const root = payload as { data?: unknown } | null;
  const body = root && typeof root === "object" && "data" in root ? root.data : payload;
  let rows: unknown[] = [];
  if (Array.isArray(body)) rows = body;
  else if (body && typeof body === "object") {
    for (const key of ["bookmakers", "items", "results", "list"]) {
      const value = (body as Record<string, unknown>)[key];
      if (Array.isArray(value)) {
        rows = value;
        break;
      }
    }
  }
  const books: Bookmaker[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const item = row as Record<string, unknown>;
    const rawId = [item.id, item.bookie_id, item.bookmaker_id].find(
      (value) => typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value)),
    );
    const name = [item.name, item.title, item.label, item.slug, item.code].find((value) => typeof value === "string");
    if (rawId === undefined || typeof name !== "string" || !name) continue;
    const id = Number(rawId);
    if (!Number.isInteger(id)) continue;
    books.push({ id, name });
  }
  return books;
}

export function matchBookmaker(books: Bookmaker[], aliases: string[]): Bookmaker | null {
  const wanted = aliases.map(clean);
  return books.find((book) => wanted.some((alias) => clean(book.name).includes(alias))) ?? null;
}

export function readConversion(
  payload: unknown,
): { code: string | null; error: string | null; creditsRemaining: number | null } | null {
  const root = payload as
    | {
        success?: unknown;
        data?: { status?: unknown; converted_code?: unknown; error_message?: unknown };
        meta?: { credits_remaining?: unknown };
      }
    | null;
  if (!root || root.success !== true || !root.data) return null;
  const code = typeof root.data.converted_code === "string" && root.data.converted_code ? root.data.converted_code : null;
  const error = typeof root.data.error_message === "string" && root.data.error_message ? root.data.error_message : null;
  const credits = typeof root.meta?.credits_remaining === "number" ? root.meta.credits_remaining : null;
  return { code, error, creditsRemaining: credits };
}

export function readError(status: number, payload: unknown): string {
  const root = payload as { error?: unknown; message?: unknown } | null;
  const nested = root?.error;
  const message =
    typeof nested === "string"
      ? nested
      : nested && typeof nested === "object" && typeof (nested as { message?: unknown }).message === "string"
        ? ((nested as { message: string }).message)
        : typeof root?.message === "string"
          ? root.message
          : "";
  if (status === 401) return "The converter rejected the API key. Check BETLOY_API_KEY.";
  if (status === 402) return "The converter has no free credits left this month.";
  if (status === 429) return "The converter's rate limit is hit. Try again in a minute.";
  if (status === 422) return message || "The converter didn't recognise that bookmaker.";
  if (status >= 500) return BETLOY_FAILURE;
  return message || BETLOY_FAILURE;
}

/** The bookmaker list rarely changes. One fetch per warm server instance is enough. */
let cached: { at: number; books: Bookmaker[] } | null = null;
const CACHE_MS = 6 * 60 * 60 * 1000;

export function clearBookCache(): void {
  cached = null;
}

async function loadBookmakers(fetchImpl: typeof fetch, key: string): Promise<Bookmaker[]> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.books;
  const response = await fetchImpl(`${BETLOY_API}/bookmakers`, {
    headers: { "X-API-Key": key, Accept: "application/json" },
    cache: "no-store",
    credentials: "omit",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`bookmakers ${response.status}`);
  const books = parseBookmakers(await response.json().catch(() => null));
  if (books.length === 0) throw new Error("bookmaker list empty");
  cached = { at: Date.now(), books };
  return books;
}

export async function convertCode(
  code: string,
  target: ConvertTarget,
  fetchImpl: typeof fetch = fetch,
  key: string | undefined = process.env.BETLOY_API_KEY,
): Promise<ConvertOutcome> {
  if (!key) {
    return { status: 503, error: "Conversion isn't set up yet: add BETLOY_API_KEY." };
  }
  try {
    const books = await loadBookmakers(fetchImpl, key);
    const from = matchBookmaker(books, SOURCE_ALIASES);
    const to = matchBookmaker(books, CONVERT_BOOKS.find((book) => book.key === target)?.aliases ?? []);
    if (!from) return { status: 502, error: "The converter doesn't list SportyBet right now." };
    if (!to) return { status: 502, error: `The converter doesn't list ${bookLabel(target)} right now.` };
    const response = await fetchImpl(`${BETLOY_API}/convert`, {
      method: "POST",
      headers: { "X-API-Key": key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ booking_code: code, from_bookie_id: from.id, to_bookie_id: to.id }),
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(30_000),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const status = response.status === 401 || response.status === 402 || response.status === 429 || response.status === 422 ? response.status : 502;
      return { status, error: readError(response.status, payload) };
    }
    const parsed = readConversion(payload);
    if (!parsed) return { status: 502, error: BETLOY_FAILURE };
    if (!parsed.code) {
      return {
        status: 422,
        error: parsed.error ?? "That code couldn't be converted. Some legs may not be on that book.",
        creditsRemaining: parsed.creditsRemaining,
      };
    }
    return {
      status: 200,
      code: parsed.code,
      shareUrl: target === "betking" ? `https://m.betking.com/en-ng/sports/book-bet/${parsed.code}` : null,
      creditsRemaining: parsed.creditsRemaining,
      error: parsed.error ?? undefined,
    };
  } catch {
    return { status: 502, error: BETLOY_FAILURE };
  }
}
