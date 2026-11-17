import { MAX_GUESS_CP } from "./winpct";

export const MINUS = "−";

/** cp → display string in pawns: "+1.3", "−0.4", "0.0". */
export function formatEval(cp: number): string {
  const pawns = Math.round(cp / 10) / 10;
  if (pawns === 0) return "0.0";
  const abs = Math.abs(pawns).toFixed(1);
  return pawns > 0 ? `+${abs}` : `${MINUS}${abs}`;
}

/** cp distance → "1.3" (pawns, unsigned). */
export function formatPawns(cp: number): string {
  return (Math.round(Math.abs(cp) / 10) / 10).toFixed(1);
}

export type ParseResult = { ok: true; cp: number } | { ok: false; reason: "empty" | "invalid" | "range" };

/**
 * Parse a typed eval in pawns. Accepts "1.5", "+1.5", "-0.3", "−0.3", "1,5", " 2 ".
 * Returns centipawns rounded to the nearest 10.
 */
export function parseEvalInput(raw: string): ParseResult {
  const s = raw
    .trim()
    .replace(/[−–—]/g, "-")
    .replace(",", ".")
    .replace(/\s+/g, "");
  if (s === "" || s === "+" || s === "-") return { ok: false, reason: "empty" };
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return { ok: false, reason: "invalid" };
  const pawns = Number(s);
  if (!Number.isFinite(pawns)) return { ok: false, reason: "invalid" };
  const cp = Math.round(pawns * 10) * 10;
  if (Math.abs(cp) > MAX_GUESS_CP) return { ok: false, reason: "range" };
  return { ok: true, cp: cp === 0 ? 0 : cp };
}
