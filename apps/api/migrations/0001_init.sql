-- eval.io schema. Everything is keyed by date + position id; guesses carry an anonymous device_id
-- so a future account system can claim a device's history.

CREATE TABLE puzzles (
  date TEXT PRIMARY KEY,               -- 'YYYY-MM-DD'
  number INTEGER NOT NULL UNIQUE,      -- #N
  engine TEXT NOT NULL,                -- e.g. 'Stockfish 18'
  engine_settings TEXT NOT NULL        -- JSON: nodes, depth reached, threads
);

CREATE TABLE positions (
  id TEXT PRIMARY KEY,                 -- e.g. '2026-12-01-3'
  date TEXT NOT NULL REFERENCES puzzles(date),
  slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 5),
  fen TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame', 'endgame')),
  eval_cp INTEGER NOT NULL,            -- White POV
  pv_uci TEXT NOT NULL,                -- space-separated
  depth INTEGER,
  source_game_url TEXT,
  white_elo INTEGER,
  black_elo INTEGER,
  move_number INTEGER,
  UNIQUE (date, slot)
);
CREATE INDEX positions_date ON positions(date);

CREATE TABLE guesses (
  position_id TEXT NOT NULL REFERENCES positions(id),
  device_id TEXT NOT NULL,
  guess_cp INTEGER NOT NULL,
  score INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (position_id, device_id)
);

CREATE TABLE position_stats (
  position_id TEXT PRIMARY KEY REFERENCES positions(id),
  count INTEGER NOT NULL DEFAULT 0,
  sum_winpct REAL NOT NULL DEFAULT 0
);

CREATE TABLE daily_totals (
  date TEXT NOT NULL,
  device_id TEXT NOT NULL,
  total INTEGER NOT NULL,
  PRIMARY KEY (date, device_id)
);

CREATE TABLE daily_histogram (
  date TEXT NOT NULL,
  bucket INTEGER NOT NULL,             -- floor(total / 10), 0..50
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (date, bucket)
);
