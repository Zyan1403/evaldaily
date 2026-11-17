import { site } from "../../../site.config";
import { emojiFor } from "./scoring";

export function shareText(puzzleNumber: number, scores: number[]): string {
  const total = scores.reduce((a, b) => a + b, 0);
  const max = scores.length * 100;
  const grid = scores.map(emojiFor).join("");
  return `${site.name} #${puzzleNumber} ♟️ ${total}/${max}\n${grid}\n${site.url}`;
}
