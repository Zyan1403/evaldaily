import type { DailyResponse, GuessRequest, GuessResult, SummaryResponse } from "@evalio/shared";

export class ApiError extends Error {
  constructor(
    public kind: "network" | "http",
    public status = 0,
    message = kind === "network" ? "Network error" : `HTTP ${status}`,
  ) {
    super(message);
  }
}

export interface GameApi {
  /** Returns null when there is no puzzle for that date. */
  getDaily(date: string): Promise<DailyResponse | null>;
  postGuess(req: GuessRequest): Promise<GuessResult>;
  getSummary(date: string, deviceId: string): Promise<SummaryResponse | null>;
}

/** 404 (no puzzle) and 403 (date outside the server's window) both mean "nothing to play" → null. */
async function request<T>(path: string, init?: RequestInit): Promise<T | null> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  } catch {
    throw new ApiError("network");
  }
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) throw new ApiError("http", res.status);
  return (await res.json()) as T;
}

export const httpApi: GameApi = {
  getDaily: (date) => request<DailyResponse>(`/api/daily?date=${encodeURIComponent(date)}`),
  async postGuess(req) {
    const r = await request<GuessResult>("/api/guess", { method: "POST", body: JSON.stringify(req) });
    if (!r) throw new ApiError("http", 404);
    return r;
  },
  getSummary: (date, deviceId) =>
    request<SummaryResponse>(
      `/api/daily/summary?date=${encodeURIComponent(date)}&deviceId=${encodeURIComponent(deviceId)}`,
    ),
};

let apiPromise: Promise<GameApi> | null = null;

/**
 * The mock API (with answers) is only reachable when VITE_API_MODE=mock at build time.
 * In production builds the branch is dead code, so the fixture never ships in the bundle.
 */
export function getApi(): Promise<GameApi> {
  if (!apiPromise) {
    apiPromise =
      import.meta.env.VITE_API_MODE === "mock"
        ? import("./mockApi").then((m) => m.mockApi)
        : Promise.resolve(httpApi);
  }
  return apiPromise;
}
