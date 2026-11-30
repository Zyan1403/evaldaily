import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { addDays, averageCp, scoreGuess, utcDate, winPct, type GuessResult, type SummaryResponse } from "@evalio/shared";

const DB = (env as unknown as { DB: D1Database }).DB;
const BASE = "https://example.com/api";

const TODAY = utcDate();
const FENS = [
  "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
  "r2q1rk1/pp2bppp/2n1pn2/3p4/3P4/2NBPN2/PP3PPP/R2Q1RK1 b - - 3 11",
  "8/5pk1/6p1/P6p/7P/6P1/r4PK1/R7 b - - 0 45",
  "2rq1rk1/p4pp1/2pb1n1p/3p4/3N2bB/3BQ2P/PPP2PP1/R3R1K1 b - - 0 17",
  "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 30",
];
const EVALS = [40, -150, -20, 310, 520];

async function seedDay(date: string, number: number) {
  const stmts = [
    DB.prepare("INSERT INTO puzzles (date, number, engine, engine_settings) VALUES (?, ?, 'Stockfish 18', '{}')").bind(date, number),
    ...FENS.map((fen, i) =>
      DB.prepare(
        "INSERT INTO positions (id, date, slot, fen, phase, eval_cp, pv_uci, pv_san, depth, source_game_url, white_elo, black_elo, move_number) " +
          "VALUES (?, ?, ?, ?, 'middlegame', ?, 'e2e4 e7e5', 'e4 e5', 30, 'https://lichess.org/abc#5', 2000, 2100, ?)",
      ).bind(`${date}-${i + 1}`, date, i + 1, fen, EVALS[i]!, Number(fen.split(" ")[5])),
    ),
  ];
  await DB.batch(stmts);
}

beforeAll(async () => {
  for (const [i, d] of [-3, -1, 0, 3].entries()) await seedDay(addDays(TODAY, d), 100 + i);
});

const device = () => crypto.randomUUID();

const get = (path: string) => SELF.fetch(BASE + path);
const post = (body: unknown) =>
  SELF.fetch(BASE + "/guess", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
async function guess(positionId: string, deviceId: string, guessCp: number) {
  const res = await post({ positionId, deviceId, guessCp });
  expect(res.status).toBe(200);
  return (await res.json()) as GuessResult;
}

describe("GET /api/daily", () => {
  it("returns 5 positions and never leaks answers", async () => {
    const res = await get(`/daily?date=${TODAY}`);
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text);
    expect(body.positions).toHaveLength(5);
    expect(Object.keys(body.positions[0]).sort()).toEqual(["fen", "id", "moveNumber", "sideToMove", "slot"]);
    expect(body.positions.map((p: { sideToMove: string }) => p.sideToMove)).toEqual(["w", "b", "b", "b", "w"]);
    for (const leak of ["eval", "pv", "phase", "e2e4", "lichess", "310", "520"]) expect(text).not.toContain(leak);
  });

  it("serves the archive but never the future", async () => {
    expect((await get(`/daily?date=${addDays(TODAY, -1)}`)).status).toBe(200);
    expect((await get(`/daily?date=${addDays(TODAY, -3)}`)).status).toBe(200); // archive
    expect((await get(`/daily?date=${addDays(TODAY, 1)}`)).status).toBe(404); // servable, but nothing seeded
    expect((await get(`/daily?date=${addDays(TODAY, 3)}`)).status).toBe(403);
    expect((await get("/daily?date=1999-12-31")).status).toBe(403); // before launch
  });

  it("validates the date", async () => {
    expect((await get("/daily?date=2026-13-01")).status).toBe(400);
    expect((await get("/daily")).status).toBe(400);
  });
});

describe("POST /api/guess", () => {
  it("scores with the shared module and returns the answer", async () => {
    const r = await guess(`${TODAY}-4`, device(), 150);
    expect(r).toMatchObject({ positionId: `${TODAY}-4`, guessCp: 150, answerCp: 310, score: scoreGuess(150, 310) });
    expect(r.pvUci).toEqual(["e2e4", "e7e5"]);
    expect(r.pvSan).toEqual(["e4", "e5"]);
    expect(r.sourceGame).toEqual({ url: "https://lichess.org/abc#5", whiteElo: 2000, blackElo: 2100 });
    expect(r.dailyTotal).toBeUndefined();
  });

  it("is idempotent: a second guess returns the original and is counted once", async () => {
    const id = `${addDays(TODAY, -1)}-2`;
    const d = device();
    const first = await guess(id, d, -100);
    const again = await guess(id, d, 500);
    expect(again.guessCp).toBe(-100);
    expect(again.score).toBe(first.score);
    const [a, b] = await Promise.all([guess(`${addDays(TODAY, -1)}-3`, d, 10), guess(`${addDays(TODAY, -1)}-3`, d, 900)]);
    expect(a.guessCp).toBe(b.guessCp);
    const stats = await DB.prepare("SELECT count FROM position_stats WHERE position_id = ?").bind(`${addDays(TODAY, -1)}-3`).first();
    expect(stats).toEqual({ count: 1 });
  });

  it("refuses positions outside the date window, so future answers stay hidden", async () => {
    const res = await post({ positionId: `${addDays(TODAY, 3)}-1`, deviceId: device(), guessCp: 0 });
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain("answerCp");
    expect((await post({ positionId: "2000-01-01-1", deviceId: device(), guessCp: 0 })).status).toBe(404);
  });

  it("validates input and clamps the guess", async () => {
    const id = `${TODAY}-1`;
    for (const body of [
      { positionId: id, deviceId: "not-a-uuid", guessCp: 0 },
      { positionId: "x", deviceId: device(), guessCp: 0 },
      { positionId: id, deviceId: device(), guessCp: "1" },
      { positionId: id, deviceId: device() },
      null,
    ]) {
      expect((await post(body)).status).toBe(400);
    }
    const r = await guess(id, device(), 123456);
    expect(r.guessCp).toBe(9990);
  });

  it("averages in win% space and hides the average below 5 guesses", async () => {
    const id = `${TODAY}-5`;
    const guesses = [0, 0, 0, 0, 2000];
    const results = [];
    for (const g of guesses) results.push(await guess(id, device(), g));
    expect(results.slice(0, 4).every((r) => r.avgCp === null)).toBe(true);
    const last = results[4]!;
    expect(last.avgCount).toBe(5);
    const sum = guesses.reduce((a, g) => a + winPct(g), 0);
    expect(last.avgCp).toBe(averageCp(5, sum));
    expect(last.avgCp!).toBeLessThan(400); // raw cp mean would be +4.0
  });

  it("completes the day once, with a total and percentile from the histogram", async () => {
    const date = TODAY;
    const play = async (guesses: number[]) => {
      const d = device();
      let last: GuessResult | undefined;
      for (const [i, g] of guesses.entries()) last = await guess(`${date}-${i + 1}`, d, g);
      return { d, last: last! };
    };
    const weak = await play([-500, 500, 500, -500, -500]);
    expect(weak.last.dailyTotal).toBe(EVALS.reduce((a, e, i) => a + scoreGuess([-500, 500, 500, -500, -500][i]!, e), 0));
    expect(weak.last.percentile).toBe(100); // nobody else yet
    expect(weak.last.players).toBe(1); // the web app shows "First to finish today!"

    const perfect = await play(EVALS);
    expect(perfect.last.dailyTotal).toBe(500);
    expect(perfect.last.percentile).toBe(100);
    expect(perfect.last.players).toBe(2);

    // Re-posting the last guess doesn't count the day twice.
    const again = await guess(`${date}-5`, perfect.d, 0);
    expect(again.dailyTotal).toBe(500);
    const hist = await DB.prepare("SELECT sum(count) AS n FROM daily_histogram WHERE date = ?").bind(date).first();
    expect(hist).toEqual({ n: 2 });

    const mid = await play([0, -100, 0, 300, 400]);
    expect(mid.last.percentile).toBe(50); // beat the weak player, not the perfect one

    // The first finisher's standing updates once others have finished.
    const later = (await (await get(`/daily/summary?date=${date}&deviceId=${weak.d}`)).json()) as SummaryResponse;
    expect(later).toMatchObject({ percentile: 0, players: 3 });
  });
});

describe("archive plays", () => {
  const ARCHIVE = addDays(TODAY, -3);
  const count = (id: string) => DB.prepare("SELECT count FROM position_stats WHERE position_id = ?").bind(id).first();
  const histTotal = async (date: string) =>
    (await DB.prepare("SELECT coalesce(sum(count), 0) AS n FROM daily_histogram WHERE date = ?").bind(date).first<{ n: number }>())!.n;

  it("are scored but never counted, even if the client claims a live play on an old day", async () => {
    const d = device();
    const r = await (await post({ positionId: `${ARCHIVE}-1`, deviceId: d, guessCp: 40, archive: true })).json() as GuessResult;
    expect(r.score).toBe(100);
    await guess(`${ARCHIVE}-2`, d, 0); // no flag, but three days old: still an archive guess
    expect(await count(`${ARCHIVE}-1`)).toBeNull();
    expect(await count(`${ARCHIVE}-2`)).toBeNull();
  });

  it("on a live day with the flag, leave the averages and histogram alone and rank against live players", async () => {
    const date = addDays(TODAY, -1);
    const playDay = async (archive: boolean, guesses: number[]) => {
      const d = device();
      let last: GuessResult | undefined;
      for (const [i, g] of guesses.entries()) {
        const res = await post({ positionId: `${date}-${i + 1}`, deviceId: d, guessCp: g, archive });
        last = (await res.json()) as GuessResult;
      }
      return { d, last: last! };
    };
    const before = (await count(`${date}-4`)) as { count: number } | null;
    const lone = await playDay(true, EVALS);
    expect(lone.last.dailyTotal).toBe(500);
    expect(lone.last.percentile).toBeUndefined(); // nobody live to compare with
    expect(lone.last.players).toBe(await histTotal(date));
    expect(await count(`${date}-4`)).toEqual(before);

    const liveWeak = await playDay(false, [-500, 500, 500, -500, -500]);
    expect(liveWeak.last.players).toBe(1);
    const histBefore = await histTotal(date);
    const late = await playDay(true, EVALS);
    expect(late.last).toMatchObject({ dailyTotal: 500, percentile: 100, players: 1 });
    expect(await histTotal(date)).toBe(histBefore);

    const summary = (await (await get(`/daily/summary?date=${date}&deviceId=${late.d}`)).json()) as SummaryResponse;
    expect(summary).toMatchObject({ dailyTotal: 500, percentile: 100, players: 1, archive: true });
    const liveSummary = (await (await get(`/daily/summary?date=${date}&deviceId=${liveWeak.d}`)).json()) as SummaryResponse;
    expect(liveSummary.archive).toBe(false);
  });
});

describe("GET /api/daily/summary", () => {
  it("rebuilds the results for a device", async () => {
    const date = addDays(TODAY, -1);
    const d = device();
    await guess(`${date}-1`, d, 40);
    await guess(`${date}-2`, d, -150);
    const res = await get(`/daily/summary?date=${date}&deviceId=${d}`);
    const body = (await res.json()) as SummaryResponse;
    expect(body.results.map((r) => r.positionId)).toEqual([`${date}-1`, `${date}-2`]);
    expect(body.results.every((r) => r.score === 100)).toBe(true);
    expect(body.dailyTotal).toBeNull();
    expect(body.percentile).toBeNull();
    expect(body.players).toBeNull();

    const fresh = (await (await get(`/daily/summary?date=${date}&deviceId=${device()}`)).json()) as SummaryResponse;
    expect(fresh.results).toEqual([]);
    expect((await get(`/daily/summary?date=${date}&deviceId=nope`)).status).toBe(400);
    expect((await get(`/daily/summary?date=${addDays(TODAY, 3)}&deviceId=${d}`)).status).toBe(403);
  });
});
