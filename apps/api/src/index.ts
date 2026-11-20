import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  isIsoDate,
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

/** §3.4: only [UTC today − 1, UTC today + 1]. Also guards /guess, so answers to future days can't be fetched. */
function servable(c: C, date: string): boolean {
  return c.env.DEV_ANY_DATE ? isIsoDate(date) : isServableDate(date);
}

const bad = (c: C, error: string, status: 400 | 403 | 404 = 400) => c.json({ error }, status);

const DeviceId = z.uuid();
const DateParam = z.string().refine(isIsoDate);
const GuessBody = z.object({
  positionId: z.string().regex(/^\d{4}-\d{2}-\d{2}-[1-5]$/),
  deviceId: DeviceId,
  guessCp: z.number().finite(),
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

  // Idempotent: a repeat returns the original guess and score.
  let stored = await getGuess(db, positionId, deviceId);
  if (!stored) {
    const guessCp = normalizeGuessCp(parsed.data.guessCp);
    const score = scoreGuess(guessCp, pos.eval_cp);
    const inserted = await insertGuess(db, positionId, deviceId, guessCp, score, winPct(guessCp));
    stored = inserted ? { position_id: positionId, guess_cp: guessCp, score } : await getGuess(db, positionId, deviceId);
    if (!stored) throw new Error("guess vanished");
  }
  const result: GuessResult = await buildResult(db, pos, stored.guess_cp, stored.score);

  // Day finished? Write the total once and report the percentile.
  const positions = await getPositions(db, pos.date);
  const mine = await deviceGuesses(db, positions, deviceId);
  if (positions.length > 0 && mine.length === positions.length) {
    const total = mine.reduce((a, g) => a + g.score, 0);
    await recordDailyTotal(db, pos.date, deviceId, total);
    result.dailyTotal = total;
    Object.assign(result, await standing(db, pos.date, total));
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
  const total = await dailyTotal(db, date.data, deviceId.data);
  const s = total === null ? null : await standing(db, date.data, total);
  const body: SummaryResponse = {
    date: puzzle.date,
    number: puzzle.number,
    results,
    dailyTotal: total,
    percentile: s?.percentile ?? null,
    players: s?.players ?? null,
  };
  return c.json(body);
});

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "server_error" }, 500);
});

export default app;
