"use client";

import { useSyncExternalStore } from "react";
import type { LogSlip } from "@/lib/data/types";

const KEY = "acca-log-v1";
const EVENT = "acca-log";

type StoredLog = { overlay: Record<string, LogSlip>; extras: LogSlip[] };

function emptyStore(): StoredLog {
  return { overlay: {}, extras: [] };
}

function readStored(): StoredLog {
  if (typeof window === "undefined") return emptyStore();
  const raw = window.localStorage.getItem(KEY);
  if (!raw) return emptyStore();
  try {
    const parsed = JSON.parse(raw) as StoredLog;
    if (!parsed || typeof parsed !== "object") return emptyStore();
    return {
      overlay: parsed.overlay ?? {},
      extras: Array.isArray(parsed.extras) ? parsed.extras : [],
    };
  } catch {
    return emptyStore();
  }
}

let cache: { raw: string | null; base: LogSlip[]; value: LogSlip[] } | null = null;

function merge(slips: LogSlip[]): LogSlip[] {
  if (typeof window === "undefined") return slips;
  const raw = window.localStorage.getItem(KEY);
  if (cache && cache.raw === raw && cache.base === slips) return cache.value;
  const stored = readStored();
  const overlaid = slips.map((slip) => stored.overlay[slip.id] ?? slip);
  const ids = new Set(overlaid.map((slip) => slip.id));
  const value = [...stored.extras.filter((slip) => slip && !ids.has(slip.id)), ...overlaid];
  cache = { raw, base: slips, value };
  return value;
}

function writeStored(stored: StoredLog) {
  const raw = JSON.stringify(stored);
  window.localStorage.setItem(KEY, raw);
  cache = null;
  window.dispatchEvent(new Event(EVENT));
}

export function rememberSlip(slip: LogSlip, mode: "extra" | "overlay") {
  const stored = readStored();
  if (mode === "extra") {
    stored.extras = [slip, ...stored.extras.filter((item) => item.id !== slip.id)];
  } else {
    stored.overlay[slip.id] = slip;
  }
  writeStored(stored);
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  return () => window.removeEventListener(EVENT, callback);
}

export function useLogRows(slips: LogSlip[]) {
  return useSyncExternalStore(subscribe, () => merge(slips), () => slips);
}
