// Daily answers video: one day's boards explained, as a 1080×1920 / 30 fps H.264 MP4 (no audio).
//
//   make video DATE=2026-12-07 [LABEL=yesterday|dated]
//   docker compose run --rm video --date 2026-12-07 [--label yesterday|dated]
//
// Data: pipeline/output/<month>.json (positions, evals, PVs) + pipeline/output/<month>-notes.json (explanations).
// Output: pipeline/output/videos/<name>-day<N>-<mon><d>-answers.mp4. Both contain answers: never commit them.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { site } from "../site.config.ts";
import { formatEval, MINUS } from "../packages/shared/src/format.ts";
import { barFromCp } from "../packages/shared/src/winpct.ts";

const FPS = 30;
const DUR = { intro: 3, board: 8, outro: 4.5 };
const JPEG_QUALITY = 92;
const SUB_MAX = 125; // "max ~115 chars"; the layout check in page.js is the real limit
const TZ = "America/Toronto";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const outDir = path.join(repo, "pipeline", "output");
// Resolve npm deps from the image (/opt/video), never from the host's node_modules in the mounted repo.
const require = createRequire(path.join(process.env.NODE_PATH ?? path.join(here, "node_modules"), "x.js"));
const { chromium } = require("playwright") as typeof import("playwright");

type Label = "yesterday" | "dated";
type Notes = { head: string; sub: string; arrows?: [string, string, "g" | "r"][]; highlights?: string[] };

function die(msg: string): never {
  console.error(`\nvideo: ${msg}\n`);
  process.exit(1);
}

function parseArgs() {
  const a = process.argv.slice(2);
  const get = (k: string) => {
    const i = a.indexOf(`--${k}`);
    return i >= 0 ? a[i + 1] : undefined;
  };
  const date = get("date");
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) die("usage: --date YYYY-MM-DD [--label yesterday|dated]");
  const label = get("label");
  if (label && label !== "yesterday" && label !== "dated") die(`--label must be "yesterday" or "dated", not "${label}"`);
  return { date, label: label as Label | undefined };
}

function torontoYesterday(): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function cssColors(): Record<string, string> {
  const css = readFileSync(path.join(repo, "apps/web/src/index.css"), "utf8");
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/--color-([\w-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)) out[m[1]] = m[2];
  for (const k of ["bg", "panel", "border", "text", "muted", "accent", "accent-ink", "sq-light", "sq-dark", "bar-white", "bar-black", "tier-red"]) {
    if (!out[k]) die(`--color-${k} not found in apps/web/src/index.css`);
  }
  return out;
}

function cburnettPieces(): Record<string, string> {
  const css = readFileSync(require.resolve("chessground/assets/chessground.cburnett.css"), "utf8");
  const names: Record<string, string> = { pawn: "P", knight: "N", bishop: "B", rook: "R", queen: "Q", king: "K" };
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/piece\.(\w+)\.(white|black)\s*\{\s*background-image:\s*url\('([^']+)'\)/g)) {
    out[(m[2] === "white" ? "w" : "b") + names[m[1]]] = m[3];
  }
  if (Object.keys(out).length !== 12) die("could not read the 12 cburnett pieces from chessground");
  return out;
}

const ALLOWED_TAGS = /<em>|<\/em>|<span class="r">|<\/span>|<br\s*\/?>/g;
const SQUARE = /^[a-h][1-8]$/;

function checkNotes(id: string, n: Notes | undefined): Notes {
  if (!n) die(`no notes for position ${id}. Add it to the notes file; explanations are never generated at render time.`);
  const errs: string[] = [];
  if (typeof n.head !== "string" || !n.head.trim()) errs.push(`"head" is missing`);
  if (typeof n.sub !== "string" || !n.sub.trim()) errs.push(`"sub" is missing`);
  for (const [k, v] of [["head", n.head], ["sub", n.sub]] as const) {
    if (typeof v === "string" && /[<>]/.test(v.replace(ALLOWED_TAGS, ""))) errs.push(`"${k}" uses markup other than <em>, <span class="r"> or <br>`);
  }
  const subText = String(n.sub ?? "").replace(ALLOWED_TAGS, "");
  if (subText.length > SUB_MAX) errs.push(`"sub" is ${subText.length} characters (max ~115)`);
  for (const a of n.arrows ?? []) {
    if (!Array.isArray(a) || a.length !== 3 || !SQUARE.test(a[0]) || !SQUARE.test(a[1]) || !["g", "r"].includes(a[2])) {
      errs.push(`bad arrow ${JSON.stringify(a)} (want ["e2","e4","g"|"r"])`);
    }
  }
  for (const s of n.highlights ?? []) if (!SQUARE.test(s)) errs.push(`bad highlight square ${JSON.stringify(s)}`);
  if (errs.length) die(`notes for ${id}:\n  - ${errs.join("\n  - ")}`);
  return { head: n.head, sub: n.sub, arrows: n.arrows ?? [], highlights: n.highlights ?? [] };
}

/** ["12. Be3", "Qb6", "13. Qe2", ...] or ["34... Rxc5", "35. bxc5", ...] */
function bestTokens(pvSan: string[], moveNumber: number, side: "w" | "b"): string[] {
  let num = moveNumber;
  let white = side === "w";
  return pvSan.map((san, i) => {
    let tok = san;
    if (white) tok = `${num}. ${san}`;
    else if (i === 0) tok = `${num}... ${san}`;
    if (!white) num++;
    white = !white;
    return tok;
  });
}

function ffmpeg(args: string[], input?: "pipe") {
  const p = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args], { stdio: [input ?? "ignore", "inherit", "inherit"] });
  const done = new Promise<void>((res, rej) => p.on("close", (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exited ${c}`)))));
  return { p, done };
}

async function main() {
  const { date, label: labelArg } = parseArgs();
  const month = date.slice(0, 7);
  const monthFile = path.join(outDir, `${month}.json`);
  const notesFile = path.join(outDir, `${month}-notes.json`);
  if (!existsSync(monthFile)) die(`${path.relative(repo, monthFile)} not found (run the pipeline for ${month} first)`);
  if (!existsSync(notesFile)) die(`${path.relative(repo, notesFile)} not found. Write the notes before rendering.`);
  const monthData = JSON.parse(readFileSync(monthFile, "utf8"));
  const notesAll: Record<string, Notes> = JSON.parse(readFileSync(notesFile, "utf8"));
  const day = monthData.days.find((d: { date: string }) => d.date === date);
  if (!day) die(`${date} is not in ${path.relative(repo, monthFile)}`);

  const positions = [...day.positions].sort((a, b) => a.slot - b.slot);
  const missing = positions.filter((p) => !notesAll[p.id]).map((p) => p.id);
  if (missing.length) die(`no notes for ${missing.join(", ")} in ${path.relative(repo, notesFile)}. Explanations are never invented at render time.`);

  const label: Label = labelArg ?? (date === torontoYesterday() ? "yesterday" : "dated");
  const d = new Date(`${date}T12:00:00Z`);
  const mon = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const dayOfMonth = d.getUTCDate();
  const n = positions.length;
  const engine: string = monthData.engine;
  const engineShort = /^stockfish\b/i.test(engine) ? "SF" : engine.split(" ")[0];

  const data = {
    number: day.number,
    wordmark: site.wordmark,
    urlText: site.url.replace(/^https?:\/\//, "").replace(/\/$/, ""),
    engine,
    engineShort,
    minus: MINUS,
    colors: cssColors(),
    pieces: cburnettPieces(),
    fontUrls: ["latin", "latin-ext"].map((s) =>
      pathToFileURL(require.resolve(`@fontsource-variable/inter/files/inter-${s}-wght-normal.woff2`)).href,
    ),
    intro: { title: label === "yesterday" ? `Yesterday's ${n} boards,` : `The ${mon} ${dayOfMonth} boards,` },
    outro:
      label === "yesterday"
        ? { title: "Yesterday's answers", line: `Today's ${n} boards are live now.` }
        : { title: `${mon} ${dayOfMonth} answers`, line: `${n} new boards every day at midnight.` },
    boards: positions.map((p) => {
      const notes = checkNotes(p.id, notesAll[p.id]);
      return {
        id: p.id,
        fen: p.fen,
        sideToMove: p.sideToMove,
        phase: p.phase[0].toUpperCase() + p.phase.slice(1),
        evalText: formatEval(p.evalCp),
        barFraction: barFromCp(p.evalCp),
        bestTokens: bestTokens(p.pvSan, p.moveNumber, p.sideToMove),
        ...notes,
      };
    }),
  };

  const name = `${site.name}-day${day.number}-${mon.toLowerCase()}${dayOfMonth}-answers.mp4`;
  const videosDir = path.join(outDir, "videos");
  const work = path.join(videosDir, `.work-${date}`);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });

  console.log(`video: ${date} (#${day.number}), label=${label}, ${n} boards`);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => die(`page error: ${e.message}`));
    await page.goto(pathToFileURL(path.join(here, "page.html")).href);
    const res = await page.evaluate((d) => (window as any).setup(d), data);
    if (res.errors.length) die(`the notes do not fit the frame:\n  - ${res.errors.join("\n  - ")}`);

    const scenes = [
      { name: "intro", dur: DUR.intro },
      ...positions.map((_, k) => ({ name: `board${k + 1}`, dur: DUR.board })),
      { name: "outro", dur: DUR.outro },
    ];
    const files: string[] = [];
    for (let s = 0; s < scenes.length; s++) {
      const file = path.join(work, `${String(s).padStart(2, "0")}-${scenes[s].name}.mp4`);
      const frames = Math.round(scenes[s].dur * FPS);
      const enc = ffmpeg(
        ["-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
         "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
         "-profile:v", "high", "-r", String(FPS), "-video_track_timescale", "15360", file],
        "pipe",
      );
      for (let i = 0; i < frames; i++) {
        await page.evaluate(([sc, t]) => (window as any).render(sc, t), [s, i / FPS] as const);
        const jpg = await page.screenshot({ type: "jpeg", quality: JPEG_QUALITY });
        if (!enc.p.stdin!.write(jpg)) await new Promise((r) => enc.p.stdin!.once("drain", r));
      }
      enc.p.stdin!.end();
      await enc.done;
      files.push(file);
      process.stdout.write(`  ${scenes[s].name} (${frames} frames)\n`);
    }

    const list = path.join(work, "list.txt");
    writeFileSync(list, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n") + "\n");
    const out = path.join(videosDir, name);
    await ffmpeg(["-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", out]).done;
    rmSync(work, { recursive: true, force: true });
    console.log(`video: wrote ${path.relative(repo, out)}`);
  } finally {
    await browser.close();
  }
}

main().catch((e) => die(e instanceof Error ? e.stack ?? e.message : String(e)));
