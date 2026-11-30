// DEV ONLY. Serves the hand-authored fixture for any date so the UI can be built
// before the real API exists. Imported only when VITE_API_MODE=mock.
import fixture from "../../../api/fixtures/dev-day.json";
import {
  averageCp,
  bucketOf,
  percentileFromHistogram,
  puzzleNumber,
  scoreGuess,
  winPct,
  type DailyResponse,
  type GuessResult,
} from "@evalio/shared";
import { ApiError, type GameApi } from "./api";

type FixturePosition = (typeof fixture.positions)[number];

// Persisted so idempotency survives a refresh, like the real API. key: positionId|deviceId
const MOCK_KEY = "evalio:mock-store";
const store = {
  all(): Record<string, GuessResult> {
    try {
      return JSON.parse(localStorage.getItem(MOCK_KEY) ?? "{}") as Record<string, GuessResult>;
    } catch {
      return {};
    }
  },
  get(k: string) {
    return this.all()[k];
  },
  set(k: string, v: GuessResult) {
    localStorage.setItem(MOCK_KEY, JSON.stringify({ ...this.all(), [k]: v }));
  },
  entries() {
    return Object.entries(this.all());
  },
};
export function resetMockStore(date: string) {
  const kept = Object.fromEntries(store.entries().filter(([k]) => !k.startsWith(date)));
  localStorage.setItem(MOCK_KEY, JSON.stringify(kept));
}
const latency = () => new Promise((r) => setTimeout(r, 180 + Math.random() * 200));

// A fake crowd so averages and percentiles have something to show.
function fakeCrowd(p: FixturePosition): { count: number; sum: number } {
  const count = 20 + ((p.slot * 37) % 40);
  const skew = (p.slot % 2 === 0 ? 1 : -1) * 60;
  return { count, sum: winPct(p.evalCp + skew) * count };
}
const fakeHistogram: [number, number][] = Array.from({ length: 51 }, (_, b) => [
  b,
  Math.round(120 * Math.exp(-(((b - 30) / 7) ** 2))),
]);

function idFor(date: string, slot: number) {
  return `${date}-${slot}`;
}

function find(positionId: string) {
  const m = /^(\d{4}-\d{2}-\d{2})-(\d)$/.exec(positionId);
  if (!m) return null;
  const p = fixture.positions.find((x) => x.slot === Number(m[2]));
  return p ? { date: m[1]!, p } : null;
}

export const mockApi: GameApi = {
  async getDaily(date) {
    await latency();
    if (new URLSearchParams(location.search).has("down")) throw new ApiError("network");
    if (new URLSearchParams(location.search).has("missing")) return null;
    const res: DailyResponse = {
      date,
      number: puzzleNumber(date),
      engine: fixture.engine,
      positions: fixture.positions.map((p) => ({
        id: idFor(date, p.slot),
        slot: p.slot,
        fen: p.fen,
        sideToMove: p.sideToMove as "w" | "b",
        moveNumber: p.moveNumber,
      })),
    };
    return res;
  },

  async postGuess({ positionId, deviceId, guessCp, archive }) {
    await latency();
    if (new URLSearchParams(location.search).has("failguess")) throw new Error("mock failure");
    const key = `${positionId}|${deviceId}`;
    const existing = store.get(key);
    if (existing) return existing;
    const f = find(positionId);
    if (!f) throw new Error("unknown position");
    const crowd = fakeCrowd(f.p);
    const count = crowd.count + 1;
    const sum = crowd.sum + winPct(guessCp);
    const result: GuessResult = {
      positionId,
      guessCp,
      answerCp: f.p.evalCp,
      pvUci: f.p.pvUci,
      pvSan: f.p.pvSan,
      score: scoreGuess(guessCp, f.p.evalCp),
      avgCp: averageCp(count, sum),
      avgCount: count,
      sourceGame: f.p.sourceGame,
    };
    const mine = store.entries().filter(([k]) => k.startsWith(f.date) && k.endsWith(`|${deviceId}`));
    if (mine.length === fixture.positions.length - 1) {
      const total = mine.reduce((a, [, r]) => a + r.score, 0) + result.score;
      const hist = new Map(fakeHistogram);
      const crowd = [...hist.values()].reduce((a, c) => a + c, 0);
      hist.set(bucketOf(total), (hist.get(bucketOf(total)) ?? 0) + 1);
      result.dailyTotal = total;
      result.percentile = percentileFromHistogram(hist, total);
      // An archive play is ranked against the crowd but doesn't join it.
      result.players = archive ? crowd : new URLSearchParams(location.search).has("first") ? 1 : crowd + 1;
    }
    store.set(key, result);
    return result;
  },

  async getSummary() {
    await latency();
    return null;
  },
};
