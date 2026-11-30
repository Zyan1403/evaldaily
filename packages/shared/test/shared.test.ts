import { describe, expect, it } from "vitest";
import {
  addDays,
  averageCp,
  barFromCp,
  bucketOf,
  cpFromBar,
  cpFromP,
  emojiFor,
  formatCountdown,
  formatLongCountdown,
  localMidnight,
  formatEval,
  isIsoDate,
  isLiveDate,
  isServableDate,
  normalizeGuessCp,
  parseEvalInput,
  percentileFromHistogram,
  puzzleNumber,
  scoreGuess,
  isWrongSide,
  shareText,
  site,
  winPct,
} from "../src";

describe("win% mapping", () => {
  it("matches reference points", () => {
    expect(winPct(0)).toBe(50);
    expect(winPct(100)).toBeCloseTo(59.1, 1);
    expect(winPct(1000)).toBeCloseTo(97.5, 1);
    expect(winPct(-100)).toBeCloseTo(100 - winPct(100), 10);
  });

  it("round-trips cp → p → cp", () => {
    for (const cp of [-1400, -500, -37, 0, 1, 80, 250, 999, 1400]) {
      expect(cpFromP(winPct(cp) / 100)).toBeCloseTo(cp, 6);
    }
  });

  it("is strictly monotonic", () => {
    let prev = -Infinity;
    for (let cp = -3000; cp <= 3000; cp += 25) {
      const w = winPct(cp);
      expect(w).toBeGreaterThan(prev);
      prev = w;
    }
  });

  it("bar clamps to ~±14.4 pawns and rounds to 0.1", () => {
    expect(cpFromBar(1)).toBe(cpFromBar(site.bar.maxP));
    expect(Math.abs(cpFromBar(1) / 100)).toBeCloseTo(14.4, 0);
    expect(cpFromBar(0)).toBe(-cpFromBar(1));
    expect(cpFromBar(0.5)).toBe(0);
    expect(cpFromBar(0.6) % 10).toBe(0);
    expect(barFromCp(5000)).toBe(site.bar.maxP);
  });

  it("bar ↔ cp round-trips within 0.1 pawn", () => {
    for (const cp of [-900, -130, 0, 40, 270, 1200]) {
      expect(cpFromBar(barFromCp(cp))).toBe(cp);
    }
  });

  it("normalizes guesses", () => {
    expect(normalizeGuessCp(123456)).toBe(9990);
    expect(normalizeGuessCp(-4)).toBe(0);
    expect(Object.is(normalizeGuessCp(-4), -0)).toBe(false);
    expect(normalizeGuessCp(136)).toBe(140);
  });
});

describe("scoring", () => {
  // §4.3 sanity table
  it.each([
    [1000, 900, 100],
    [100, 200, 83],
    [0, 50, 95],
    [100, -100, 44],
    [300, -100, 5],
  ])("answer %i, guess %i → ~%i", (answer, guess, expected) => {
    expect(Math.abs(scoreGuess(guess, answer) - expected)).toBeLessThanOrEqual(1);
  });

  it("is 100 for an exact guess and symmetric", () => {
    expect(scoreGuess(123, 123)).toBe(100);
    expect(scoreGuess(100, 300)).toBe(scoreGuess(300, 100));
    expect(scoreGuess(-250, 0)).toBe(scoreGuess(250, 0));
  });

  it("decreases monotonically as the guess moves away", () => {
    const answer = 120;
    let prev = 101;
    for (let g = answer; g <= 3000; g += 20) {
      const s = scoreGuess(g, answer);
      expect(s).toBeLessThanOrEqual(prev);
      prev = s;
    }
    prev = 101;
    for (let g = answer; g >= -3000; g -= 20) {
      const s = scoreGuess(g, answer);
      expect(s).toBeLessThanOrEqual(prev);
      prev = s;
    }
  });

  it("caps a wrong-side guess below yellow when the answer is clear", () => {
    expect(scoreGuess(-30, 30)).toBe(69);
    expect(scoreGuess(-50, 50)).toBe(69);
    expect(scoreGuess(50, -50)).toBe(69);
    expect(scoreGuess(-100, 100)).toBe(44); // already below the cap
    expect(scoreGuess(-10, 10)).toBe(99); // answer within ±0.3: no side to get wrong
    expect(scoreGuess(0, 50)).toBe(95); // 0.0 picks no side
    expect(scoreGuess(150, 100)).toBe(95); // right side unaffected
    expect(isWrongSide(-1, 30)).toBe(true);
    expect(isWrongSide(-1, 29)).toBe(false);
  });

  it("+9 vs +10 beats +2 vs +1", () => {
    expect(scoreGuess(900, 1000)).toBeGreaterThan(scoreGuess(200, 100));
  });

  it("maps emoji thresholds", () => {
    expect(emojiFor(100)).toBe("🟩");
    expect(emojiFor(90)).toBe("🟩");
    expect(emojiFor(89)).toBe("🟨");
    expect(emojiFor(70)).toBe("🟨");
    expect(emojiFor(69)).toBe("🟧");
    expect(emojiFor(45)).toBe("🟧");
    expect(emojiFor(44)).toBe("🟥");
    expect(emojiFor(15)).toBe("🟥");
    expect(emojiFor(14)).toBe("⬛");
    expect(emojiFor(0)).toBe("⬛");
  });
});

describe("share text", () => {
  it("formats the grid and total", () => {
    expect(shareText(42, [95, 75, 92, 50, 20])).toBe(`EvalDaily #42♟️\n332\n🟩🟨🟩🟧🟥\n${site.url}`);
  });
});

describe("formatting and parsing", () => {
  it("formats evals", () => {
    expect(formatEval(130)).toBe("+1.3");
    expect(formatEval(-40)).toBe("−0.4");
    expect(formatEval(0)).toBe("0.0");
    expect(formatEval(-4)).toBe("0.0");
    expect(formatEval(1000)).toBe("+10.0");
  });

  it.each([
    ["1.5", 150],
    ["+1.5", 150],
    ["-0.3", -30],
    ["−0.3", -30],
    ["1,5", 150],
    [" 2 ", 200],
    [".5", 50],
    ["3.", 300],
    ["-0", 0],
    ["99.9", 9990],
    ["-99.9", -9990],
    ["1.26", 130],
  ])("parses %j → %i", (input, cp) => {
    expect(parseEvalInput(input)).toEqual({ ok: true, cp });
  });

  it.each([
    ["", "empty"],
    ["  ", "empty"],
    ["-", "empty"],
    ["abc", "invalid"],
    ["1.2.3", "invalid"],
    ["1e3", "invalid"],
    ["++1", "invalid"],
    ["100", "range"],
    ["-100.5", "range"],
  ])("rejects %j (%s)", (input, reason) => {
    expect(parseEvalInput(input)).toEqual({ ok: false, reason });
  });
});

describe("stats", () => {
  it("averages in win% space", () => {
    // Two guesses at +1 and one wild +50: raw cp mean would be ~+17.3.
    const sum = winPct(100) * 4 + winPct(5000);
    const avg = averageCp(5, sum)!;
    expect(avg).toBeGreaterThan(100);
    expect(avg).toBeLessThan(300);
  });

  it("hides the average below minCount", () => {
    expect(averageCp(site.averages.minCount - 1, 50 * (site.averages.minCount - 1))).toBeNull();
    expect(averageCp(0, 0)).toBeNull();
    expect(averageCp(site.averages.minCount, 50 * site.averages.minCount)).toBe(0);
  });

  it("buckets totals", () => {
    expect(bucketOf(0)).toBe(0);
    expect(bucketOf(9)).toBe(0);
    expect(bucketOf(10)).toBe(1);
    expect(bucketOf(499)).toBe(49);
    expect(bucketOf(500)).toBe(50);
  });

  it("computes percentile from histogram", () => {
    expect(percentileFromHistogram([[30, 1]], 300)).toBe(100); // only player
    // 4 others below, me + 1 other in my bucket, 3 above → (4 + 0.5) / 8
    const h: [number, number][] = [
      [10, 4],
      [30, 2],
      [45, 3],
    ];
    expect(percentileFromHistogram(h, 305)).toBe(Math.round((100 * 4.5) / 8));
    expect(percentileFromHistogram([[0, 5]], 0)).toBe(50);
    expect(percentileFromHistogram([[50, 1], [0, 9]], 500)).toBe(100);
  });
});

describe("dates", () => {
  it("validates ISO dates", () => {
    expect(isIsoDate("2026-12-01")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-1-01")).toBe(false);
  });

  it("numbers puzzles from the launch date", () => {
    expect(puzzleNumber(site.launchDate)).toBe(1);
    expect(puzzleNumber(addDays(site.launchDate, 41))).toBe(42);
  });

  it("serves launch day through utc today + 1 (the archive), never later", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(isServableDate(site.launchDate, now)).toBe(true);
    expect(isServableDate("2026-12-08", now)).toBe(true);
    expect(isServableDate("2026-12-11", now)).toBe(true);
    expect(isServableDate("2026-12-12", now)).toBe(false);
    expect(isServableDate(addDays(site.launchDate, -1), now)).toBe(false);
    expect(isServableDate("2026-12-05", now, "2026-12-06")).toBe(false);
    expect(isServableDate("nope", now)).toBe(false);
  });

  it("treats only [utc today − 1, utc today + 1] as live", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(isLiveDate("2026-12-09", now)).toBe(true);
    expect(isLiveDate("2026-12-11", now)).toBe(true);
    expect(isLiveDate("2026-12-08", now)).toBe(false);
    expect(isLiveDate("2026-12-12", now)).toBe(false);
  });

  it("formats countdowns", () => {
    expect(formatCountdown(3_723_000)).toBe("01:02:03");
    expect(formatCountdown(-5)).toBe("00:00:00");
    const D = 86_400_000;
    expect(formatLongCountdown(10 * D + 5 * 3_600_000 + 3 * 60_000 + 12_000)).toBe("10 days, 5 hours, 3 minutes, 12 seconds");
    expect(formatLongCountdown(D + 60_000 + 1000)).toBe("1 day, 0 hours, 1 minute, 1 second");
    expect(formatLongCountdown(59_999)).toBe("59 seconds");
    expect(formatLongCountdown(-1)).toBe("0 seconds");
    const mid = localMidnight("2026-12-01");
    expect([mid.getFullYear(), mid.getMonth(), mid.getDate(), mid.getHours(), mid.getMinutes()]).toEqual([2026, 11, 1, 0, 0]);
  });
});
