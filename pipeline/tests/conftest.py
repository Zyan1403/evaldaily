import hashlib
import random
import sys
from pathlib import Path

import chess
import chess.pgn
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))


def random_game_pgn(n: int, plies: int = 90, white_elo: int = 2000, black_elo: int = 2000, event: str = "Rated Rapid game") -> str:
    rng = random.Random(n)
    board = chess.Board()
    game = chess.pgn.Game()
    node = game
    for _ in range(plies):
        if board.is_game_over():
            break
        moves = sorted(board.legal_moves, key=lambda m: m.uci())
        # mild preference for captures so games reach endgames
        caps = [m for m in moves if board.is_capture(m)]
        m = rng.choice(caps) if caps and rng.random() < 0.35 else rng.choice(moves)
        board.push(m)
        node = node.add_variation(m)
    game.headers.update(
        {
            "Event": event,
            "Site": f"https://lichess.org/g{n:07d}",
            "White": "a",
            "Black": "b",
            "Result": "1-0",
            "WhiteElo": str(white_elo),
            "BlackElo": str(black_elo),
            "TimeControl": "600+0",
            "Termination": "Normal",
        }
    )
    return str(game)


@pytest.fixture(scope="session")
def pgn_file(tmp_path_factory) -> Path:
    games = [random_game_pgn(i) for i in range(400)]
    p = tmp_path_factory.mktemp("pgn") / "games.pgn"
    p.write_text("\n\n".join(games) + "\n", encoding="utf-8")
    return p


class FakeAnalyzer:
    """Deterministic pseudo-engine: eval derived from a hash of the FEN. No Stockfish needed."""

    engine_name = "Stockfish 18"

    def __init__(self, unstable_every: int = 9, mate_every: int = 13):
        self.unstable_every = unstable_every
        self.mate_every = mate_every
        self.calls = {"quick": 0, "final": 0}

    def result(self, kind: str, fen: str) -> dict:
        h = int(hashlib.sha1(fen.encode()).hexdigest(), 16)
        cp = (h % 1200) - 600  # -6.00 .. +5.99
        board = chess.Board(fen)
        pv = []
        for _ in range(4):
            moves = sorted(board.legal_moves, key=lambda m: m.uci())
            if not moves:
                break
            m = moves[(h >> 8) % len(moves)]
            pv.append(m.uci())
            board.push(m)
        mate = 3 if h % self.mate_every == 0 else None
        res = {"cp": None if mate else cp, "mate": mate, "any_mate": mate is not None, "depth": 20, "nodes": 1000, "pv": pv}
        if kind == "final":
            drift = 100 if h % self.unstable_every == 0 else 10
            res["early_cp"] = None if mate else cp + drift
            res["early_mate"] = mate
        return res

    def run(self, kind, fens):
        for f in fens:
            self.calls[kind] += 1
            yield f, self.result(kind, f)

    def close(self):
        pass
