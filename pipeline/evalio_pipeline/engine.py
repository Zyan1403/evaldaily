"""Engine analysis: a pool of single-threaded Stockfish processes, plus a resumable on-disk cache.

Every result is a plain dict so it can be cached as JSON:
  {"cp": int|None, "mate": int|None, "depth": int, "nodes": int, "pv": [uci...],
   "early_cp": int|None, "early_mate": int|None}       # early_* only for the final pass
Scores are always from White's point of view.
"""

from __future__ import annotations

import faulthandler
import json
import signal
from collections.abc import Iterable, Iterator
import multiprocessing
import sys
import time
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from concurrent.futures.process import BrokenProcessPool
from pathlib import Path
from typing import Protocol

import chess
import chess.engine


class Analyzer(Protocol):
    engine_name: str

    def run(self, kind: str, fens: list[str]) -> Iterator[tuple[str, dict]]:
        """kind is 'quick' or 'final'. Yields (fen, result) in completion order."""
        ...

    def close(self) -> None: ...


def _score(score: chess.engine.PovScore | None) -> tuple[int | None, int | None]:
    if score is None:
        return None, None
    w = score.white()
    return (None, w.mate()) if w.is_mate() else (w.score(), None)


def analyse_one(engine: chess.engine.SimpleEngine, fen: str, kind: str, cfg: dict) -> dict:
    board = chess.Board(fen)
    if kind == "quick":
        limit = chess.engine.Limit(depth=cfg["quick_depth"])
        early_at = None
    else:
        limit = chess.engine.Limit(nodes=cfg["final_nodes"])
        early_at = cfg["final_nodes"] * cfg["stability_fraction"]

    early: tuple[int | None, int | None] = (None, None)
    any_mate = False
    exact: dict | None = None  # last info with an exact (non-bound) score
    lines: list[tuple[int, list[chess.Move]]] = []
    # `game=fen` sends ucinewgame per position, so results don't depend on what ran before.
    with engine.analysis(board, limit, game=fen) as an:
        for info in an:
            if info.get("pv"):
                lines.append((info.get("depth", 0), info["pv"]))
            if "score" in info:
                cp, mate = _score(info["score"])
                any_mate = any_mate or mate is not None
                # When the node limit hits mid-iteration, the last report can be a bound with a
                # truncated line; only exact scores count.
                if info.get("lowerbound") or info.get("upperbound"):
                    continue
                exact = info
                if early_at is not None and info.get("nodes", 0) <= early_at:
                    early = (cp, mate)
        last = an.info
        best = an.wait().move

    final = exact or last
    cp, mate = _score(final.get("score"))
    # Line: the deepest report that starts with the move Stockfish actually chose, preferring
    # complete ones (at least pv_plies long).
    want = cfg["pv_plies"]
    same = [(d, pv) for d, pv in lines if best is None or pv[0] == best]
    pv_moves = max(same, key=lambda t: (len(t[1]) >= want, t[0], len(t[1])))[1] if same else final.get("pv", [])
    pv = [m.uci() for m in pv_moves][:want]
    res = {
        "cp": cp,
        "mate": mate,
        "any_mate": any_mate or mate is not None,
        "depth": final.get("depth", 0),
        "nodes": last.get("nodes", 0),
        "pv": pv,
    }
    if kind == "final":
        res["early_cp"], res["early_mate"] = early
    return res


# ---- process pool -----------------------------------------------------------------------------

_engine: chess.engine.SimpleEngine | None = None
_cfg: dict = {}


def _die_with_parent() -> None:
    """Runs in the Stockfish child before exec: on Linux, get SIGKILLed when the worker dies.

    Without this, killing a stalled worker orphans its engine, which keeps searching and starves
    the replacement workers of CPU (so they stall too)."""
    try:
        import ctypes

        ctypes.CDLL("libc.so.6", use_errno=True).prctl(1, signal.SIGKILL)  # PR_SET_PDEATHSIG
    except (OSError, AttributeError):
        pass


def _open_engine(cfg: dict) -> chess.engine.SimpleEngine:
    # Startup loads the embedded NNUE nets; several workers starting at once can exceed the 10 s default.
    extra = {"preexec_fn": _die_with_parent} if sys.platform.startswith("linux") else {}
    eng = chess.engine.SimpleEngine.popen_uci(cfg["binary"], timeout=120, **extra)
    eng.configure({"Threads": cfg["threads"], "Hash": cfg["hash_mb"]})
    return eng


def _worker_init(cfg: dict) -> None:
    global _engine, _cfg
    faulthandler.register(signal.SIGUSR1, all_threads=True)  # `kill -USR1 <pid>` dumps stacks
    _cfg = cfg
    _engine = _open_engine(cfg)


def _worker_run(kind: str, fen: str) -> tuple[str, dict]:
    assert _engine is not None
    return fen, analyse_one(_engine, fen, kind, _cfg)


class StockfishAnalyzer:
    def __init__(self, cfg: dict):
        self.cfg = cfg
        probe = _open_engine(cfg)
        self.engine_name = probe.id.get("name", "unknown")
        probe.quit()
        expected = cfg.get("expected_name")
        if expected and not self.engine_name.startswith(expected):
            raise SystemExit(f"Engine reports {self.engine_name!r}, expected {expected!r}. Check the Dockerfile.")
        self.restarts = 0  # consecutive stalls with no finished position in between
        self.slowest = 0.0  # longest observed gap between finished positions, seconds
        self.pool = self._new_pool()

    def _new_pool(self) -> ProcessPoolExecutor:
        # "spawn", not fork: forking a process that has run python-chess's engine threads can leave
        # a lock held in the child and deadlock at random.
        return ProcessPoolExecutor(
            max_workers=max(1, self.cfg["workers"]),
            mp_context=multiprocessing.get_context("spawn"),
            initializer=_worker_init,
            initargs=(self.cfg,),
        )

    def stall_timeout(self, kind: str) -> float:
        """Seconds with no finished position before the workers are presumed stuck."""
        # Floor assumes a worker as slow as 20k nodes/s (single-threaded SF 18 does ~350k alone in
        # Docker, far less when sharing CPUs), then adapts to what this machine actually does.
        floor = 300.0 if kind == "quick" else max(300.0, self.cfg["final_nodes"] / 20_000)
        return max(floor, 4 * self.slowest)

    def _kill_pool(self) -> None:
        for proc in list(getattr(self.pool, "_processes", {}).values()):
            proc.kill()
        self.pool.shutdown(wait=False, cancel_futures=True)

    def run(self, kind: str, fens: list[str]) -> Iterator[tuple[str, dict]]:
        remaining = list(fens)
        while remaining:
            futures = {self.pool.submit(_worker_run, kind, f): f for f in remaining}
            pending = set(futures)
            try:
                while pending:
                    t0 = time.monotonic()
                    done, pending = wait(pending, timeout=self.stall_timeout(kind), return_when=FIRST_COMPLETED)
                    if not done:
                        raise TimeoutError
                    self.slowest = max(self.slowest, time.monotonic() - t0)
                    self.restarts = 0
                    for fut in done:
                        fen, res = fut.result()
                        remaining.remove(fen)
                        yield fen, res
            except (TimeoutError, BrokenProcessPool) as e:
                self.restarts += 1
                if self.restarts > 3:
                    raise SystemExit("Engine workers keep stalling; giving up. Re-run to resume from the cache.") from e
                print(f"\nEngine workers stalled ({type(e).__name__}); restarting them "
                      f"and retrying {len(remaining)} positions.", file=sys.stderr, flush=True)
                self._kill_pool()
                self.pool = self._new_pool()

    def close(self) -> None:
        self._kill_pool()


ANALYSIS_VERSION = 2  # unchanged: these fixes don't alter results

# ---- cache ------------------------------------------------------------------------------------


def settings_key(kind: str, cfg: dict, engine_name: str) -> str:
    # Bump ANALYSIS_VERSION whenever analyse_one's output changes, so stale cache entries are ignored.
    base = f"v{ANALYSIS_VERSION}|{engine_name}|t{cfg['threads']}|h{cfg['hash_mb']}|pv{cfg['pv_plies']}"
    if kind == "quick":
        return f"quick|d{cfg['quick_depth']}|{base}"
    return f"final|n{cfg['final_nodes']}|s{cfg['stability_fraction']}|{base}"


class AnalysisCache:
    """Append-only JSONL cache. Makes long runs resumable: re-running skips analysed FENs."""

    def __init__(self, path: Path):
        self.path = path
        self.data: dict[str, dict] = {}
        if path.exists():
            for line in path.read_text(encoding="utf-8").splitlines():
                try:
                    row = json.loads(line)
                    self.data[row["k"]] = row["v"]
                except (ValueError, KeyError):
                    continue  # tolerate a torn last line after an interrupted run
        path.parent.mkdir(parents=True, exist_ok=True)
        self._fh = path.open("a", encoding="utf-8")

    def get(self, skey: str, fen: str) -> dict | None:
        return self.data.get(f"{skey}|{fen}")

    def put(self, skey: str, fen: str, value: dict) -> None:
        k = f"{skey}|{fen}"
        self.data[k] = value
        self._fh.write(json.dumps({"k": k, "v": value}) + "\n")
        self._fh.flush()

    def close(self) -> None:
        self._fh.close()


def analyse_cached(
    analyzer: Analyzer,
    cache: AnalysisCache,
    kind: str,
    skey: str,
    fens: Iterable[str],
    progress=None,
) -> dict[str, dict]:
    """Analyse every FEN not already cached; return results for all requested FENs."""
    fens = list(dict.fromkeys(fens))
    out = {f: r for f in fens if (r := cache.get(skey, f)) is not None}
    todo = [f for f in fens if f not in out]
    if progress is not None:
        progress.update(len(out))
    for fen, res in analyzer.run(kind, todo):
        cache.put(skey, fen, res)
        out[fen] = res
        if progress is not None:
            progress.update(1)
    return out
