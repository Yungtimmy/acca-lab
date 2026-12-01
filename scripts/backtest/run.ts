/**
 * Backtest the sharp 1X2 model and the Build gates on football-data.co.uk.
 * Pinnacle closing 1X2 (PSCH/PSCD/PSCA, or PPCH/PPCD/PPCA) is the fair price.
 * Pinnacle closing over/under 2.5 (PC>2.5 / PC<2.5) is the goals price.
 * The price a bettor would have taken is Bet365 closing, with double chance
 * reconstructed as the reciprocal sum of the two 1X2 prices. Over 1.5 is not
 * in this free file.
 *
 * Run: npx tsx scripts/backtest/run.ts
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { devigMultiplicative } from "../../src/lib/math/devig";
import { reviewCandidate, type Candidate, type Side } from "../../src/lib/sportybet/gates";

const ROOT = path.resolve(import.meta.dirname, "../..");
const DATA = path.join(ROOT, "scripts/backtest/data");
const SEASONS = ["2425", "2526", "2627"] as const;

const LEAGUES: Array<{ code: string; id: string; name: string; tier: Candidate["tier"] }> = [
  { code: "E0", id: "epl", name: "Premier League", tier: "top" },
  { code: "E1", id: "championship", name: "Championship", tier: "lower" },
  { code: "E2", id: "league1", name: "League One", tier: "lower" },
  { code: "E3", id: "league2", name: "League Two", tier: "lower" },
  { code: "D1", id: "bundesliga", name: "Bundesliga", tier: "top" },
  { code: "D2", id: "bundesliga2", name: "2. Bundesliga", tier: "lower" },
  { code: "I1", id: "seriea", name: "Serie A", tier: "top" },
  { code: "I2", id: "serieb", name: "Serie B", tier: "lower" },
  { code: "SP1", id: "laliga", name: "La Liga", tier: "top" },
  { code: "SP2", id: "segunda", name: "La Liga 2", tier: "lower" },
  { code: "F2", id: "ligue2", name: "Ligue 2", tier: "lower" },
  { code: "N1", id: "eredivisie", name: "Eredivisie", tier: "lower" },
  { code: "P1", id: "primeira", name: "Primeira Liga", tier: "lower" },
];

type Row = Record<string, string>;
type Market = "1X" | "X2" | "12" | "O2.5";

type Offer = {
  leagueId: string;
  league: string;
  tier: Candidate["tier"];
  market: Market;
  fair: number;
  price: number;
  hit: boolean;
  homeP: number;
  drawP: number;
  awayP: number;
  over25: number | null;
};

async function main() {
  await mkdir(DATA, { recursive: true });
  const offers: Offer[] = [];
  let files = 0;
  for (const season of SEASONS) {
    for (const league of LEAGUES) {
      const text = await loadCsv(season, league.code);
      if (!text) continue;
      files += 1;
      offers.push(...rowsToOffers(parseCsv(text), league));
    }
  }

  const markets: Market[] = ["1X", "X2", "12", "O2.5"];
  const byMarket = markets.map((market) => compare(market, offers.filter((offer) => offer.market === market)));
  const byLeague = LEAGUES.map((league) => {
    const picked = pickSide(offers.filter((offer) => offer.leagueId === league.id && offer.market !== "O2.5"));
    return { league: league.name, id: league.id, ...compare(league.name, picked) };
  });
  const trust = Object.fromEntries(
    byLeague.map((row) => {
      const ratio = row.model.n > 0 && row.model.predicted > 0 ? row.model.actual / row.model.predicted : 1;
      const weight = Math.min(1, Math.max(0.8, ratio));
      return [row.id, { weight: Number(weight.toFixed(3)), n: row.model.n, predicted: round(row.model.predicted), actual: round(row.model.actual) }];
    }),
  );
  const trustedOffers = offers.map((offer) => ({ ...offer, fair: offer.fair * (trust[offer.leagueId]?.weight ?? 1) }));
  const trustedMarket = markets.map((market) => compare(market, trustedOffers.filter((offer) => offer.market === market)));

  const summary = {
    seasons: SEASONS,
    files,
    matches: new Set(offers.map((offer) => `${offer.leagueId}:${offer.market}`)).size,
    dcOffers: offers.filter((offer) => offer.market !== "O2.5").length / 3,
    byMarket,
    byLeague,
    trust,
    calibration: calibrate(offers.filter((offer) => offer.market !== "O2.5")),
    trustedMarket,
    note: "Over 1.5 is not in the football-data.co.uk closing file, so it is not in this table.",
  };

  await writeFile(path.join(ROOT, "scripts/backtest/summary.json"), JSON.stringify(summary, null, 2));
  await writeFile(path.join(ROOT, "docs/BACKTEST.md"), markdown(summary));
  await writeFile(path.join(ROOT, "src/lib/sportybet/league-trust.ts"), trustModule(trust));
  console.log(`files ${files}, dc matches ${summary.dcOffers}, wrote docs/BACKTEST.md`);
}

function compare(label: string, rows: Offer[]) {
  const model = rate(rows);
  const rules = rate(rows.filter(passesRules));
  const gated = rate(rows.filter(passes));
  return { label, model, rules, gated };
}

function rate(rows: Offer[]) {
  if (rows.length === 0) return { n: 0, predicted: 0, actual: 0, gap: 0 };
  const predicted = rows.reduce((sum, row) => sum + row.fair, 0) / rows.length;
  const actual = rows.filter((row) => row.hit).length / rows.length;
  return { n: rows.length, predicted, actual, gap: predicted - actual };
}

function passes(offer: Offer): boolean {
  return reviewCandidate(toCandidate(offer)).ok;
}

/** Draw, league, and low-scoring rules, with the value gate held open. */
function passesRules(offer: Offer): boolean {
  const candidate = toCandidate(offer);
  if (candidate.fairP) candidate.odds = Math.max(candidate.odds, 1.1 / candidate.fairP);
  return reviewCandidate(candidate).ok;
}

function toCandidate(offer: Offer): Candidate {
  const side: Side = offer.market === "O2.5" ? "other" : offer.market;
  return {
    leagueId: offer.leagueId,
    tier: offer.tier,
    marketKey: offer.market === "O2.5" ? "ou" : "dc",
    side,
    odds: offer.price,
    fairP: offer.fair,
    homeP: offer.homeP,
    drawP: offer.drawP,
    awayP: offer.awayP,
    over25: offer.over25,
    explicit: true,
  };
}

function pickSide(rows: Offer[]): Offer[] {
  const picked: Offer[] = [];
  for (let index = 0; index + 2 < rows.length; index += 3) {
    const triple = rows.slice(index, index + 3);
    picked.push(triple.reduce((best, offer) => (offer.fair > best.fair ? offer : best)));
  }
  return picked;
}

function calibrate(rows: Offer[]) {
  const bins = [0.5, 0.6, 0.7, 0.8, 0.9, 1.01];
  return bins.slice(0, -1).map((low, index) => {
    const high = bins[index + 1];
    const inside = rows.filter((row) => row.fair >= low && row.fair < high);
    const stats = rate(inside);
    return { low, high, ...stats };
  });
}

function rowsToOffers(rows: Row[], league: (typeof LEAGUES)[number]): Offer[] {
  const offers: Offer[] = [];
  for (const row of rows) {
    const result = row.FTR;
    if (result !== "H" && result !== "D" && result !== "A") continue;
    const home = num(row.PSCH ?? row.PPCH);
    const draw = num(row.PSCD ?? row.PPCD);
    const away = num(row.PSCA ?? row.PPCA);
    const bookH = num(row.B365CH ?? row.B365H);
    const bookD = num(row.B365CD ?? row.B365D);
    const bookA = num(row.B365CA ?? row.B365A);
    if (!home || !draw || !away || !bookH || !bookD || !bookA) continue;
    const [homeP, drawP, awayP] = devigMultiplicative([home, draw, away]).map((p) => p.toNumber());
    const goals = count(row.FTHG);
    const awayGoals = count(row.FTAG);
    const overOdds = num(row["PC>2.5"] ?? row["P>2.5"]);
    const underOdds = num(row["PC<2.5"] ?? row["P<2.5"]);
    const over25 = overOdds && underOdds ? devigMultiplicative([overOdds, underOdds])[0].toNumber() : null;
    const sides: Array<{ market: Market; fair: number; price: number; hit: boolean }> = [
      { market: "1X", fair: homeP + drawP, price: 1 / (1 / bookH + 1 / bookD), hit: result !== "A" },
      { market: "X2", fair: awayP + drawP, price: 1 / (1 / bookA + 1 / bookD), hit: result !== "H" },
      { market: "12", fair: homeP + awayP, price: 1 / (1 / bookH + 1 / bookA), hit: result !== "D" },
    ];
    for (const side of sides) {
      offers.push({ leagueId: league.id, league: league.name, tier: league.tier, over25, homeP, drawP, awayP, ...side });
    }
    const bookOver = num(row["B365C>2.5"] ?? row["B365>2.5"]);
    if (over25 && bookOver && goals !== null && awayGoals !== null) {
      offers.push({
        leagueId: league.id,
        league: league.name,
        tier: league.tier,
        market: "O2.5",
        fair: over25,
        price: bookOver,
        hit: goals + awayGoals > 2.5,
        homeP,
        drawP,
        awayP,
        over25,
      });
    }
  }
  return offers;
}

function num(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 1 ? parsed : null;
}

function count(value: string | undefined): number | null {
  if (value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

async function loadCsv(season: string, code: string): Promise<string | null> {
  const file = path.join(DATA, `${season}-${code}.csv`);
  try {
    return await readFile(file, "utf8");
  } catch {
    const response = await fetch(`https://www.football-data.co.uk/mmz4281/${season}/${code}.csv`);
    if (!response.ok) return null;
    const text = await response.text();
    if (!text.includes("HomeTeam")) return null;
    await writeFile(file, text);
    return text;
  }
}

function parseCsv(text: string): Row[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  const headers = splitCsv(lines[0]);
  return lines.slice(1).map((line) => {
    const cells = splitCsv(line);
    const row: Row = {};
    headers.forEach((header, index) => {
      row[header] = cells[index] ?? "";
    });
    return row;
  });
}

function splitCsv(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      cells.push(current);
      current = "";
    } else current += char;
  }
  cells.push(current);
  return cells;
}

function round(value: number): number {
  return Number(value.toFixed(4));
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function markdown(summary: Awaited<ReturnType<typeof shape>>): string {
  const lines = [
    "# Build backtest",
    "",
    "Source: [football-data.co.uk](https://www.football-data.co.uk/) closing prices for 2024/25, 2025/26, and 2026/27 through the file published when this was run. 2026/27 is a partial season. Fair chances are the multiplicative de-vig of Pinnacle closing 1X2 (`PSCH`/`PSCD`/`PSCA`, or `PPCH`/`PPCD`/`PPCA` once Pinnacle's column name changed). Over 2.5 uses Pinnacle closing `PC>2.5` / `PC<2.5`.",
    "",
    "Double chance is not a column. Its price is the reciprocal sum of the two Bet365 closing 1X2 prices, and its fair chance is the sum of the two de-vigged Pinnacle outcomes. Over 1.5 is not in this free file, so it is not scored.",
    "",
    `Files read: ${summary.files}. Double-chance matches: ${summary.dcOffers}.`,
    "",
    "The model column is every side. Rules means the draw, high-draw league, and under-heavy checks, with the value test held open. The Bet365 value column is a side whose Bet365 closing price times the Pinnacle fair chance is at least 1.00, and that also clears the short-price and away-favourite margin of 1.03. Trust weights are the actual hit rate divided by the predicted hit rate of the highest-fair double-chance side in that league, clipped to 0.80–1.00. They shrink that league's fair chance in the builder.",
    "",
    "## By market",
    "",
    "| Market | Model n | Predicted | Actual | Rules n | Rules predicted | Rules actual | Bet365 value n | Bet365 value actual |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...summary.byMarket.map((row) => tableRow(row.label, row)),
    "| O1.5 | — | — | — | — | — | — | — | not in the file |",
    "",
    "## By league",
    "",
    "One double-chance side per match: the highest fair chance, which is what the builder used to pick.",
    "",
    "| League | n | Predicted | Actual | Gap | Trust | Rules n | Rules predicted | Rules actual |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...summary.byLeague.map((row) => {
      const weight = summary.trust[row.id]?.weight ?? 1;
      return `| ${row.league} | ${row.model.n} | ${pct(row.model.predicted)} | ${pct(row.model.actual)} | ${pct(row.model.gap)} | ${weight.toFixed(3)} | ${row.rules.n} | ${pct(row.rules.predicted)} | ${pct(row.rules.actual)} |`;
    }),
    "",
    "## Calibration",
    "",
    "Every double-chance side, binned by its fair chance.",
    "",
    "| Fair chance | n | Predicted | Actual |",
    "| --- | ---: | ---: | ---: |",
    ...summary.calibration.map((bin) => `| ${pct(bin.low)}–${pct(bin.high)} | ${bin.n} | ${pct(bin.predicted)} | ${pct(bin.actual)} |`),
    "",
    "## Gates plus trust",
    "",
    "Same markets after the league trust weight multiplies the fair chance.",
    "",
    "| Market | Gated n | Predicted | Actual |",
    "| --- | ---: | ---: | ---: |",
    ...summary.trustedMarket.map((row) => `| ${row.label} | ${row.gated.n} | ${pct(row.gated.predicted)} | ${pct(row.gated.actual)} |`),
    "",
  ];
  return lines.join("\n");
}

type Rated = ReturnType<typeof compare>;

function tableRow(label: string, row: Rated): string {
  return `| ${label} | ${row.model.n} | ${pct(row.model.predicted)} | ${pct(row.model.actual)} | ${row.rules.n} | ${pct(row.rules.predicted)} | ${pct(row.rules.actual)} | ${row.gated.n} | ${pct(row.gated.actual)} |`;
}

function trustModule(trust: Record<string, { weight: number }>): string {
  const entries = Object.entries(trust)
    .map(([id, row]) => `  ${id}: ${row.weight.toFixed(3)},`)
    .join("\n");
  return `/**
 * Actual divided by predicted hit rate of the highest-fair double-chance side,
 * from scripts/backtest/run.ts. Clipped to 0.80–1.00. Regenerate with that script.
 */
export const LEAGUE_TRUST: Readonly<Record<string, number>> = {
${entries}
};

export function leagueTrust(leagueId: string): number {
  const weight = LEAGUE_TRUST[leagueId] ?? 1;
  return weight > 0 && weight <= 1 ? weight : 1;
}
`;
}

type Summary = {
  files: number;
  dcOffers: number;
  byMarket: Rated[];
  byLeague: Array<Rated & { league: string; id: string }>;
  trust: Record<string, { weight: number }>;
  calibration: Array<{ low: number; high: number; n: number; predicted: number; actual: number }>;
  trustedMarket: Rated[];
};

function shape(value: Summary): Summary {
  return value;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
