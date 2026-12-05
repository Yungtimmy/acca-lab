/**
 * Team-name folding for SportyBet ↔ Odds API matching.
 * The alias table is exact (the whole name), then a trailing club suffix can differ.
 */

const CLUB_TOKEN = new Set(["fc", "afc", "cf", "sc", "ac", "ud", "cd", "fk"]);
const SUFFIX = new Set(["city", "town", "united", "utd", "rovers", "wanderers", "athletic", "hotspur", "county", "albion", "fc"]);

/** Whole-name aliases, keyed by the folded form. Values are folded too. */
export const TEAM_ALIASES: Readonly<Record<string, string>> = {
  "man utd": "manchester united",
  "man united": "manchester united",
  "manchester utd": "manchester united",
  "man city": "manchester city",
  "nottm forest": "nottingham forest",
  "nott ham forest": "nottingham forest",
  wolves: "wolverhampton wanderers",
  wolverhampton: "wolverhampton wanderers",
  spurs: "tottenham hotspur",
  tottenham: "tottenham hotspur",
  qpr: "queens park rangers",
  brighton: "brighton and hove albion",
  "brighton hove": "brighton and hove albion",
  inter: "internazionale",
  "inter milan": "internazionale",
  internazionale: "internazionale",
  "atl madrid": "atletico madrid",
  "atletico de madrid": "atletico madrid",
  psg: "paris saint germain",
  "paris st germain": "paris saint germain",
  "paris sg": "paris saint germain",
};

export function foldTeam(name: string): string {
  const stripped = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((part) => part && !CLUB_TOKEN.has(part))
    .map((part) => (part === "utd" ? "united" : part));
  return stripped.join(" ");
}

export function canonicalTeam(name: string): string {
  const folded = foldTeam(name);
  return TEAM_ALIASES[folded] ?? folded;
}

/** Replace a whole-name alias inside a longer phrase, longest key first. */
export function expandAliases(folded: string): string {
  const keys = Object.keys(TEAM_ALIASES).sort((a, b) => b.length - a.length);
  let text = folded;
  for (const key of keys) {
    const pattern = new RegExp(`(^| )${key}(?= |$)`);
    if (pattern.test(text)) text = text.replace(key, TEAM_ALIASES[key]);
  }
  return text;
}

function isSuffixTail(extra: string[]): boolean {
  if (extra.length === 0) return false;
  if (extra.every((part) => SUFFIX.has(part))) return true;
  return extra.length === 2 && extra[0] === "north" && extra[1] === "end";
}

/** True when both names are the same club, allowing a short alias or a trailing "City" / "United". */
export function sameTeam(a: string, b: string): boolean {
  const left = canonicalTeam(a);
  const right = canonicalTeam(b);
  if (!left || !right) return false;
  if (left === right) return true;
  return extendsWithSuffix(left, right) || extendsWithSuffix(right, left);
}

function extendsWithSuffix(longer: string, shorter: string): boolean {
  if (!longer.startsWith(`${shorter} `)) return false;
  return isSuffixTail(longer.slice(shorter.length + 1).split(" "));
}

/**
 * Fighters are listed "Last, First" on SportyBet and "First Last" on Pinnacle,
 * so compare the name tokens as a set instead of in order.
 */
export function sameFighter(a: string, b: string): boolean {
  const left = fighterName(a);
  const right = fighterName(b);
  if (left.tokens.length === 0 || right.tokens.length === 0) return false;
  // "O'Toole" folds to one token and "O Toole" to two, so compare without spaces too.
  if (left.key === right.key) return true;
  const [shorter, longer] = left.tokens.length <= right.tokens.length ? [left.tokens, right.tokens] : [right.tokens, left.tokens];
  if (shorter.length < 2) return false;
  return shorter.every((token) => longer.includes(token));
}

function fighterName(name: string): { tokens: string[]; key: string } {
  const parts = name.split(",").map((part) => part.trim()).filter(Boolean);
  const ordered = parts.length === 2 ? `${parts[1]} ${parts[0]}` : name;
  const tokens = foldTeam(ordered).split(" ").filter(Boolean);
  return { tokens: [...tokens].sort(), key: tokens.join("") };
}
