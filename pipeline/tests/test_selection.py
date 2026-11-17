import json
import random
from argparse import Namespace

import chess
import pytest

from evalio_pipeline.__main__ import generate, month_dates, shift_month
from evalio_pipeline.config import load_config
from evalio_pipeline.output import numbered_line, pv_san, to_sql
from evalio_pipeline.positions import Candidate, fen_key
from evalio_pipeline.selection import day_feasible, final_reject, quick_reject

from .conftest import FakeAnalyzer

CFG = load_config()
SEL = CFG["selection"]


def cand(**kw) -> Candidate:
    base = dict(id="g-20", game_id="g", site="https://lichess.org/g", ply=20, fen=chess.STARTING_FEN, phase="middlegame",
                side_to_move="w", move_number=11, white_elo=2000, black_elo=2000, last_move_uci=None,
                last_move_capture=False, material=0)
    base.update(kw)
    return Candidate(**base)


# ---- filters ----------------------------------------------------------------------------------


def test_quick_filters():
    c = cand()
    assert quick_reject(c, {"cp": 120, "pv": ["e2e4"]}, CFG) is None
    assert quick_reject(c, {"cp": None, "mate": 3, "pv": []}, CFG) == "mate"
    assert quick_reject(c, {"cp": 50, "any_mate": True, "pv": []}, CFG) == "mate"
    assert quick_reject(c, {"cp": 601, "pv": []}, CFG) == "too-big"
    assert quick_reject(c, {"cp": -601, "pv": []}, CFG) == "too-big"
    assert quick_reject(c, {"cp": 600, "pv": []}, CFG) is None


def test_pending_recapture_filter():
    c = cand(last_move_uci="d4e5", last_move_capture=True)
    assert quick_reject(c, {"cp": 0, "pv": ["d6e5"]}, CFG) == "recapture"
    assert quick_reject(c, {"cp": 0, "pv": ["g8f6"]}, CFG) is None
    quiet = cand(last_move_uci="d4e5", last_move_capture=False)
    assert quick_reject(quiet, {"cp": 0, "pv": ["d6e5"]}, CFG) is None


def test_stability_filter():
    c = cand()
    ok = {"cp": 100, "pv": [], "early_cp": 70}
    assert final_reject(c, ok, CFG) is None
    assert final_reject(c, {**ok, "early_cp": 59}, CFG) == "unstable"  # 41 cp apart
    assert final_reject(c, {**ok, "early_cp": None}, CFG) == "unstable"
    assert final_reject(c, {**ok, "early_mate": 5}, CFG) == "mate"


def test_day_feasible():
    assert day_feasible([500, 400], 5, SEL)
    assert not day_feasible([500, 400, -350], 5, SEL)  # 3 big
    assert not day_feasible([100, 200, 300, 150, 90], 5, SEL)  # all positive, no small
    assert not day_feasible([100, 200, 300, 150, 40], 5, SEL)  # small but all positive
    assert day_feasible([100, 200, 300, 150, -40], 5, SEL)
    assert day_feasible([100, 0, 300, 150, 80], 5, SEL)  # 0 is not "positive"


# ---- output helpers ---------------------------------------------------------------------------


def test_pv_san_and_numbering():
    fen = chess.STARTING_FEN
    sans = pv_san(fen, ["e2e4", "e7e5", "g1f3"])
    assert sans == ["e4", "e5", "Nf3"]
    assert numbered_line(fen, sans) == "1. e4 e5 2. Nf3"
    b = chess.Board()
    b.push_san("e4")
    assert numbered_line(b.fen(), ["e5", "Nf3"]) == "1… e5 2. Nf3"


def test_month_helpers():
    assert len(month_dates("2026-02")) == 28
    assert month_dates("2026-12")[0] == "2026-12-01"
    assert shift_month("2026-02", -3) == "2025-11"


# ---- end to end with a fake engine ------------------------------------------------------------


@pytest.fixture
def small_cfg(monkeypatch):
    """Smaller quotas so the 400-game fixture file is plenty."""
    import evalio_pipeline.__main__ as main

    real = main.load_config

    def patched(path=None, profile=None):
        cfg = real(path, profile)
        cfg["sampling"]["candidates_per_phase"] = {"opening": 80, "middlegame": 150, "endgame": 80}
        cfg["selection"]["prefetch_batch"] = 5
        return cfg

    monkeypatch.setattr(main, "load_config", patched)


def run(tmp_path, pgn_file, days=6, seed=7):
    args = Namespace(month="2026-12", profile=None, seed=seed, days=days, source=str(pgn_file),
                     out=str(tmp_path / "out"), cache=str(tmp_path / "cache"), dev_day=str(tmp_path / "dev-day.json"))
    fake = FakeAnalyzer()
    return generate(args, analyzer=fake), fake


def test_generate_month_rules(tmp_path, pgn_file, small_cfg):
    data, fake = run(tmp_path, pgn_file)
    assert data["engine"] == "Stockfish 18"
    assert [d["date"] for d in data["days"]] == month_dates("2026-12")[:6]
    assert data["days"][0]["number"] == 1  # launch date in site.config.ts

    games, fens = set(), set()
    for d in data["days"]:
        ps = d["positions"]
        assert sorted(p["slot"] for p in ps) == [1, 2, 3, 4, 5]
        phases = [p["phase"] for p in ps]
        for ph in ("opening", "middlegame", "endgame"):
            assert ph in phases
        evals = [p["evalCp"] for p in ps]
        assert day_feasible(evals, 5, SEL)
        for p in ps:
            assert abs(p["evalCp"]) <= 600
            assert abs(p["evalCp"] - p["evalAtStabilityCheckCp"]) <= 40
            assert p["pvSan"] and len(p["pvSan"]) == len(p["pvUci"])
            assert p["sourceGame"]["url"].startswith("https://lichess.org/g")
            assert ("/black#" in p["sourceGame"]["url"]) == (p["sideToMove"] == "b")
            g = p["candidateId"].rsplit("-", 1)[0]
            assert g not in games, "a game was reused"
            games.add(g)
            assert fen_key(p["fen"]) not in fens
            fens.add(fen_key(p["fen"]))

    out = tmp_path / "out"
    assert (out / "2026-12.json").exists() and (out / "2026-12-preview.html").exists()
    sql = (out / "2026-12.sql").read_text(encoding="utf-8")
    assert sql.count("INSERT INTO puzzles") == 6 and sql.count("INSERT INTO positions") == 30
    dev = json.loads((tmp_path / "dev-day.json").read_text(encoding="utf-8"))
    assert len(dev["positions"]) == 5 and "evalCp" in dev["positions"][0]
    # only a fraction of candidates got the expensive final pass
    assert fake.calls["final"] < fake.calls["quick"]


def test_generate_is_deterministic_and_resumable(tmp_path, pgn_file, small_cfg):
    a, _ = run(tmp_path, pgn_file, days=4)
    b, fake = run(tmp_path, pgn_file, days=4)  # same cache dir: nothing re-analysed
    strip = lambda d: [[(p["fen"], p["slot"], p["evalCp"]) for p in day["positions"]] for day in d["days"]]
    assert strip(a) == strip(b)
    assert fake.calls == {"quick": 0, "final": 0}


def test_seed_changes_selection(tmp_path, pgn_file, small_cfg):
    a, _ = run(tmp_path, pgn_file, days=3, seed=1)
    b, _ = run(tmp_path, pgn_file, days=3, seed=2)
    assert [p["fen"] for p in a["days"][0]["positions"]] != [p["fen"] for p in b["days"][0]["positions"]]


def test_sql_escaping():
    data = {
        "month": "2026-12", "engine": "Stock'fish", "engineSettings": {"nodes": 1},
        "days": [{"date": "2026-12-01", "number": 1, "positions": [{
            "id": "2026-12-01-1", "slot": 1, "fen": "x", "phase": "opening", "evalCp": 5, "pvUci": ["e2e4"],
            "depth": 3, "moveNumber": 9, "sourceGame": {"url": "u'", "whiteElo": None, "blackElo": 2000}}]}],
    }
    sql = to_sql(data)
    assert "'Stock''fish'" in sql and "'u'''" in sql and "NULL" in sql
    assert sql.index("DELETE FROM positions") < sql.index("DELETE FROM puzzles") < sql.index("INSERT")


def test_exclusions_skip_used_games(tmp_path, pgn_file, small_cfg):
    first, _ = run(tmp_path, pgn_file, days=3)
    # Pretend that output was November's, then generate December into the same folder.
    out = tmp_path / "out"
    (out / "2026-12.json").rename(out / "2026-11.json")
    second, _ = run(tmp_path, pgn_file, days=3)
    used = {p["candidateId"].rsplit("-", 1)[0] for d in first["days"] for p in d["positions"]}
    now = {p["candidateId"].rsplit("-", 1)[0] for d in second["days"] for p in d["positions"]}
    assert not used & now
