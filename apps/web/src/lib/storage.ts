import type { GuessResult } from "@evalio/shared";

const DEVICE_KEY = "evalio:device";
const DAY_PREFIX = "evalio:day:";

export interface DayRecord {
  date: string;
  /** Results in slot order, one per answered position. */
  results: GuessResult[];
  /** Index of the position on screen. */
  cursor: number;
  phase: "guess" | "reveal";
  /** A guess that was submitted but not yet confirmed by the server. */
  pending: { positionId: string; guessCp: number } | null;
  completed: boolean;
  dailyTotal: number | null;
  percentile: number | null;
  /** Finishers so far (incl. this device) when last checked; 1 means "first to finish". */
  players: number | null;
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage full or blocked: play continues without persistence */
  }
}

function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function getDeviceId(): string {
  let id = safeGet(DEVICE_KEY);
  if (!id) {
    id = uuid();
    safeSet(DEVICE_KEY, id);
  }
  return id;
}

/** Dev "Reset this day" against the real API: become a new anonymous device (the server keeps the old guesses). */
export function resetDeviceId() {
  try {
    localStorage.removeItem(DEVICE_KEY);
  } catch {
    /* ignore */
  }
}

export function emptyRecord(date: string): DayRecord {
  return { date, results: [], cursor: 0, phase: "guess", pending: null, completed: false, dailyTotal: null, percentile: null, players: null };
}

export function loadRecord(date: string): DayRecord | null {
  const raw = safeGet(DAY_PREFIX + date);
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as DayRecord;
    if (r.date !== date || !Array.isArray(r.results)) return null;
    return { ...emptyRecord(date), ...r };
  } catch {
    return null;
  }
}

export function saveRecord(r: DayRecord) {
  safeSet(DAY_PREFIX + r.date, JSON.stringify(r));
}

export function clearRecord(date: string) {
  try {
    localStorage.removeItem(DAY_PREFIX + date);
  } catch {
    /* ignore */
  }
}
