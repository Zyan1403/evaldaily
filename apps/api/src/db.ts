// D1 access. Stats only ever come from the aggregate tables (position_stats, daily_histogram),
// never from scans of `guesses`.
import {
  averageCp,
  bucketOf,
  percentileFromHistogram,
  type DailyPosition,
  type GuessResult,
  type SourceGame,
} from "@evalio/shared";

export interface PuzzleRow {
  date: string;
  number: number;
  engine: string;
}

export interface PositionRow {
  id: string;
  date: string;
  slot: number;
  fen: string;
  eval_cp: number;
  pv_uci: string;
  pv_san: string;
  source_game_url: string | null;
  white_elo: number | null;
  black_elo: number | null;
  move_number: number | null;
}

interface GuessRow {
  position_id: string;
  guess_cp: number;
  score: number;
}

export const getPuzzle = (db: D1Database, date: string) =>
  db.prepare("SELECT date, number, engine FROM puzzles WHERE date = ?").bind(date).first<PuzzleRow>();

export async function getPositions(db: D1Database, date: string): Promise<PositionRow[]> {
  const { results } = await db.prepare("SELECT * FROM positions WHERE date = ? ORDER BY slot").bind(date).all<PositionRow>();
  return results;
}

export const getPosition = (db: D1Database, id: string) =>
  db.prepare("SELECT * FROM positions WHERE id = ?").bind(id).first<PositionRow>();

/** The public view of a position: no eval, line or phase. */
export function publicPosition(p: PositionRow): DailyPosition {
  const fields = p.fen.split(" ");
  return {
    id: p.id,
    slot: p.slot,
    fen: p.fen,
    sideToMove: fields[1] === "b" ? "b" : "w",
    moveNumber: p.move_number ?? Number(fields[5] ?? 1),
  };
}

const split = (s: string) => (s ? s.split(" ") : []);

function sourceGame(p: PositionRow): SourceGame | null {
  return p.source_game_url ? { url: p.source_game_url, whiteElo: p.white_elo, blackElo: p.black_elo } : null;
}

async function positionAverage(db: D1Database, positionId: string) {
  const s = await db
    .prepare("SELECT count, sum_winpct FROM position_stats WHERE position_id = ?")
    .bind(positionId)
    .first<{ count: number; sum_winpct: number }>();
  return { avgCp: s ? averageCp(s.count, s.sum_winpct) : null, avgCount: s?.count ?? 0 };
}

export async function buildResult(db: D1Database, p: PositionRow, guessCp: number, score: number): Promise<GuessResult> {
  return {
    positionId: p.id,
    guessCp,
    answerCp: p.eval_cp,
    pvUci: split(p.pv_uci),
    pvSan: split(p.pv_san),
    score,
    ...(await positionAverage(db, p.id)),
    sourceGame: sourceGame(p),
  };
}

export const getGuess = (db: D1Database, positionId: string, deviceId: string) =>
  db
    .prepare("SELECT position_id, guess_cp, score FROM guesses WHERE position_id = ? AND device_id = ?")
    .bind(positionId, deviceId)
    .first<GuessRow>();

/**
 * Store a guess and update the position's aggregate in one transaction. Returns false if this device
 * already guessed (a concurrent duplicate): `changes()` makes the stats update a no-op in that case.
 * An archive guess (`countStats` false) is stored for the device's history but leaves the aggregate alone.
 */
export async function insertGuess(
  db: D1Database,
  positionId: string,
  deviceId: string,
  guessCp: number,
  score: number,
  winPct: number,
  countStats = true,
): Promise<boolean> {
  const insert = db
    .prepare(
      "INSERT INTO guesses (position_id, device_id, guess_cp, score, created_at) VALUES (?, ?, ?, ?, ?) " +
        "ON CONFLICT DO NOTHING",
    )
    .bind(positionId, deviceId, guessCp, score, new Date().toISOString());
  if (!countStats) {
    const res = await insert.run();
    return (res.meta.changes ?? 0) === 1;
  }
  const [ins] = await db.batch([
    insert,
    db
      .prepare(
        "INSERT INTO position_stats (position_id, count, sum_winpct) SELECT ?, 1, ? WHERE changes() = 1 " +
          "ON CONFLICT (position_id) DO UPDATE SET count = count + 1, sum_winpct = sum_winpct + excluded.sum_winpct",
      )
      .bind(positionId, winPct),
  ]);
  return (ins?.meta.changes ?? 0) === 1;
}

/** This device's guesses for a day, in slot order (primary-key lookups, not a scan). */
export async function deviceGuesses(db: D1Database, positions: PositionRow[], deviceId: string): Promise<GuessRow[]> {
  if (positions.length === 0) return [];
  const marks = positions.map(() => "?").join(", ");
  const { results } = await db
    .prepare(`SELECT position_id, guess_cp, score FROM guesses WHERE device_id = ? AND position_id IN (${marks})`)
    .bind(deviceId, ...positions.map((p) => p.id))
    .all<GuessRow>();
  const order = new Map(positions.map((p) => [p.id, p.slot]));
  return results.sort((a, b) => order.get(a.position_id)! - order.get(b.position_id)!);
}

/** Record a finished day once per device, bumping the histogram only on the first write. */
export async function recordDailyTotal(db: D1Database, date: string, deviceId: string, total: number): Promise<void> {
  await db.batch([
    db
      .prepare("INSERT INTO daily_totals (date, device_id, total) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
      .bind(date, deviceId, total),
    db
      .prepare(
        "INSERT INTO daily_histogram (date, bucket, count) SELECT ?, ?, 1 WHERE changes() = 1 " +
          "ON CONFLICT (date, bucket) DO UPDATE SET count = count + 1",
      )
      .bind(date, bucketOf(total)),
  ]);
}

export async function dailyTotal(db: D1Database, date: string, deviceId: string): Promise<number | null> {
  const row = await db
    .prepare("SELECT total FROM daily_totals WHERE date = ? AND device_id = ?")
    .bind(date, deviceId)
    .first<{ total: number }>();
  return row?.total ?? null;
}

/**
 * Percentile plus how many players have finished the day (the histogram's total). A live total is already
 * in the histogram; an archive total isn't (`counted` false), so it is ranked as if it were, without
 * being added. Null when an archive player has nobody live to compare with.
 */
export async function standing(
  db: D1Database,
  date: string,
  total: number,
  counted = true,
): Promise<{ percentile: number | null; players: number }> {
  const { results } = await db
    .prepare("SELECT bucket, count FROM daily_histogram WHERE date = ?")
    .bind(date)
    .all<{ bucket: number; count: number }>();
  const hist = new Map(results.map((r) => [r.bucket, r.count]));
  const players = [...hist.values()].reduce((a, c) => a + c, 0);
  if (counted) return { percentile: percentileFromHistogram(hist, total), players };
  if (players === 0) return { percentile: null, players };
  const b = bucketOf(total);
  hist.set(b, (hist.get(b) ?? 0) + 1);
  return { percentile: percentileFromHistogram(hist, total), players };
}
