export type Phase = "opening" | "middlegame" | "endgame";
export type Color = "w" | "b";

export interface DailyPosition {
  id: string;
  slot: number;
  fen: string;
  sideToMove: Color;
  moveNumber: number;
}

export interface DailyResponse {
  date: string;
  number: number;
  engine: string;
  positions: DailyPosition[];
}

export interface GuessRequest {
  positionId: string;
  deviceId: string;
  guessCp: number;
  /** Played from the archive: scored, but never counted towards the day's averages or percentiles. */
  archive?: boolean;
}

export interface SourceGame {
  url: string;
  whiteElo: number | null;
  blackElo: number | null;
}

export interface GuessResult {
  positionId: string;
  guessCp: number;
  answerCp: number;
  pvUci: string[];
  pvSan: string[];
  score: number;
  avgCp: number | null;
  avgCount: number;
  sourceGame: SourceGame | null;
  /** Present when this guess completed the day. */
  dailyTotal?: number;
  percentile?: number;
  /** Players who have finished this day so far, including this one (live players only, for an archive play). */
  players?: number;
}

export interface SummaryResponse {
  date: string;
  number: number;
  results: GuessResult[];
  dailyTotal: number | null;
  percentile: number | null;
  players: number | null;
  /** The day was finished as an archive play (not counted in the day's stats). */
  archive: boolean;
}
