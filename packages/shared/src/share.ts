import { site } from "../../../site.config";
import { emojiFor } from "./scoring";

/** "EvalDaily #3♟️", the total, the emoji grid, the link: one per line. */
export function shareText(puzzleNumber: number, scores: number[]): string {
  const total = scores.reduce((a, b) => a + b, 0);
  const grid = scores.map(emojiFor).join("");
  return `${site.shareName} #${puzzleNumber}♟️\n${total}\n${grid}\n${site.url}`;
}
