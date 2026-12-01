/**
 * SportyBet Nigeria market ids read from
 * GET /api/ng/factsCenter/event?eventId=sr:match:72340120
 * on 29 Nov 2026 (Sheffield United v West Ham). Do not invent ids.
 * The same ids are what POST /orders/share accepts.
 */

export type MarketGroup = "result" | "goals" | "handicap" | "corners" | "cards" | "half";

export type MarketKey =
  | "1x2"
  | "dc"
  | "dnb"
  | "ou"
  | "btts"
  | "team_home"
  | "team_away"
  | "exact"
  | "euro_hcp"
  | "asian_hcp"
  | "corners_ou"
  | "corners_1x2"
  | "corner_hcp"
  | "first_corner"
  | "cards"
  | "fh_1x2"
  | "fh_dc"
  | "fh_ou"
  | "fh_btts"
  | "fh_dnb"
  | "fh_corners_ou"
  | "fh_corners_1x2";

export type MarketDef = {
  key: MarketKey;
  group: MarketGroup;
  label: string;
  marketId: string;
  /** How the specifier is shaped on the event, and on the share payload. */
  specifierKind: "none" | "total" | "hcp" | "cornernr" | "variant";
  /** 1X2, double chance, and goal totals are the only markets with a hit-rate model. */
  modeled: boolean;
  outcomes: Array<{ id: string; label: string }>;
};

export const MARKET_GROUPS: Array<{ id: MarketGroup; label: string }> = [
  { id: "result", label: "Result" },
  { id: "goals", label: "Goals" },
  { id: "handicap", label: "Handicap" },
  { id: "corners", label: "Corners" },
  { id: "cards", label: "Cards" },
  { id: "half", label: "Half time" },
];

export const MARKETS: MarketDef[] = [
  { key: "1x2", group: "result", label: "1X2", marketId: "1", specifierKind: "none", modeled: true, outcomes: [
    { id: "1", label: "Home" }, { id: "2", label: "Draw" }, { id: "3", label: "Away" },
  ]},
  { key: "dc", group: "result", label: "Double chance", marketId: "10", specifierKind: "none", modeled: true, outcomes: [
    { id: "9", label: "Home or draw" }, { id: "10", label: "Home or away" }, { id: "11", label: "Draw or away" },
  ]},
  { key: "dnb", group: "result", label: "Draw no bet", marketId: "11", specifierKind: "none", modeled: false, outcomes: [
    { id: "4", label: "Home" }, { id: "5", label: "Away" },
  ]},
  { key: "ou", group: "goals", label: "Over / Under", marketId: "18", specifierKind: "total", modeled: true, outcomes: [
    { id: "12", label: "Over" }, { id: "13", label: "Under" },
  ]},
  { key: "btts", group: "goals", label: "Both teams score", marketId: "29", specifierKind: "none", modeled: false, outcomes: [
    { id: "74", label: "Yes" }, { id: "76", label: "No" },
  ]},
  { key: "team_home", group: "goals", label: "Team goals", marketId: "19", specifierKind: "total", modeled: false, outcomes: [
    { id: "12", label: "Home over" }, { id: "13", label: "Home under" },
  ]},
  { key: "team_away", group: "goals", label: "Team goals", marketId: "20", specifierKind: "total", modeled: false, outcomes: [
    { id: "12", label: "Away over" }, { id: "13", label: "Away under" },
  ]},
  { key: "exact", group: "goals", label: "Exact goals", marketId: "21", specifierKind: "variant", modeled: false, outcomes: [
    { id: "68", label: "0" }, { id: "69", label: "1" }, { id: "70", label: "2" }, { id: "71", label: "3" },
    { id: "72", label: "4" }, { id: "73", label: "5" }, { id: "74", label: "6+" },
  ]},
  { key: "euro_hcp", group: "handicap", label: "European handicap", marketId: "14", specifierKind: "hcp", modeled: false, outcomes: [
    { id: "1711", label: "Home" }, { id: "1712", label: "Draw" }, { id: "1713", label: "Away" },
  ]},
  { key: "asian_hcp", group: "handicap", label: "Asian handicap", marketId: "16", specifierKind: "hcp", modeled: false, outcomes: [
    { id: "1714", label: "Home" }, { id: "1715", label: "Away" },
  ]},
  { key: "corners_ou", group: "corners", label: "Total corners", marketId: "166", specifierKind: "total", modeled: false, outcomes: [
    { id: "12", label: "Over" }, { id: "13", label: "Under" },
  ]},
  { key: "corners_1x2", group: "corners", label: "Corners 1X2", marketId: "162", specifierKind: "none", modeled: false, outcomes: [
    { id: "1", label: "Home" }, { id: "2", label: "Draw" }, { id: "3", label: "Away" },
  ]},
  { key: "corner_hcp", group: "corners", label: "Corner handicap", marketId: "165", specifierKind: "hcp", modeled: false, outcomes: [
    { id: "1714", label: "Home" }, { id: "1715", label: "Away" },
  ]},
  { key: "first_corner", group: "corners", label: "First corner", marketId: "163", specifierKind: "cornernr", modeled: false, outcomes: [
    { id: "6", label: "Home" }, { id: "7", label: "None" }, { id: "8", label: "Away" },
  ]},
  { key: "cards", group: "cards", label: "Total cards", marketId: "139", specifierKind: "total", modeled: false, outcomes: [
    { id: "12", label: "Over" }, { id: "13", label: "Under" },
  ]},
  { key: "fh_1x2", group: "half", label: "1st half result", marketId: "60", specifierKind: "none", modeled: false, outcomes: [
    { id: "1", label: "Home" }, { id: "2", label: "Draw" }, { id: "3", label: "Away" },
  ]},
  { key: "fh_dc", group: "half", label: "1st half double chance", marketId: "63", specifierKind: "none", modeled: false, outcomes: [
    { id: "9", label: "Home or draw" }, { id: "10", label: "Home or away" }, { id: "11", label: "Draw or away" },
  ]},
  { key: "fh_ou", group: "half", label: "1st half over/under", marketId: "68", specifierKind: "total", modeled: false, outcomes: [
    { id: "12", label: "Over" }, { id: "13", label: "Under" },
  ]},
  { key: "fh_btts", group: "half", label: "1st half GG/NG", marketId: "75", specifierKind: "none", modeled: false, outcomes: [
    { id: "74", label: "Yes" }, { id: "76", label: "No" },
  ]},
  { key: "fh_dnb", group: "half", label: "1st half draw no bet", marketId: "64", specifierKind: "none", modeled: false, outcomes: [
    { id: "4", label: "Home" }, { id: "5", label: "Away" },
  ]},
  { key: "fh_corners_ou", group: "half", label: "1st half corners", marketId: "177", specifierKind: "total", modeled: false, outcomes: [
    { id: "12", label: "Over" }, { id: "13", label: "Under" },
  ]},
  { key: "fh_corners_1x2", group: "half", label: "1st half corners 1X2", marketId: "173", specifierKind: "none", modeled: false, outcomes: [
    { id: "1", label: "Home" }, { id: "2", label: "Draw" }, { id: "3", label: "Away" },
  ]},
];

const BY_KEY = new Map(MARKETS.map((market) => [market.key, market]));

export function marketByKey(key: string): MarketDef | undefined {
  return BY_KEY.get(key as MarketKey);
}

export function isMarketKey(value: string): value is MarketKey {
  return BY_KEY.has(value as MarketKey);
}

/** Hit chance and EV are only shown for these. Everything else is odds and break-even. */
export function marketHasModel(key: MarketKey): boolean {
  return marketByKey(key)?.modeled === true;
}

/** Chips on the Build page, in the Frontend Dev group order. Team goals turns on both team totals. */
export const PICKER: Array<{ id: MarketGroup; label: string; chips: Array<{ id: string; label: string; keys: MarketKey[] }> }> = [
  { id: "result", label: "Result", chips: [
    { id: "1x2", label: "1X2", keys: ["1x2"] },
    { id: "dc", label: "Double chance", keys: ["dc"] },
    { id: "dnb", label: "Draw no bet", keys: ["dnb"] },
  ]},
  { id: "goals", label: "Goals", chips: [
    { id: "ou", label: "Over / Under", keys: ["ou"] },
    { id: "btts", label: "Both teams score", keys: ["btts"] },
    { id: "team", label: "Team goals", keys: ["team_home", "team_away"] },
    { id: "exact", label: "Exact goals", keys: ["exact"] },
  ]},
  { id: "handicap", label: "Handicap", chips: [
    { id: "asian", label: "Asian handicap", keys: ["asian_hcp"] },
    { id: "euro", label: "European handicap", keys: ["euro_hcp"] },
  ]},
  { id: "corners", label: "Corners", chips: [
    { id: "corners", label: "Total corners", keys: ["corners_ou"] },
    { id: "corner_hcp", label: "Corner handicap", keys: ["corner_hcp"] },
    { id: "first_corner", label: "First corner", keys: ["first_corner"] },
  ]},
  { id: "cards", label: "Cards", chips: [
    { id: "cards", label: "Total cards", keys: ["cards"] },
  ]},
  { id: "half", label: "Half time", chips: [
    { id: "fh", label: "1st half result", keys: ["fh_1x2"] },
  ]},
];

export const PICKER_CHIPS = PICKER.flatMap((group) => group.chips);

export type Offer = {
  marketKey: MarketKey;
  marketId: string;
  outcomeId: string;
  specifier: string | null;
  pick: string;
  odds: string;
  impliedP: string;
};

type RawOutcome = { id?: string | number; odds?: string; isActive?: number; desc?: string };
type RawMarket = { id?: string | number; status?: number | string; specifier?: string | null; desc?: string; outcomes?: RawOutcome[] };

/** Lines the founder narrowed, or every line the event lists. */
export type LineChoice = string[] | "all";

export function legsFromEvent(
  markets: unknown,
  selected: Iterable<MarketKey>,
  lines: Partial<Record<MarketKey, LineChoice>> = {},
): Offer[] {
  if (!Array.isArray(markets)) return [];
  const wanted = new Map<string, MarketDef>();
  for (const key of selected) {
    const def = marketByKey(key);
    if (def) wanted.set(def.marketId, def);
  }
  const offers: Offer[] = [];
  for (const market of markets as RawMarket[]) {
    const def = wanted.get(String(market.id ?? ""));
    if (!def) continue;
    if (market.status !== undefined && String(market.status) !== "0") continue;
    const specifier = normalSpecifier(market.specifier);
    if (!specifierMatches(def, specifier)) continue;
    if (!lineAllowed(def.key, specifier, lines[def.key])) continue;
    for (const outcome of market.outcomes ?? []) {
      if (outcome.isActive === 0) continue;
      const outcomeId = String(outcome.id ?? "");
      const known = def.outcomes.find((item) => outcomeMatches(item.id, outcomeId));
      if (!known) continue;
      const odds = outcome.odds ?? "";
      if (!/^\d+(\.\d+)?$/.test(odds) || Number(odds) <= 1) continue;
      offers.push({
        marketKey: def.key,
        marketId: def.marketId,
        outcomeId,
        specifier,
        pick: pickText(def, known.label, outcome.desc, specifier),
        odds,
        impliedP: (1 / Number(odds)).toFixed(6),
      });
    }
  }
  return offers;
}

export function isAllowedShare(marketId: string, outcomeId: string, specifier: string | null): boolean {
  const defs = MARKETS.filter((market) => market.marketId === marketId);
  if (defs.length === 0) return false;
  return defs.some((def) => def.outcomes.some((outcome) => outcomeMatches(outcome.id, outcomeId)) && specifierMatches(def, specifier));
}

function outcomeMatches(knownId: string, actual: string): boolean {
  return actual === knownId || actual.endsWith(`:${knownId}`);
}

function normalSpecifier(value: string | null | undefined): string | null {
  if (value === undefined || value === null || value === "") return null;
  return value;
}

function specifierMatches(def: MarketDef, specifier: string | null): boolean {
  if (def.specifierKind === "none") return specifier === null;
  if (!specifier) return false;
  if (def.specifierKind === "total") return /^total=\d+(\.\d+)?$/.test(specifier);
  if (def.specifierKind === "cornernr") return /^cornernr=\d+$/.test(specifier);
  if (def.specifierKind === "variant") return specifier.startsWith("variant=");
  return /^hcp=-?\d+(\.\d+)?(:\d+)?$/.test(specifier) || /^hcp=\d+:\d+$/.test(specifier);
}

function lineAllowed(key: MarketKey, specifier: string | null, choice: LineChoice | undefined): boolean {
  if (!choice || choice === "all") return true;
  if (!specifier) return true;
  const line = specifier.replace(/^(total=|hcp=)/, "");
  return choice.includes(line);
}

function pickText(def: MarketDef, label: string, desc: string | undefined, specifier: string | null): string {
  const name = desc && desc.trim() ? desc.trim() : label;
  if (!specifier) return `${def.label} ${name}`;
  const line = specifier.replace(/^(total=|hcp=)/, "");
  if (def.specifierKind === "total" && !name.includes(line)) return `${def.label} ${name} ${line}`;
  return `${def.label} ${name}`;
}
