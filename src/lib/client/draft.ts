"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { BoardLeg, BookName } from "@/lib/data/types";
import { EXAMPLE_INITIAL_SLIP } from "@/lib/data/example";
import { priceAcca, type AccaTicket } from "@/lib/math/acca";
import type { KellySplit } from "@/lib/math/kelly";

export type SlipDraft = {
  legIds: string[];
  prices: Record<string, string>;
  chances: Record<string, string>;
  stake: string;
  bankroll: string;
  kelly: KellySplit;
  bookie: BookName;
  combined: Record<string, { odds: string; p: string }>;
};

const KEY = "acca-lab-slip-v1";
const EVENT = "acca-draft";

export function seedDraft(bankroll: string, example: boolean): SlipDraft {
  return {
    legIds: example ? EXAMPLE_INITIAL_SLIP : [],
    prices: {},
    chances: {},
    stake: "5000",
    bankroll: bankroll || "50000",
    kelly: "quarter",
    bookie: "SportyBet",
    combined: {},
  };
}

let cache: { raw: string | null; seed: SlipDraft; value: SlipDraft } | null = null;

function currentDraft(seed: SlipDraft): SlipDraft {
  if (typeof window === "undefined") return seed;
  const raw = window.localStorage.getItem(KEY);
  if (cache && cache.raw === raw && (raw !== null || cache.seed === seed)) return cache.value;
  let value = seed;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as SlipDraft;
      if (Array.isArray(parsed.legIds) && parsed.bookie) value = parsed;
    } catch {
      value = seed;
    }
  }
  cache = { raw, seed, value };
  return value;
}

function saveDraft(next: SlipDraft) {
  const raw = JSON.stringify(next);
  window.localStorage.setItem(KEY, raw);
  cache = { raw, seed: next, value: next };
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  return () => window.removeEventListener(EVENT, callback);
}

export function useSlipDraft(bankroll: string, example: boolean) {
  const seed = useMemo(() => seedDraft(bankroll, example), [bankroll, example]);
  const draft = useSyncExternalStore(subscribe, () => currentDraft(seed), () => seed);

  function update(patch: Partial<SlipDraft> | ((current: SlipDraft) => SlipDraft)) {
    const current = currentDraft(seed);
    saveDraft(typeof patch === "function" ? patch(current) : { ...current, ...patch });
  }

  return { draft, update };
}

export function resolvedPrice(leg: BoardLeg, draft: SlipDraft): string | null {
  if (draft.prices[leg.id]) return draft.prices[leg.id];
  if (draft.bookie === "SportyBet") return leg.bookieOdds;
  return null;
}

export function resolvedChance(leg: BoardLeg, draft: SlipDraft): { p: string | null; label: string; manual: boolean } {
  if (draft.chances[leg.id]) {
    return { p: draft.chances[leg.id], label: "Manual override", manual: true };
  }
  return { p: leg.sharpP, label: leg.sharpLabel, manual: false };
}

export function priceDraft(legs: BoardLeg[], draft: SlipDraft): AccaTicket {
  return priceAcca(
    legs.map((leg) => ({
      id: leg.id,
      fixtureId: leg.fixtureId,
      odds: resolvedPrice(leg, draft),
      modelP: resolvedChance(leg, draft).p,
    })),
    Object.entries(draft.combined).map(([fixtureId, value]) => ({ fixtureId, odds: value.odds, modelP: value.p })),
  );
}
