"""Stream games from a Lichess PGN dump (.pgn or .pgn.zst, local path or URL) without downloading it all."""

from __future__ import annotations

import io
import re
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import TextIO

HEADER_RE = re.compile(r'^\[(\w+)\s+"(.*)"\]\s*$')
USER_AGENT = "evalio-pipeline/1.0 (position sampler; streams a single monthly dump)"


def iter_pgn_texts(stream: TextIO) -> Iterator[tuple[dict[str, str], str]]:
    """Yield (headers, movetext) per game. Movetext is parsed later, only for accepted games."""
    headers: dict[str, str] = {}
    moves: list[str] = []
    for raw in stream:
        line = raw.rstrip("\r\n")
        if line.startswith("["):
            if moves:
                yield headers, " ".join(moves)
                headers, moves = {}, []
            m = HEADER_RE.match(line)
            if m:
                headers[m.group(1)] = m.group(2)
        elif line.strip():
            moves.append(line)
    if headers and moves:
        yield headers, " ".join(moves)


def game_ok(headers: dict[str, str], cfg: dict) -> bool:
    """Header-only filter: rated, allowed speed, both players above the rating floor, finished, standard."""
    event = headers.get("Event", "")
    if cfg.get("rated_only") and "Rated" not in event:
        return False
    if not any(s.lower() in event.lower() for s in cfg["speeds"]):
        return False
    if headers.get("Variant", "Standard") != "Standard":
        return False
    if headers.get("Result", "*") == "*":
        return False
    if headers.get("Termination", "Normal") not in ("Normal", "Time forfeit"):
        return False
    try:
        return int(headers["WhiteElo"]) >= cfg["min_elo"] and int(headers["BlackElo"]) >= cfg["min_elo"]
    except (KeyError, ValueError):
        return False


@contextmanager
def open_source(src: str) -> Iterator[TextIO]:
    """Open a local file or URL; .zst is decompressed as a stream."""
    import zstandard

    if src.startswith(("http://", "https://")):
        import requests

        resp = requests.get(src, stream=True, timeout=60, headers={"User-Agent": USER_AGENT})
        resp.raise_for_status()
        raw = resp.raw
        try:
            if src.endswith(".zst"):
                reader = zstandard.ZstdDecompressor().stream_reader(raw)
                yield io.TextIOWrapper(reader, encoding="utf-8", errors="replace")
            else:
                yield io.TextIOWrapper(raw, encoding="utf-8", errors="replace")
        finally:
            resp.close()
    else:
        path = Path(src)
        with path.open("rb") as fh:
            if path.suffix == ".zst":
                reader = zstandard.ZstdDecompressor().stream_reader(fh)
                yield io.TextIOWrapper(reader, encoding="utf-8", errors="replace")
            else:
                yield io.TextIOWrapper(fh, encoding="utf-8", errors="replace")
