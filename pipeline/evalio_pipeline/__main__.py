"""evaldaily position pipeline.

  python -m evalio_pipeline generate --month 2026-12 [--profile dev] [--seed N] [--days N] [--out DIR]
  python -m evalio_pipeline preview  --month 2026-12 [--out DIR]
  python -m evalio_pipeline notes-facts --month 2026-12 [--from 2026-12-07] [--to 2026-12-07]
  python -m evalio_pipeline notes-check --month 2026-12 [--from …] [--to …]
"""

from __future__ import annotations

import argparse
import calendar
import hashlib
import json
import random
import sys
from datetime import date as Date
from datetime import datetime, timezone
from pathlib import Path

from tqdm import tqdm

from .config import PIPELINE_DIR, load_config, read_launch_date
from .engine import AnalysisCache, Analyzer, StockfishAnalyzer, analyse_cached, settings_key
from .output import build_month, to_dev_day, to_preview_html, to_sql, write_json
from .positions import Candidate, fen_key, sample_candidates
from .selection import PHASES, NotEnoughCandidates, assemble, quick_reject, weighted_order
from .source import game_ok, iter_pgn_texts, open_source


def month_dates(month: str) -> list[str]:
    y, m = map(int, month.split("-"))
    return [Date(y, m, d).isoformat() for d in range(1, calendar.monthrange(y, m)[1] + 1)]


def shift_month(month: str, delta: int) -> str:
    y, m = map(int, month.split("-"))
    idx = y * 12 + (m - 1) + delta
    return f"{idx // 12:04d}-{idx % 12 + 1:02d}"


def log(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


# ---- steps ------------------------------------------------------------------------------------


def collect_candidates(cfg: dict, src: str, seed: int, cache_dir: Path) -> list[Candidate]:
    sig = json.dumps([src, seed, cfg["source"], cfg["sampling"], cfg["phase"]], sort_keys=True)
    path = cache_dir / f"candidates-{hashlib.sha1(sig.encode()).hexdigest()[:12]}.jsonl"
    if path.exists():
        cands = [Candidate.from_dict(json.loads(l)) for l in path.read_text(encoding="utf-8").splitlines() if l]
        log(f"Loaded {len(cands)} cached candidates from {path.name}")
        return cands

    rng = random.Random(f"{seed}|collect")
    wanted = dict(cfg["sampling"]["candidates_per_phase"])
    sampling = {**cfg["sampling"], "min_plies": cfg["source"]["min_plies"]}
    cands: list[Candidate] = []
    scanned = accepted = 0
    log(f"Streaming games from {src}")
    total = sum(wanted.values())
    with open_source(src) as stream, tqdm(total=total, desc="candidates", unit="pos") as bar:
        for headers, movetext in iter_pgn_texts(stream):
            scanned += 1
            if scanned > cfg["source"]["max_games_scanned"]:
                log("Hit max_games_scanned; continuing with what we have.")
                break
            if not game_ok(headers, cfg["source"]):
                continue
            accepted += 1
            new = sample_candidates(headers, movetext, rng, sampling, cfg["phase"], wanted)
            cands.extend(new)
            bar.update(len(new))
            bar.set_postfix(games=scanned, accepted=accepted, **{p[:3]: max(0, wanted[p]) for p in PHASES})
            if all(v <= 0 for v in wanted.values()):
                break
    cache_dir.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(c.to_dict()) + "\n" for c in cands), encoding="utf-8")
    log(f"Scanned {scanned:,} games, accepted {accepted:,}, kept {len(cands)} candidates")
    return cands


def load_exclusions(out_dir: Path, month: str) -> tuple[set[str], set[str]]:
    """Games and FENs used by any other generated month (never reuse a game or a FEN)."""
    games: set[str] = set()
    fens: set[str] = set()
    for f in sorted(out_dir.glob("*.json")):
        if f.stem == month or not f.stem[:7].replace("-", "").isdigit():
            continue
        try:
            data = json.loads(f.read_text(encoding="utf-8"))
        except ValueError:
            continue
        for d in data.get("days", []):
            for p in d["positions"]:
                fens.add(fen_key(p["fen"]))
                if cid := p.get("candidateId"):
                    games.add(cid.rsplit("-", 1)[0])
    return games, fens


def generate(args: argparse.Namespace, analyzer: Analyzer | None = None) -> dict:
    cfg = load_config(profile=args.profile)
    seed = args.seed if args.seed is not None else cfg["selection"]["seed"]
    month = args.month
    out_dir = Path(args.out) if args.out else PIPELINE_DIR / "output"
    cache_dir = Path(args.cache) if args.cache else PIPELINE_DIR / "cache"
    launch = read_launch_date()

    src_month = cfg["source"]["month"] or shift_month(month, -cfg["source"]["month_offset"])
    src = args.source or cfg["source"]["url_template"].format(month=src_month)
    dates = month_dates(month)[: args.days] if args.days else month_dates(month)

    cands = collect_candidates(cfg, src, seed, cache_dir)

    analyzer = analyzer or StockfishAnalyzer(cfg["engine"])
    cache = AnalysisCache(cache_dir / "analysis.jsonl")
    try:
        log(f"Engine: {analyzer.engine_name}")
        qkey = settings_key("quick", cfg["engine"], analyzer.engine_name)
        with tqdm(total=len({c.fen for c in cands}), desc="quick pass", unit="pos") as bar:
            quick = analyse_cached(analyzer, cache, "quick", qkey, [c.fen for c in cands], bar)

        reasons: dict[str, int] = {}
        passed = []
        for c in cands:
            r = quick_reject(c, quick[c.fen], cfg)
            if r:
                reasons[r] = reasons.get(r, 0) + 1
            else:
                passed.append(c)
        by_phase = {p: sum(1 for c in passed if c.phase == p) for p in PHASES}
        log(f"Quick pass: {len(passed)} kept {by_phase}; rejected {reasons}")

        used_games, used_fens = load_exclusions(out_dir, month)
        ordered = weighted_order(passed, quick, cfg, random.Random(f"{seed}|{month}|order"))
        fkey = settings_key("final", cfg["engine"], analyzer.engine_name)
        fbar = tqdm(desc="final pass", unit="pos")

        def get_final(batch: list[Candidate]) -> dict[str, dict]:
            return analyse_cached(analyzer, cache, "final", fkey, [c.fen for c in batch], fbar)

        try:
            days = assemble(dates, ordered, get_final, cfg, random.Random(f"{seed}|{month}|slots"), used_games, used_fens)
        except NotEnoughCandidates as e:
            raise SystemExit(str(e)) from e
        finally:
            fbar.close()
    finally:
        cache.close()
        analyzer.close()

    meta = {
        "seed": seed,
        "profile": args.profile,
        "source": {"month": src_month, "url": src},
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    data = build_month(month, days, analyzer.engine_name, cfg["engine"], launch, meta)
    stem = f"{month}" if not args.profile else f"{args.profile}-{month}"
    write_json(data, out_dir / f"{stem}.json")
    (out_dir / f"{stem}.sql").write_text(to_sql(data), encoding="utf-8")
    (out_dir / f"{stem}-preview.html").write_text(to_preview_html(data), encoding="utf-8")
    if args.dev_day:
        write_json(to_dev_day(data), Path(args.dev_day))
    log(f"Wrote {out_dir / stem}.json / .sql / -preview.html ({len(data['days'])} days)")
    return data


def preview(args: argparse.Namespace) -> None:
    out_dir = Path(args.out) if args.out else PIPELINE_DIR / "output"
    stem = f"{args.month}" if not args.profile else f"{args.profile}-{args.month}"
    src = out_dir / f"{stem}.json"
    if not src.exists():
        raise SystemExit(f"{src} not found. Run generate first.")
    data = json.loads(src.read_text(encoding="utf-8"))
    dst = out_dir / f"{stem}-preview.html"
    dst.write_text(to_preview_html(data), encoding="utf-8")
    # Also refresh the SQL, so schema changes don't need a re-analysis.
    (out_dir / f"{stem}.sql").write_text(to_sql(data), encoding="utf-8")
    log(f"Wrote {dst} and {stem}.sql")


def main(argv: list[str] | None = None) -> int:
    import faulthandler
    import signal

    if hasattr(signal, "SIGUSR1"):
        faulthandler.register(signal.SIGUSR1, all_threads=True)  # `kill -USR1 <pid>` dumps stacks
    ap = argparse.ArgumentParser(prog="evalio_pipeline")
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("generate", help="pick and analyse a month of positions")
    g.add_argument("--month", required=True, help="puzzle month, YYYY-MM")
    g.add_argument("--profile", help="config profile, e.g. dev")
    g.add_argument("--seed", type=int)
    g.add_argument("--days", type=int, help="only the first N days (for quick trial runs)")
    g.add_argument("--source", help="override the PGN source (URL or local .pgn/.pgn.zst)")
    g.add_argument("--out", help="output directory (default pipeline/output)")
    g.add_argument("--cache", help="cache directory (default pipeline/cache)")
    g.add_argument("--dev-day", help="also write day 1 in the web mock-fixture format to this path")
    p = sub.add_parser("preview", help="(re)build the HTML preview and SQL for a generated month from its JSON")
    p.add_argument("--month", required=True)
    p.add_argument("--profile")
    p.add_argument("--out")
    for name, text in (("notes-facts", "print checkable facts for writing video notes"),
                       ("notes-check", "validate pipeline/output/<month>-notes.json against the month")):
        n = sub.add_parser(name, help=text)
        n.add_argument("--month", required=True)
        n.add_argument("--from", dest="date_from", help="first date, YYYY-MM-DD")
        n.add_argument("--to", dest="date_to", help="last date, YYYY-MM-DD")
    args = ap.parse_args(argv)
    if args.cmd == "generate":
        generate(args)
    elif args.cmd == "preview":
        preview(args)
    else:
        return notes_cmd(args)
    return 0


def notes_cmd(args: argparse.Namespace) -> int:
    from . import notes

    out_dir = PIPELINE_DIR / "output"
    month = json.loads((out_dir / f"{args.month}.json").read_text(encoding="utf-8"))
    if args.cmd == "notes-facts":
        for day in month["days"]:
            if (args.date_from or "") <= day["date"] <= (args.date_to or "9999"):
                print(f"\n######## {day['date']} #{day['number']}")
                for p in sorted(day["positions"], key=lambda p: p["slot"]):
                    print("\n" + notes.facts(p))
        return 0
    path = out_dir / f"{args.month}-notes.json"
    if not path.exists():
        log(f"{path} not found")
        return 1
    errors, warnings = notes.check(month, json.loads(path.read_text(encoding="utf-8")), args.date_from, args.date_to)
    for w in warnings:
        log(f"warning: {w}")
    for e in errors:
        log(f"error: {e}")
    print(f"{path.name}: {len(errors)} error(s), {len(warnings)} warning(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
