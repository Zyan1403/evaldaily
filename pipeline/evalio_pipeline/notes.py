"""Helpers for the hand-written video notes (pipeline/output/<month>-notes.json).

`facts` prints what python-chess can verify about each position (material, castling rights, passed pawns,
loose pieces, what every PV move does) so explanations are written from checkable facts.
`check` validates a notes file against the month: arrows must be real (first green arrow = the best move,
other green arrows = PV moves, red arrows = actual attacks), squares valid, markup limited, subs short.
Neither writes explanations: notes are always written by hand.
"""

from __future__ import annotations

import re

import chess

VALUE = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
LETTER = {chess.PAWN: "P", chess.KNIGHT: "N", chess.BISHOP: "B", chess.ROOK: "R", chess.QUEEN: "Q", chess.KING: "K"}
ALLOWED_TAGS = re.compile(r'<em>|</em>|<span class="r">|</span>|<br\s*/?>')
SQUARE = re.compile(r"^[a-h][1-8]$")
SUB_TARGET, SUB_MAX = 115, 125  # the renderer refuses > SUB_MAX; > SUB_TARGET is a warning


def _material(b: chess.Board, color: bool) -> int:
    return sum(VALUE[p.piece_type] for p in b.piece_map().values() if p.color == color)


def _counts(b: chess.Board, color: bool) -> str:
    parts = []
    for pt in (chess.QUEEN, chess.ROOK, chess.BISHOP, chess.KNIGHT, chess.PAWN):
        n = len(b.pieces(pt, color))
        if n:
            parts.append(f"{LETTER[pt]}{n}")
    return " ".join(parts)


def _loose(b: chess.Board) -> list[str]:
    """Pieces attacked by the opponent and not defended at all."""
    out = []
    for sq, p in b.piece_map().items():
        if p.piece_type != chess.KING and b.is_attacked_by(not p.color, sq) and not b.is_attacked_by(p.color, sq):
            out.append(("W" if p.color else "B") + LETTER[p.piece_type] + chess.square_name(sq))
    return out


def _passed(b: chess.Board) -> list[str]:
    out = []
    for c in (chess.WHITE, chess.BLACK):
        for s in b.pieces(chess.PAWN, c):
            f, r = chess.square_file(s), chess.square_rank(s)
            ahead = (lambda o: chess.square_rank(o) > r) if c else (lambda o: chess.square_rank(o) < r)
            if not any(abs(chess.square_file(o) - f) <= 1 and ahead(o) for o in b.pieces(chess.PAWN, not c)):
                out.append(("W" if c else "B") + chess.square_name(s))
    return out


def facts(position: dict) -> str:
    b = chess.Board(position["fen"])
    lines = [
        f"== {position['id']}  {position['phase']}  move {position['moveNumber']}  "
        f"{'White' if b.turn else 'Black'} to move  eval {position['evalCp'] / 100:+.2f}",
        f"   fen {position['fen']}",
        f"   W: {_counts(b, True)} (={_material(b, True)})  B: {_counts(b, False)} (={_material(b, False)})  "
        f"diff W-B {_material(b, True) - _material(b, False):+d}",
    ]
    rights = []
    for c, nm in ((chess.WHITE, "W"), (chess.BLACK, "B")):
        s = " ".join(x for x, ok in (("O-O", b.has_kingside_castling_rights(c)), ("O-O-O", b.has_queenside_castling_rights(c))) if ok)
        rights.append(f"{nm}:{s or 'none'}")
    lines.append(f"   kings W {chess.square_name(b.king(True))} B {chess.square_name(b.king(False))}  "
                 f"castling {' '.join(rights)}  in check: {b.is_check()}")
    lines.append(f"   loose (attacked, undefended): {_loose(b)}   passed pawns: {_passed(b)}")
    for c, nm in ((chess.WHITE, "W"), (chess.BLACK, "B")):
        pcs = sorted((s for s, p in b.piece_map().items() if p.color == c and p.piece_type != chess.PAWN),
                     key=lambda s: (-b.piece_at(s).piece_type, s))
        lines.append(f"   {nm} pieces: " + " ".join(LETTER[b.piece_at(s).piece_type] + chess.square_name(s) for s in pcs))
    steps = []
    for uci in position["pvUci"]:
        mv = chess.Move.from_uci(uci)
        tags = []
        if b.is_capture(mv):
            victim = b.piece_at(mv.to_square) or chess.Piece(chess.PAWN, not b.turn)  # en passant
            tags.append("x" + LETTER[victim.piece_type])
        if mv.promotion:
            tags.append("=" + LETTER[mv.promotion])
        mover = ("w" if b.turn else "b") + LETTER[b.piece_at(mv.from_square).piece_type]
        san = b.san(mv)
        b.push(mv)
        if b.is_checkmate():
            tags.append("mate")
        elif b.is_check():
            tags.append("check")
        steps.append(f"{san}[{mover}{' ' + ','.join(tags) if tags else ''}]")
    lines.append(f"   pv: {' '.join(steps)}")
    lines.append(f"   pv uci: {' '.join(position['pvUci'])}")
    lines.append(f"   after pv: W {_counts(b, True)}  B {_counts(b, False)}  diff {_material(b, True) - _material(b, False):+d}  "
                 f"loose: {_loose(b)}")
    return "\n".join(lines)


def check(month: dict, notes: dict, date_from: str | None = None, date_to: str | None = None) -> tuple[list[str], list[str]]:
    """Return (errors, warnings). Positions dated date_from..date_to (default: from the first noted day to the
    month's end) must all have notes."""
    positions = {p["id"]: (d["date"], p) for d in month["days"] for p in d["positions"]}
    errors: list[str] = []
    warnings: list[str] = []
    for pid in notes:
        if pid not in positions:
            errors.append(f"{pid}: not a position of {month['month']}")
    noted_dates = [positions[pid][0] for pid in notes if pid in positions]
    lo = date_from or (min(noted_dates) if noted_dates else None)
    hi = date_to or max(d["date"] for d in month["days"])
    if lo:
        for pid, (date, _) in sorted(positions.items()):
            if lo <= date <= hi and pid not in notes:
                errors.append(f"{pid}: no notes")

    for pid, n in notes.items():
        if pid not in positions:
            continue
        p = positions[pid][1]
        err = lambda m: errors.append(f"{pid}: {m}")
        for key in ("head", "sub"):
            v = n.get(key)
            if not isinstance(v, str) or not v.strip():
                err(f'"{key}" is missing')
            elif re.search(r"[<>]", ALLOWED_TAGS.sub("", v)):
                err(f'"{key}" uses markup other than <em>, <span class="r"> or <br>')
        sub_len = len(ALLOWED_TAGS.sub("", n.get("sub") or ""))
        if sub_len > SUB_MAX:
            err(f'"sub" is {sub_len} characters (max {SUB_MAX})')
        elif sub_len > SUB_TARGET:
            warnings.append(f"{pid}: sub is {sub_len} characters (aim for ≤ {SUB_TARGET})")
        for s in n.get("highlights", []):
            if not isinstance(s, str) or not SQUARE.match(s):
                err(f"bad highlight {s!r}")

        board = chess.Board(p["fen"])
        pv = [u[:4] for u in p["pvUci"]]
        arrows = n.get("arrows", [])
        greens = []
        for a in arrows:
            if not (isinstance(a, list) and len(a) == 3 and SQUARE.match(str(a[0])) and SQUARE.match(str(a[1])) and a[2] in ("g", "r")):
                err(f"bad arrow {a!r} (want [\"e2\",\"e4\",\"g\"|\"r\"])")
                continue
            frm, to = chess.parse_square(a[0]), chess.parse_square(a[1])
            if a[2] == "g":
                greens.append(a)
                if a[0] + a[1] not in pv:
                    err(f"green arrow {a[0]}-{a[1]} is not a move of the PV")
            elif board.piece_at(frm) is None or to not in board.attacks(frm):
                err(f"red arrow {a[0]}-{a[1]} is not an attack in the position")
        if greens and greens[0][0] + greens[0][1] != pv[0]:
            err(f"first green arrow {greens[0][0]}-{greens[0][1]} is not the best move ({pv[0]})")
    return errors, warnings
