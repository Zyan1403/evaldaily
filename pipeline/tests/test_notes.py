from evalio_pipeline import notes

# After 1. e4 e5 2. Nf3: the knight attacks e5, which nothing defends.
FEN = "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2"


def month(*ids):
    pos = [
        {"id": pid, "slot": i + 1, "fen": FEN, "phase": "opening", "moveNumber": 2, "evalCp": 30,
         "sideToMove": "b", "pvUci": ["b8c6", "f1b5", "a7a6"], "pvSan": ["Nc6", "Bb5", "a6"]}
        for i, pid in enumerate(ids)
    ]
    return {"month": "2026-12", "days": [{"date": "2026-12-07", "number": 7, "positions": pos}]}


def good(**kw):
    n = {"head": "Line one,<br><em>line two.</em>", "sub": "Nc6 defends e5.",
         "arrows": [["f3", "e5", "r"], ["b8", "c6", "g"], ["f1", "b5", "g"]], "highlights": ["e5"]}
    n.update(kw)
    return n


def test_valid_notes_pass():
    errors, warnings = notes.check(month("2026-12-07-1"), {"2026-12-07-1": good()})
    assert errors == [] and warnings == []


def test_first_green_arrow_must_be_best_move():
    errors, _ = notes.check(month("2026-12-07-1"), {"2026-12-07-1": good(arrows=[["f1", "b5", "g"]])})
    assert any("not the best move" in e for e in errors)


def test_green_arrow_must_be_in_pv_and_red_must_attack():
    errors, _ = notes.check(month("2026-12-07-1"), {"2026-12-07-1": good(arrows=[["b8", "c6", "g"], ["g1", "h3", "g"], ["f3", "e4", "r"]])})
    assert any("not a move of the PV" in e for e in errors)
    assert any("not an attack" in e for e in errors)


def test_missing_notes_and_markup_and_length():
    m = month("2026-12-07-1", "2026-12-07-2")
    errors, _ = notes.check(m, {"2026-12-07-1": good(head="<b>bold</b>", sub="x" * 130)})
    assert any("2026-12-07-2: no notes" in e for e in errors)
    assert any("markup" in e for e in errors)
    assert any("130 characters" in e for e in errors)


def test_facts_reports_material_and_pv():
    text = notes.facts(month("2026-12-07-1")["days"][0]["positions"][0])
    assert "diff W-B +0" in text
    assert "Nc6[bN]" in text and "Bb5[wB]" in text
    assert "loose (attacked, undefended): ['BPe5']" in text
