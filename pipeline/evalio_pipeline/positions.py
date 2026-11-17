"""Material, phase classification and candidate sampling from a game."""

from __future__ import annotations

import io
import random
from dataclasses import asdict, dataclass

import chess
import chess.pgn

VALUES = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
NON_PAWN = (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN)


def nonpawn_material(board: chess.Board, color: chess.Color) -> int:
    return sum(VALUES[pt] * len(board.pieces(pt, color)) for pt in NON_PAWN)


def material_balance(board: chess.Board) -> int:
    """White minus Black, in pawns (P1 N3 B3 R5 Q9)."""
    return sum(VALUES[pt] * (len(board.pieces(pt, chess.WHITE)) - len(board.pieces(pt, chess.BLACK))) for pt in VALUES)


def piece_count(board: chess.Board) -> int:
    """Non-pawn, non-king pieces on the board, both sides."""
    return sum(len(board.pieces(pt, c)) for pt in NON_PAWN for c in chess.COLORS)


def classify_phase(board: chess.Board, cfg: dict) -> str:
    if piece_count(board) <= cfg["endgame_max_pieces"]:
        return "endgame"
    if board.fullmove_number <= cfg["opening_max_fullmove"] and all(
        nonpawn_material(board, c) >= cfg["opening_min_nonpawn_material"] for c in chess.COLORS
    ):
        return "opening"
    return "middlegame"


def fen_key(fen: str) -> str:
    """FEN without move counters, for duplicate detection."""
    return " ".join(fen.split()[:4])


@dataclass
class Candidate:
    id: str  # "<gameId>-<ply>"
    game_id: str
    site: str
    ply: int  # half-moves played before this position
    fen: str
    phase: str
    side_to_move: str  # "w" | "b"
    move_number: int
    white_elo: int | None
    black_elo: int | None
    last_move_uci: str | None
    last_move_capture: bool
    material: int  # white - black, pawns

    def to_dict(self) -> dict:
        return asdict(self)

    @staticmethod
    def from_dict(d: dict) -> "Candidate":
        return Candidate(**d)


def game_id_from_site(site: str) -> str:
    return site.rstrip("/").rsplit("/", 1)[-1]


def sample_candidates(
    headers: dict[str, str],
    movetext: str,
    rng: random.Random,
    sampling: dict,
    phase_cfg: dict,
    wanted: dict[str, int],
) -> list[Candidate]:
    """Pick 1-2 positions from one game, preferring phases still short of their quota."""
    game = chess.pgn.read_game(io.StringIO(movetext))
    if game is None:
        return []
    moves = list(game.mainline_moves())
    if len(moves) < sampling.get("min_plies", 0):
        return []

    board = chess.Board()
    by_phase: dict[str, list[tuple[int, str, str | None, bool]]] = {}
    for ply, move in enumerate(moves, start=1):
        capture = board.is_capture(move)
        board.push(move)
        if ply < sampling["min_ply"] or ply >= len(moves):  # skip the start and the final position
            continue
        if sampling.get("skip_in_check") and board.is_check():
            continue
        if board.is_game_over():
            continue
        phase = classify_phase(board, phase_cfg)
        by_phase.setdefault(phase, []).append((ply, board.fen(), move.uci(), capture))

    k = rng.choice(sampling["positions_per_game"])
    site = headers.get("Site", "")
    gid = game_id_from_site(site)
    out: list[Candidate] = []
    taken: set[int] = set()
    for _ in range(k):
        phases = [p for p, lst in by_phase.items() if wanted.get(p, 0) > 0 and any(x[0] not in taken for x in lst)]
        if not phases:
            break
        phases.sort()  # deterministic before weighted choice
        phase = rng.choices(phases, weights=[wanted[p] for p in phases])[0]
        options = [x for x in by_phase[phase] if x[0] not in taken]
        ply, fen, last, capture = rng.choice(options)
        taken.add(ply)
        b = chess.Board(fen)
        out.append(
            Candidate(
                id=f"{gid}-{ply}",
                game_id=gid,
                site=site,
                ply=ply,
                fen=fen,
                phase=phase,
                side_to_move="w" if b.turn == chess.WHITE else "b",
                move_number=b.fullmove_number,
                white_elo=_int(headers.get("WhiteElo")),
                black_elo=_int(headers.get("BlackElo")),
                last_move_uci=last,
                last_move_capture=capture,
                material=material_balance(b),
            )
        )
        wanted[phase] = wanted.get(phase, 0) - 1
    return out


def _int(s: str | None) -> int | None:
    try:
        return int(s) if s is not None else None
    except ValueError:
        return None


def source_url(c: Candidate) -> str:
    """Deep link to the position: https://lichess.org/<id>[/black]#<ply>."""
    base = c.site.rstrip("/") if c.site else f"https://lichess.org/{c.game_id}"
    return f"{base}{'/black' if c.side_to_move == 'b' else ''}#{c.ply}"
