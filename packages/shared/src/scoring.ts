import { site } from "../../../site.config";
import { winPct } from "./winpct";

export type Emoji = "🟩" | "🟨" | "🟧" | "🟥" | "⬛";

/** Score 0..100 for one position, measuring the gap in win% space. */
export function scoreGuess(guessCp: number, answerCp: number, scale: number = site.scoring.scale): number {
  const delta = Math.abs(winPct(guessCp) - winPct(answerCp));
  return Math.round(100 * Math.exp(-((delta / scale) ** 2)));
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
