"""Filters (§7.5) and daily assembly (§7.6)."""

from __future__ import annotations

import random
from collections.abc import Callable
from dataclasses import dataclass

from .positions import Candidate, fen_key

PHASES = ("opening", "middlegame", "endgame")


# ---- filters ----------------------------------------------------------------------------------


def _recapture_pending(c: Candidate, res: dict) -> bool:
    pv = res.get("pv") or []
    return bool(c.last_move_capture and c.last_move_uci and pv and pv[0][2:4] == c.last_move_uci[2:4])


def quick_reject(c: Candidate, res: dict, cfg: dict) -> str | None:
    f = cfg["filters"]
    if f["reject_mate"] and (res.get("mate") is not None or res.get("any_mate")):
        return "mate"
    if res.get("cp") is None:
        return "no-score"
    if abs(res["cp"]) > f["max_abs_eval_pawns"] * 100:
        return "too-big"
    if cfg["sampling"].get("skip_pending_recapture") and _recapture_pending(c, res):
        return "recapture"
    return None


def final_reject(c: Candidate, res: dict, cfg: dict) -> str | None:
    reason = quick_reject(c, res, cfg)
    if reason:
        return reason
    if cfg["filters"]["reject_mate"] and res.get("early_mate") is not None:
        return "mate"
    if res.get("early_cp") is None:
        return "unstable"
    if abs(res["cp"] - res["early_cp"]) > cfg["engine"]["stability_max_cp"]:
        return "unstable"
    return None


def surprise(c: Candidate, cp: int) -> float:
    """How misleading the material count is, in pawns."""
    return abs(cp / 100 - c.material)


# ---- ordering ---------------------------------------------------------------------------------


def weighted_order(cands: list[Candidate], quick: dict[str, dict], cfg: dict, rng: random.Random) -> list[Candidate]:
    """Seeded weighted shuffle (Efraimidis-Spirakis). Weight = 1 + w * min(surprise, cap)."""
    sel = cfg["selection"]
    keyed = []
    for c in sorted(cands, key=lambda x: x.id):
        s = min(surprise(c, quick[c.fen]["cp"]), sel["surprise_cap_pawns"])
        w = 1 + sel["surprise_weight"] * s
        keyed.append((rng.random() ** (1 / w), c))
    keyed.sort(key=lambda t: -t[0])
    return [c for _, c in keyed]


# ---- assembly ---------------------------------------------------------------------------------


class NotEnoughCandidates(Exception):
    pass


@dataclass
class Pick:
    cand: Candidate
    res: dict


def day_feasible(evals: list[int], slots: int, sel: dict) -> bool:
    """Can a day that already has `evals` still meet the variety rules with the remaining slots?"""
    big = sum(1 for e in evals if abs(e) > sel["big_eval_pawns"] * 100)
    if big > sel["max_big_evals"]:
        return False
    if len(evals) < slots:
        return True  # the remaining slots can still supply a small eval / the other sign
    has_small = any(abs(e) < sel["small_eval_pawns"] * 100 for e in evals)
    mixed = not (all(e > 0 for e in evals) or all(e < 0 for e in evals))
    return has_small and (mixed or not sel["require_mixed_signs"])


def assemble(
    dates: list[str],
    ordered: list[Candidate],
    get_final: Callable[[list[Candidate]], dict[str, dict]],
    cfg: dict,
    rng: random.Random,
    used_games: set[str],
    used_fens: set[str],
) -> dict[str, list[Pick]]:
    """
    Build each day greedily from the weighted order. `get_final(batch)` returns final-pass results
    for a batch of candidates (analysed in parallel and cached); it is called lazily with the next
    eligible candidates, so only a little more than what's used gets the expensive analysis.
    """
    sel = cfg["selection"]
    slots_spec: list[str] = list(sel["day_slots"])
    n_slots = len(slots_spec)
    finals: dict[str, dict] = {}
    rejected: set[str] = set()
    used_games = set(used_games)
    used_fens = set(used_fens)
    out: dict[str, list[Pick]] = {}

    def eligible(c: Candidate) -> bool:
        return c.id not in rejected and c.game_id not in used_games and fen_key(c.fen) not in used_fens

    def final_for(i: int) -> dict:
        c = ordered[i]
        if c.fen not in finals:
            batch = []
            for c2 in ordered[i:]:
                if eligible(c2) and c2.fen not in finals:
                    batch.append(c2)
                    if len(batch) >= sel["prefetch_batch"]:
                        break
            finals.update(get_final(batch))
        return finals[c.fen]

    for date in dates:
        need = {p: slots_spec.count(p) for p in PHASES}
        any_left = slots_spec.count("any")
        picks: list[Pick] = []
        day_games: set[str] = set()
        for i, c in enumerate(ordered):
            if len(picks) == n_slots:
                break
            if not eligible(c) or c.game_id in day_games:
                continue
            slots_left = n_slots - len(picks)
            specific_left = sum(need.values())
            if need.get(c.phase, 0) > 0:
                use = c.phase
            elif any_left > 0 and slots_left > specific_left:
                use = "any"
            else:
                continue
            res = final_for(i)
            if final_reject(c, res, cfg):
                rejected.add(c.id)
                continue
            evals = [p.res["cp"] for p in picks] + [res["cp"]]
            if not day_feasible(evals, n_slots, sel):
                continue
            picks.append(Pick(c, res))
            day_games.add(c.game_id)
            if use == "any":
                any_left -= 1
            else:
                need[use] -= 1

        if len(picks) < n_slots:
            missing = {p: n for p, n in need.items() if n > 0}
            raise NotEnoughCandidates(
                f"Ran out of usable positions on {date} (still needed: {missing or 'any'}). "
                "Raise sampling.candidates_per_phase in config.yaml."
            )
        for p in picks:
            used_games.add(p.cand.game_id)
            used_fens.add(fen_key(p.cand.fen))
        rng.shuffle(picks)
        out[date] = picks
    return out
