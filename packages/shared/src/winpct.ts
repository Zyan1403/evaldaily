import { site } from "../../../site.config";

/** Lichess win% curve constant. */
export const K = 0.00368208;

/** Centipawns (White POV) → White win% in [0, 100]. */
export function winPct(cp: number): number {
  return 100 / (1 + Math.exp(-K * cp));
}

/** Probability p in (0, 1) → centipawns. Inverse of winPct(cp)/100. */
export function cpFromP(p: number): number {
  return Math.log(p / (1 - p)) / K;
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** Clamp a bar fraction to the configured drag range. */
export function clampBarP(p: number): number {
  return clamp(p, site.bar.minP, site.bar.maxP);
}

/** Round centipawns to the nearest 0.1 pawn (10 cp), avoiding -0. */
export function roundToTenth(cp: number): number {
  const r = Math.round(cp / 10) * 10;
  return r === 0 ? 0 : r;
}

/** Bar fraction (0..1, White's share) → guess in cp, rounded to 0.1 pawn. */
export function cpFromBar(p: number): number {
  return roundToTenth(cpFromP(clampBarP(p)));
}

/** Eval in cp → bar fraction (0..1, White's share), clamped to the drag range. */
export function barFromCp(cp: number): number {
  return clampBarP(winPct(cp) / 100);
}

/** Largest guess magnitude accepted anywhere (±99.9 pawns). */
export const MAX_GUESS_CP = Math.round(site.bar.typedMaxPawns * 100);

/** Clamp a guess to ±MAX_GUESS_CP and round to 0.1 pawn. */
export function normalizeGuessCp(cp: number): number {
  return roundToTenth(clamp(cp, -MAX_GUESS_CP, MAX_GUESS_CP));
}
