export type MarketKey = "h2h" | "double_chance" | "spreads" | "totals" | "btts";

export type BoardLeg = {
  id: string;
  fixtureId: string;
  leagueId: string;
  league: string;
  home: string;
  away: string;
  kickoff: string;
  market: MarketKey;
  pick: string;
  line: string | null;
  sharpP: string | null;
  sharpLabel: string;
  /** SportyBet example price, when the design has one. Live legs leave this empty. */
  bookieOdds: string | null;
  featured: boolean;
  example: boolean;
  boardOrder: number;
  slipOrder: number;
};

export type LogLeg = {
  id: string;
  pick: string;
  match: string;
  market: string;
  odds: string;
  result: "pending" | "won" | "lost" | "void";
};

export type LogSlip = {
  id: string;
  placedOn: string;
  bookmaker: string;
  stake: string;
  odds: string;
  status: "pending" | "won" | "lost" | "void";
  example: boolean;
  negativeEv: boolean;
  legs: LogLeg[];
};

export type CreditSnapshot = {
  remaining: number | null;
  used: number | null;
  last: number | null;
};

export type BoardPayload = {
  example: boolean;
  legs: BoardLeg[];
  credits: {
    remaining: number | null;
    budget: number;
    updatedLabel: string;
  };
  /** Whether the latest recorded pull failed, and the Lagos time of the last success. No raw status text. */
  pull: {
    failed: boolean;
    lastSuccessLabel: string | null;
  };
  /** Load failure for the board itself. Not the odds-refresh line, and never raw pull text. */
  message: string | null;
  bankroll: string;
  bookie: string;
};

export const BOOKS = ["SportyBet", "Bet9ja", "1xBet", "Other"] as const;
export type BookName = (typeof BOOKS)[number];

export const MARKET_LABEL: Record<MarketKey, string> = {
  h2h: "1X2",
  double_chance: "Double chance",
  spreads: "Handicap",
  totals: "Over/under",
  btts: "Both teams to score",
};
