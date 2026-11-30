import { site } from "../../../site.config";

const DAY_MS = 86_400_000;

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function toUtcMs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function addDays(date: string, n: number): string {
  return new Date(toUtcMs(date) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Player's local calendar date, 'YYYY-MM-DD'. */
export function localDate(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function utcDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Puzzle #N for a date; the launch date is #1. */
export function puzzleNumber(date: string, launchDate: string = site.launchDate): number {
  return Math.round((toUtcMs(date) - toUtcMs(launchDate)) / DAY_MS) + 1;
}

/**
 * Server rule: serve any day from launch up to UTC today + 1. Past days are the archive; the upper
 * bound (which covers every time zone's "today") keeps future answers hidden.
 */
export function isServableDate(date: string, now: Date = new Date(), launchDate: string = site.launchDate): boolean {
  if (!isIsoDate(date)) return false;
  return date >= launchDate && date <= addDays(utcDate(now), 1);
}

/**
 * Within [UTC today − 1, UTC today + 1]: still "today" somewhere, so a guess may count towards the day's
 * stats. Older days are archive plays and never do.
 */
export function isLiveDate(date: string, now: Date = new Date()): boolean {
  if (!isIsoDate(date)) return false;
  const today = utcDate(now);
  return date >= addDays(today, -1) && date <= addDays(today, 1);
}

/** Milliseconds until the next local midnight. */
export function msUntilLocalMidnight(now: Date = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime();
}

/** Local midnight at the start of `date` ('YYYY-MM-DD') in the player's time zone. */
export function localMidnight(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
}

/** "10 days, 5 hours, 3 minutes, 12 seconds". Leading zero units are dropped; seconds always show. */
export function formatLongCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const parts: [number, string][] = [
    [Math.floor(s / 86400), "day"],
    [Math.floor((s % 86400) / 3600), "hour"],
    [Math.floor((s % 3600) / 60), "minute"],
    [s % 60, "second"],
  ];
  const first = parts.findIndex(([n], i) => n > 0 || i === parts.length - 1);
  return parts
    .slice(first)
    .map(([n, unit]) => `${n} ${unit}${n === 1 ? "" : "s"}`)
    .join(", ");
}

/** "03:12:09" */
export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((n) => String(n).padStart(2, "0")).join(":");
}
