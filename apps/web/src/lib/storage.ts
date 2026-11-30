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
  /** Started from the archive (after its day): scored, but not counted in the day's stats or in streaks. */
  archive?: boolean;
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

// Kept in memory too: if storage is blocked, the id must still stay the same for the whole visit,
// or each guess would count as a different player and the day would never finish on the server.
let deviceId: string | null = null;

export function getDeviceId(): string {
  if (deviceId) return deviceId;
  let id = safeGet(DEVICE_KEY);
  if (!id) {
    id = uuid();
    safeSet(DEVICE_KEY, id);
  }
  deviceId = id;
  return id;
}

/** Dev "Reset this day" against the real API: become a new anonymous device (the server keeps the old guesses). */
export function resetDeviceId() {
  deviceId = null;
  try {
    localStorage.removeItem(DEVICE_KEY);
  } catch {
    /* ignore */
  }
}

export function emptyRecord(date: string, archive = false): DayRecord {
  const r: DayRecord = { date, results: [], cursor: 0, phase: "guess", pending: null, completed: false, dailyTotal: null, percentile: null, players: null };
  if (archive) r.archive = true;
  return r;
}

export function loadRecord(date: string): DayRecord | null {
  const raw = safeGet(DAY_PREFIX + date);
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as DayRecord;
    if (!r || r.date !== date || !Array.isArray(r.results)) return null;
    // A malformed saved day (hand-edited, or from an older version) is dropped; the server can rebuild it.
    const ok = (x: GuessResult) =>
      x && typeof x.positionId === "string" && [x.guessCp, x.answerCp, x.score].every(Number.isFinite) && Array.isArray(x.pvUci);
    if (!r.results.every(ok)) return null;
    if (!Number.isInteger(r.cursor) || r.cursor < 0 || r.cursor > 4) r.cursor = Math.min(r.results.length, 4);
    return { ...emptyRecord(date), ...r };
  } catch {
    return null;
  }
}

export function saveRecord(r: DayRecord) {
  safeSet(DAY_PREFIX + r.date, JSON.stringify(r));
}

/** Every saved day that loads cleanly, oldest first: the archive calendar and the stats are built from these. */
export function listRecords(): DayRecord[] {
  const dates: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(DAY_PREFIX)) dates.push(k.slice(DAY_PREFIX.length));
    }
  } catch {
    return [];
  }
  return dates
    .sort()
    .map(loadRecord)
    .filter((r): r is DayRecord => r !== null);
}

export function clearRecord(date: string) {
  try {
    localStorage.removeItem(DAY_PREFIX + date);
  } catch {
    /* ignore */
  }
}
