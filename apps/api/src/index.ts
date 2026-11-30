import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  isIsoDate,
  isLiveDate,
  isServableDate,
  normalizeGuessCp,
  scoreGuess,
  site,
  winPct,
  type DailyResponse,
  type GuessResult,
  type SummaryResponse,
} from "@evalio/shared";
import {
  buildResult,
  dailyTotal,
  deviceGuesses,
  getGuess,
  getPosition,
  getPositions,
  getPuzzle,
  insertGuess,
  standing,
  publicPosition,
  recordDailyTotal,
} from "./db";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Local dev only (`wrangler dev --var DEV_ANY_DATE:1`): skip the date window so fixture months are playable. */
  DEV_ANY_DATE?: string;
  /** Tests only: the first archive day, instead of `site.launchDate`. Never set in production. */
  LAUNCH_DATE?: string;
}

type C = Context<{ Bindings: Env }>;

const app = new Hono<{ Bindings: Env }>().basePath("/api");

const siteOrigin = new URL(site.url).origin;
app.use(
  "*",
  cors({
    origin: (origin, c: C) => (origin === siteOrigin || (c.env.DEV_ANY_DATE && /^http:\/\/localhost(:\d+)?$/.test(origin)) ? origin : null),
    allowMethods: ["GET", "POST"],
  }),
);

/** Launch day through UTC today + 1 (past days are the archive). Also guards /guess, so future answers can't be fetched. */
function servable(c: C, date: string): boolean {
  return c.env.DEV_ANY_DATE ? isIsoDate(date) : isServableDate(date, new Date(), c.env.LAUNCH_DATE ?? site.launchDate);
}

/**
 * Whether a guess counts towards the day's averages and percentiles: not an archive play, and the day is
 * still "today" somewhere. In dev any date can stand in for today, so only the client's flag decides.
 */
function countsLive(c: C, date: string, archive: boolean): boolean {
  return !archive && (!!c.env.DEV_ANY_DATE || isLiveDate(date));
}

const bad = (c: C, error: string, status: 400 | 403 | 404 = 400) => c.json({ error }, status);

const DeviceId = z.uuid();
const DateParam = z.string().refine(isIsoDate);
const GuessBody = z.object({
  positionId: z.string().regex(/^\d{4}-\d{2}-\d{2}-[1-5]$/),
  deviceId: DeviceId,
  guessCp: z.number().finite(),
  archive: z.boolean().optional(),
});

app.get("/health", async (c) => {
  let db = "ok";
  try {
    await c.env.DB.prepare("SELECT 1").first();
  } catch {
    db = "error";
  }
  return c.json({ ok: db === "ok", name: site.name, db });
});

app.get("/daily", async (c) => {
  const date = DateParam.safeParse(c.req.query("date"));
  if (!date.success) return bad(c, "invalid_date");
  if (!servable(c, date.data)) return bad(c, "date_not_available", 403);
  const puzzle = await getPuzzle(c.env.DB, date.data);
  if (!puzzle) return bad(c, "no_puzzle", 404);
  const positions = await getPositions(c.env.DB, date.data);
  const body: DailyResponse = {
    date: puzzle.date,
    number: puzzle.number,
    engine: puzzle.engine,
    positions: positions.map(publicPosition),
  };
  c.header("Cache-Control", "public, max-age=300");
  return c.json(body);
});

app.post("/guess", async (c) => {
  const parsed = GuessBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return bad(c, "invalid_body");
  const { positionId, deviceId } = parsed.data;
  const db = c.env.DB;

  const pos = await getPosition(db, positionId);
  if (!pos) return bad(c, "unknown_position", 404);
  if (!servable(c, pos.date)) return bad(c, "date_not_available", 403);
  const live = countsLive(c, pos.date, parsed.data.archive ?? false);

  // Idempotent: a repeat returns the original guess and score.
  let stored = await getGuess(db, positionId, deviceId);
  if (!stored) {
    const guessCp = normalizeGuessCp(parsed.data.guessCp);
    const score = scoreGuess(guessCp, pos.eval_cp);
    const inserted = await insertGuess(db, positionId, deviceId, guessCp, score, winPct(guessCp), live);
    stored = inserted ? { position_id: positionId, guess_cp: guessCp, score } : await getGuess(db, positionId, deviceId);
    if (!stored) throw new Error("guess vanished");
  }
  const result: GuessResult = await buildResult(db, pos, stored.guess_cp, stored.score);

  // Day finished? A live day writes the total once; an archive day is only ranked against the live players.
  const positions = await getPositions(db, pos.date);
  const mine = await deviceGuesses(db, positions, deviceId);
  if (positions.length > 0 && mine.length === positions.length) {
    const total = mine.reduce((a, g) => a + g.score, 0);
    // A day already finished live stays live, even if the last guess is re-posted from the archive.
    const counted = live || (await dailyTotal(db, pos.date, deviceId)) !== null;
    if (live) await recordDailyTotal(db, pos.date, deviceId, total);
    result.dailyTotal = total;
    const s = await standing(db, pos.date, total, counted);
    result.players = s.players;
    if (s.percentile !== null) result.percentile = s.percentile;
  }
  return c.json(result);
});

app.get("/daily/summary", async (c) => {
  const date = DateParam.safeParse(c.req.query("date"));
  const deviceId = DeviceId.safeParse(c.req.query("deviceId"));
  if (!date.success || !deviceId.success) return bad(c, "invalid_query");
  if (!servable(c, date.data)) return bad(c, "date_not_available", 403);
  const puzzle = await getPuzzle(c.env.DB, date.data);
  if (!puzzle) return bad(c, "no_puzzle", 404);

  const db = c.env.DB;
  const positions = await getPositions(db, date.data);
  const byId = new Map(positions.map((p) => [p.id, p]));
  const mine = await deviceGuesses(db, positions, deviceId.data);
  const results = await Promise.all(mine.map((g) => buildResult(db, byId.get(g.position_id)!, g.guess_cp, g.score)));
  // No recorded total but every guess in: finished as an archive play.
  const recorded = await dailyTotal(db, date.data, deviceId.data);
  const archive = recorded === null && positions.length > 0 && mine.length === positions.length;
  const total = archive ? mine.reduce((a, g) => a + g.score, 0) : recorded;
  const s = total === null ? null : await standing(db, date.data, total, !archive);
  const body: SummaryResponse = {
    date: puzzle.date,
    number: puzzle.number,
    results,
    dailyTotal: total,
    percentile: s?.percentile ?? null,
    players: s?.players ?? null,
    archive,
  };
  return c.json(body);
});

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "server_error" }, 500);
});

export default app;
