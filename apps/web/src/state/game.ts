import { create } from "zustand";
import { normalizeGuessCp, type DailyResponse, type GuessResult } from "@evalio/shared";
import { getApi } from "../lib/api";
import { clearRecord, emptyRecord, resetDeviceId, getDeviceId, loadRecord, saveRecord, type DayRecord } from "../lib/storage";

export type Status = "loading" | "error" | "missing" | "ready";

interface GameState {
  status: Status;
  date: string;
  /** Playing a past day from the archive. */
  archive: boolean;
  daily: DailyResponse | null;
  record: DayRecord;
  drafts: Record<string, number>;
  submitting: boolean;
  submitError: boolean;
  view: "play" | "results";
  reviewIndex: number | null;
  toast: { id: number; text: string } | null;

  load(date: string, archive?: boolean): Promise<void>;
  setDraft(positionId: string, cp: number): void;
  submit(): Promise<void>;
  next(): void;
  openReview(i: number): void;
  closeReview(): void;
  showToast(text: string): void;
  resetDay(): Promise<void>;
}

const NUM_POSITIONS = 5;

function finalize(record: DayRecord, result: GuessResult, count: number): DayRecord {
  const results = [...record.results.filter((r) => r.positionId !== result.positionId), result];
  const completed = results.length >= count;
  return {
    ...record,
    results,
    pending: null,
    phase: "reveal",
    completed,
    dailyTotal: completed ? (result.dailyTotal ?? results.reduce((a, r) => a + r.score, 0)) : null,
    percentile: completed ? (result.percentile ?? record.percentile) : null,
    players: completed ? (result.players ?? record.players) : null,
  };
}

export const useGame = create<GameState>((set, get) => ({
  status: "loading",
  date: "",
  archive: false,
  daily: null,
  record: emptyRecord(""),
  drafts: {},
  submitting: false,
  submitError: false,
  view: "play",
  reviewIndex: null,
  toast: null,

  async load(date, archive = false) {
    set({ status: "loading", date, archive, submitError: false, reviewIndex: null });
    let daily: DailyResponse | null;
    try {
      const api = await getApi();
      daily = await api.getDaily(date);
    } catch {
      set({ status: "error" });
      return;
    }
    if (!daily || daily.positions.length === 0) {
      set({ status: "missing", daily: null });
      return;
    }
    daily.positions.sort((a, b) => a.slot - b.slot);
    // A day started live keeps counting as live even when resumed from the archive later.
    let record = loadRecord(date) ?? emptyRecord(date, archive);

    // Lost localStorage? Rebuild from the server if it knows this device.
    if (record.results.length === 0 && !record.pending) {
      try {
        const api = await getApi();
        const summary = await api.getSummary(date, getDeviceId());
        if (summary && summary.results.length > 0) {
          const results = summary.results;
          const completed = results.length >= daily.positions.length;
          record = {
            ...record,
            results,
            cursor: Math.min(results.length, daily.positions.length - 1),
            phase: completed ? "reveal" : "guess",
            completed,
            dailyTotal: summary.dailyTotal,
            percentile: summary.percentile,
            players: summary.players,
          };
          // A finished day: the server knows whether it was played live (that decides streaks).
          if (completed && summary.archive) record.archive = true;
          else if (completed) delete record.archive;
          saveRecord(record);
        }
      } catch {
        /* non-fatal */
      }
    } else if (record.completed) {
      // Finished earlier: refresh the standing, since others may have finished since ("first to finish" → "beat X%").
      try {
        const api = await getApi();
        const summary = await api.getSummary(date, getDeviceId());
        if (summary?.percentile != null) {
          record = { ...record, percentile: summary.percentile, players: summary.players };
          saveRecord(record);
        }
      } catch {
        /* keep the stored standing */
      }
    }

    const drafts: Record<string, number> = {};
    if (record.pending) drafts[record.pending.positionId] = record.pending.guessCp;
    set({
      status: "ready",
      daily,
      record,
      drafts,
      view: record.completed ? "results" : "play",
    });
    if (record.pending) void get().submit();
  },

  setDraft(positionId, cp) {
    const { record } = get();
    if (record.pending || record.results.some((r) => r.positionId === positionId)) return;
    set((s) => ({ drafts: { ...s.drafts, [positionId]: normalizeGuessCp(cp) } }));
  },

  async submit() {
    const { daily, record, drafts, submitting } = get();
    if (!daily || submitting || record.phase !== "guess") return;
    const pos = daily.positions[record.cursor];
    if (!pos) return;
    const guessCp = record.pending?.positionId === pos.id ? record.pending.guessCp : normalizeGuessCp(drafts[pos.id] ?? 0);
    const pendingRecord: DayRecord = { ...record, pending: { positionId: pos.id, guessCp } };
    saveRecord(pendingRecord);
    set({ record: pendingRecord, submitting: true, submitError: false });
    try {
      const api = await getApi();
      const req = { positionId: pos.id, deviceId: getDeviceId(), guessCp, ...(record.archive ? { archive: true } : {}) };
      const result = await api.postGuess(req);
      const next = finalize(get().record, result, daily.positions.length);
      saveRecord(next);
      set({ record: next, submitting: false });
    } catch {
      set({ submitting: false, submitError: true });
    }
  },

  next() {
    const { record, daily } = get();
    if (!daily || record.phase !== "reveal") return;
    if (record.cursor >= daily.positions.length - 1) {
      set({ view: "results" });
      return;
    }
    const nextRecord: DayRecord = { ...record, cursor: record.cursor + 1, phase: "guess" };
    saveRecord(nextRecord);
    set({ record: nextRecord });
  },

  openReview(i) {
    set({ reviewIndex: i });
  },
  closeReview() {
    set({ reviewIndex: null, view: "results" });
  },

  showToast(text) {
    set({ toast: { id: Date.now(), text } });
  },

  async resetDay() {
    const { date, archive } = get();
    clearRecord(date);
    if (import.meta.env.VITE_API_MODE === "mock") {
      const m = await import("../lib/mockApi");
      m.resetMockStore(date);
    } else {
      resetDeviceId();
    }
    set({ drafts: {}, view: "play" });
    await get().load(date, archive);
  },
}));

export { NUM_POSITIONS };
