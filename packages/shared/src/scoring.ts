import { site } from "../../../site.config";
import { winPct } from "./winpct";

export type Emoji = "🟩" | "🟨" | "🟧" | "🟥" | "⬛";

/** True when the guess picks the other side of 0.0 from a clear (≥ wrongSideMinCp) answer. 0.0 picks no side. */
export function isWrongSide(guessCp: number, answerCp: number): boolean {
  return Math.abs(answerCp) >= site.scoring.wrongSideMinCp && guessCp !== 0 && Math.sign(guessCp) !== Math.sign(answerCp);
}

/** Score 0..100 for one position, measuring the gap in win% space. A wrong-side guess is capped below 🟨. */
export function scoreGuess(guessCp: number, answerCp: number, scale: number = site.scoring.scale): number {
  const delta = Math.abs(winPct(guessCp) - winPct(answerCp));
  const score = Math.round(100 * Math.exp(-((delta / scale) ** 2)));
  return isWrongSide(guessCp, answerCp) ? Math.min(score, site.scoring.emoji.yellow - 1) : score;
}

export function emojiFor(score: number): Emoji {
  const t = site.scoring.emoji;
  if (score >= t.green) return "🟩";
  if (score >= t.yellow) return "🟨";
  if (score >= t.orange) return "🟧";
  if (score >= t.red) return "🟥";
  return "⬛";
}

export function dailyTotal(scores: number[]): number {
  return scores.reduce((a, b) => a + b, 0);
}
