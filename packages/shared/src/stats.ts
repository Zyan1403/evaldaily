import { site } from "../../../site.config";
import { cpFromP, roundToTenth } from "./winpct";

/** Average guess, averaged in win% space, converted back to cp. Null if too few guesses. */
export function averageCp(count: number, sumWinPct: number, minCount: number = site.averages.minCount): number | null {
  if (count <= 0 || count < minCount) return null;
  const p = Math.min(0.9999, Math.max(0.0001, sumWinPct / count / 100));
  return roundToTenth(cpFromP(p));
}

export const BUCKET_SIZE = 10;
export const BUCKET_COUNT = 51; // buckets 0..50; bucket 50 holds exactly 500

export function bucketOf(total: number): number {
  return Math.max(0, Math.min(BUCKET_COUNT - 1, Math.floor(total / BUCKET_SIZE)));
}

/**
 * "You beat X% of players today", from a histogram that already includes this player.
 * Players in lower buckets count as beaten; others in the same bucket count as half.
 */
export function percentileFromHistogram(histogram: Iterable<[number, number]>, total: number): number {
  const mine = bucketOf(total);
  let all = 0;
  let below = 0;
  let same = 0;
  for (const [b, c] of histogram) {
    all += c;
    if (b < mine) below += c;
    else if (b === mine) same += c;
  }
  const others = all - 1;
  if (others <= 0) return 100;
  const beaten = below + Math.max(0, same - 1) / 2;
  return Math.round((100 * beaten) / others);
}
