import { addDays } from "@evalio/shared";
import type { DayRecord } from "./storage";

export interface PlayerStats {
  /** Days finished, live or from the archive. */
  played: number;
  /** Mean daily total of the finished days (out of 500), or null before the first one. */
  average: number | null;
  /** Consecutive days finished on the day itself, ending today (or yesterday, while today is unplayed). */
  currentStreak: number;
  bestStreak: number;
}

const finishedOnTheDay = (r: DayRecord) => r.completed && !r.archive;

/** Stats from the days saved in this browser. Archive plays count as played, but never fill a streak gap. */
export function computeStats(records: DayRecord[], today: string): PlayerStats {
  const done = records.filter((r) => r.completed && r.date <= today);
  const totals = done.map((r) => r.dailyTotal ?? r.results.reduce((a, x) => a + x.score, 0));
  const average = totals.length ? Math.round(totals.reduce((a, b) => a + b, 0) / totals.length) : null;

  const live = new Set(done.filter(finishedOnTheDay).map((r) => r.date));
  let bestStreak = 0;
  for (const d of [...live].sort()) {
    if (live.has(addDays(d, -1))) continue; // not the start of a run
    let n = 1;
    while (live.has(addDays(d, n))) n++;
    bestStreak = Math.max(bestStreak, n);
  }
  let currentStreak = 0;
  let d = live.has(today) ? today : addDays(today, -1);
  while (live.has(d)) {
    currentStreak++;
    d = addDays(d, -1);
  }
  return { played: done.length, average, currentStreak, bestStreak };
}
