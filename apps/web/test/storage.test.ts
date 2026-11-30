import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  localStorage.clear();
});

describe("getDeviceId", () => {
  it("stays the same for the whole visit when storage is blocked", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    const { getDeviceId } = await import("../src/lib/storage");
    const id = getDeviceId();
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(getDeviceId()).toBe(id);
    expect(getDeviceId()).toBe(id);
  });

  it("persists and is replaced by a dev reset", async () => {
    const { getDeviceId, resetDeviceId } = await import("../src/lib/storage");
    const id = getDeviceId();
    expect(localStorage.getItem("evalio:device")).toBe(id);
    resetDeviceId();
    expect(getDeviceId()).not.toBe(id);
  });
});

describe("loadRecord", () => {
  const D = "2026-12-05";
  const good = { positionId: `${D}-1`, guessCp: 100, answerCp: 50, score: 90, pvUci: ["e2e4"], pvSan: ["e4"] };

  it("drops malformed saved days instead of crashing later", async () => {
    const { loadRecord } = await import("../src/lib/storage");
    for (const raw of ["null", "[]", "{", JSON.stringify({ date: D, results: [null] }), JSON.stringify({ date: D, results: [{ positionId: 1 }] })]) {
      localStorage.setItem(`evalio:day:${D}`, raw);
      expect(loadRecord(D)).toBeNull();
    }
  });

  it("keeps a valid day and clamps a bad cursor", async () => {
    const { loadRecord } = await import("../src/lib/storage");
    localStorage.setItem(`evalio:day:${D}`, JSON.stringify({ date: D, results: [good], cursor: 99 }));
    const r = loadRecord(D)!;
    expect(r.results).toHaveLength(1);
    expect(r.cursor).toBe(1);
    expect(r.phase).toBe("guess");
  });
});

describe("listRecords and computeStats", () => {
  const day = (date: string, total: number | null, opts: { archive?: boolean } = {}) => {
    const results = Array.from({ length: total === null ? 2 : 5 }, (_, i) => ({
      positionId: `${date}-${i + 1}`,
      guessCp: 0,
      answerCp: 0,
      pvUci: [],
      pvSan: [],
      score: total === null ? 50 : total / 5,
      avgCp: null,
      avgCount: 0,
      sourceGame: null,
    }));
    localStorage.setItem(
      `evalio:day:${date}`,
      JSON.stringify({ date, results, cursor: 0, phase: "reveal", pending: null, completed: total !== null, dailyTotal: total, percentile: null, players: null, ...opts }),
    );
  };

  it("lists saved days oldest first and skips broken ones", async () => {
    const { listRecords } = await import("../src/lib/storage");
    day("2026-12-03", 300);
    day("2026-12-01", 400);
    localStorage.setItem("evalio:day:2026-12-02", "{not json");
    localStorage.setItem("evalio:device", "x");
    expect(listRecords().map((r) => r.date)).toEqual(["2026-12-01", "2026-12-03"]);
  });

  it("counts archive plays as played but never in a streak", async () => {
    const { listRecords } = await import("../src/lib/storage");
    const { computeStats } = await import("../src/lib/stats");
    day("2026-12-01", 400);
    day("2026-12-02", 300);
    day("2026-12-03", 200, { archive: true }); // fills the gap, but not the streak
    day("2026-12-04", 100);
    day("2026-12-05", 250);
    day("2026-12-06", 300);
    day("2026-12-07", null); // in progress
    const s = computeStats(listRecords(), "2026-12-07");
    expect(s).toEqual({ played: 6, average: 258, currentStreak: 3, bestStreak: 3 });
    // Today unplayed keeps yesterday's streak alive; a missed day ends it.
    expect(computeStats(listRecords(), "2026-12-07").currentStreak).toBe(3);
    expect(computeStats(listRecords(), "2026-12-08").currentStreak).toBe(0);
    expect(computeStats([], "2026-12-08")).toEqual({ played: 0, average: null, currentStreak: 0, bestStreak: 0 });
  });
});
