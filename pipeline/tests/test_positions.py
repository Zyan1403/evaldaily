import io
import random

import chess

from evalio_pipeline.config import load_config
from evalio_pipeline.positions import (
    Candidate,
    classify_phase,
    fen_key,
    material_balance,
    piece_count,
    sample_candidates,
    source_url,
)
from evalio_pipeline.source import game_ok, iter_pgn_texts

from .conftest import random_game_pgn

CFG = load_config()
PHASE = CFG["phase"]


def phase(fen: str) -> str:
    return classify_phase(chess.Board(fen), PHASE)


def test_opening_after_a_few_moves():
    b = chess.Board()
    for san in "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6".split():
        b.push_san(san)
    assert classify_phase(b, PHASE) == "opening"


def test_opening_needs_few_exchanges():
    # Move 10, but both queens and a minor are gone -> not an opening
    assert phase("r1b1k2r/ppp2ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPP2PPP/R1B1K2R w KQkq - 0 10") == "middlegame"


def test_late_full_board_is_middlegame():
    assert phase("r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N2/PP1P1PPP/RNBQR1K1 w - - 1 20") == "middlegame"


def test_endgame_by_piece_count():
    # rook endgame: 2 pieces
    assert phase("8/5pk1/6p1/P6p/7P/6P1/r4PK1/R7 b - - 0 45") == "endgame"
    # 6 pieces still counts as endgame, 7 does not
    six = "r1b5/5pk1/2n3p1/7p/7P/2N3P1/5PK1/R1B5 w - - 0 40"
    assert piece_count(chess.Board(six)) == 6 and phase(six) == "endgame"
    seven = "r1b5/5pk1/2n3p1/7p/7P/2N3P1/5PK1/R1B1Q3 w - - 0 40"
    assert piece_count(chess.Board(seven)) == 7 and phase(seven) != "endgame"


def test_material_balance():
    assert material_balance(chess.Board()) == 0
    assert material_balance(chess.Board("4k3/8/8/8/8/8/8/R3K3 w - - 0 1")) == 5
    assert material_balance(chess.Board("4k3/q7/8/8/8/8/PP6/4K3 w - - 0 1")) == -7


def test_fen_key_ignores_counters():
    assert fen_key("8/8/8/8/8/8/8/K6k w - - 0 1") == fen_key("8/8/8/8/8/8/8/K6k w - - 12 40")


def test_source_url_deep_links():
    base = dict(game_id="AbCd1234", site="https://lichess.org/AbCd1234", fen="", phase="opening", move_number=10,
                white_elo=1, black_elo=1, last_move_uci=None, last_move_capture=False, material=0, id="x")
    assert source_url(Candidate(**base, ply=57, side_to_move="w")) == "https://lichess.org/AbCd1234#57"
    assert source_url(Candidate(**base, ply=58, side_to_move="b")) == "https://lichess.org/AbCd1234/black#58"


def test_iter_pgn_texts_and_filters():
    text = "\n\n".join(
        [
            random_game_pgn(1),
            random_game_pgn(2, white_elo=1700),
            random_game_pgn(3, event="Rated Blitz game"),
            random_game_pgn(4, event="Casual Rapid game"),
            random_game_pgn(5, event="Rated Classical tournament https://lichess.org/tournament/x"),
        ]
    )
    games = list(iter_pgn_texts(io.StringIO(text)))
    assert len(games) == 5
    ok = [game_ok(h, CFG["source"]) for h, _ in games]
    assert ok == [True, False, False, False, True]
    assert games[0][1].startswith("1.")


def test_sampling_respects_rules():
    rng = random.Random(1)
    sampling = {**CFG["sampling"], "min_plies": 30}
    wanted = {"opening": 999, "middlegame": 999, "endgame": 999}
    seen = 0
    for n in range(60):
        pgn = random_game_pgn(n)
        headers, movetext = next(iter_pgn_texts(io.StringIO(pgn)))
        cands = sample_candidates(headers, movetext, rng, sampling, PHASE, wanted)
        assert len(cands) <= 2
        assert len({c.ply for c in cands}) == len(cands)
        for c in cands:
            seen += 1
            b = chess.Board(c.fen)
            assert c.ply >= 12
            assert not b.is_check()
            assert c.phase == classify_phase(b, PHASE)
            assert c.side_to_move == ("w" if b.turn else "b")
            assert c.id == f"{c.game_id}-{c.ply}"
    assert seen > 40


def test_sampling_skips_short_games():
    pgn = random_game_pgn(7, plies=20)
    headers, movetext = next(iter_pgn_texts(io.StringIO(pgn)))
    wanted = {"opening": 9, "middlegame": 9, "endgame": 9}
    assert sample_candidates(headers, movetext, random.Random(0), {**CFG["sampling"], "min_plies": 30}, PHASE, wanted) == []


def test_sampling_stops_filling_full_phases():
    wanted = {"opening": 0, "middlegame": 0, "endgame": 0}
    pgn = random_game_pgn(8)
    headers, movetext = next(iter_pgn_texts(io.StringIO(pgn)))
    assert sample_candidates(headers, movetext, random.Random(0), {**CFG["sampling"], "min_plies": 30}, PHASE, wanted) == []
