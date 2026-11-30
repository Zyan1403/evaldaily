import { useMemo } from "react";
import { emojiFor, site, type Emoji } from "@evalio/shared";
import { computeStats } from "../lib/stats";
import { listRecords, type DayRecord } from "../lib/storage";
import { Drawer, Section } from "./Drawer";
import { Wordmark } from "./Wordmark";

interface Props {
  /** The player's today (a dev date in development). */
  today: string;
  /** The day on screen. */
  current: string;
  onPick: (date: string) => void;
  onClose: () => void;
}

const TIER: Record<Emoji, string> = {
  "🟩": "bg-tier-green text-accent-ink",
  "🟨": "bg-tier-yellow text-accent-ink",
  "🟧": "bg-tier-orange text-accent-ink",
  "🟥": "bg-tier-red text-accent-ink",
  "⬛": "bg-tier-black text-text",
};
const SWATCH: Record<Emoji, string> = {
  "🟩": "bg-tier-green",
  "🟨": "bg-tier-yellow",
  "🟧": "bg-tier-orange",
  "🟥": "bg-tier-red",
  "⬛": "bg-tier-black",
};
const LEGEND: Emoji[] = ["⬛", "🟥", "🟧", "🟨", "🟩"];
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const totalOf = (r: DayRecord) => r.dailyTotal ?? r.results.reduce((a, x) => a + x.score, 0);
/** A finished day's colour: its average score per position, on the share grid's scale. */
const tierOf = (r: DayRecord) => emojiFor(Math.round(totalOf(r) / Math.max(1, r.results.length)));

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

/** Months from launch to today's month, newest first. */
function monthsSinceLaunch(today: string): { y: number; m: number }[] {
  if (today < site.launchDate) return [];
  const start = utc(site.launchDate);
  const end = utc(today);
  const out: { y: number; m: number }[] = [];
  let y = end.getUTCFullYear();
  let m = end.getUTCMonth();
  for (;;) {
    out.push({ y, m });
    if (y === start.getUTCFullYear() && m === start.getUTCMonth()) break;
    if (--m < 0) {
      m = 11;
      y--;
    }
  }
  return out;
}

/** ☰ in the header: every day since launch, shaded by how it went, plus this browser's stats. */
export function Sidebar({ today, current, onPick, onClose }: Props) {
  const records = useMemo(() => listRecords(), []);
  const byDate = useMemo(() => new Map(records.map((r) => [r.date, r])), [records]);
  const stats = useMemo(() => computeStats(records, today), [records, today]);
  const months = monthsSinceLaunch(today);
  const days = (n: number) => (n === 1 ? "day" : "days");

  return (
    <Drawer side="left" label="Archive and stats" title={<Wordmark />} onClose={onClose} testId="sidebar">
      <Section title="Archive">
        {months.length === 0 ? (
          <p>The archive opens once puzzle #1 is out.</p>
        ) : (
          <>
            {months.map(({ y, m }) => (
              <Month key={`${y}-${m}`} y={y} m={m} today={today} current={current} byDate={byDate} onPick={onPick} />
            ))}
            <Legend />
          </>
        )}
      </Section>

      <Section title="Stats">
        <dl className="grid grid-cols-2 gap-2" data-testid="stats">
          <Stat label="Days played" value={stats.played} testId="stat-played" />
          <Stat label="Average score" value={stats.average ?? "–"} unit={stats.average === null ? undefined : "/500"} testId="stat-average" />
          <Stat label="Current streak" value={stats.currentStreak} unit={days(stats.currentStreak)} testId="stat-streak" />
          <Stat label="Best streak" value={stats.bestStreak} unit={days(stats.bestStreak)} testId="stat-best" />
        </dl>
        <p className="mt-3 text-sm">
          Streaks count days finished on the day itself, so archive plays don't extend them. Your history is kept in this
          browser.
        </p>
      </Section>
    </Drawer>
  );
}

interface MonthProps {
  y: number;
  m: number;
  today: string;
  current: string;
  byDate: Map<string, DayRecord>;
  onPick: (date: string) => void;
}

function Month({ y, m, today, current, byDate, onPick }: MonthProps) {
  const first = new Date(Date.UTC(y, m, 1));
  const name = first.toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
  const lead = first.getUTCDay();
  const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return (
    <div className="mb-5" role="group" aria-label={name}>
      <div className="mb-2 text-sm font-semibold text-text" aria-hidden="true">
        {name}
      </div>
      <div className="grid grid-cols-7 gap-1.5" aria-hidden="true">
        {WEEKDAYS.map((w, i) => (
          <div key={i} className="text-center text-[11px] text-faint">
            {w}
          </div>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1.5">
        {Array.from({ length: lead }, (_, i) => (
          <div key={`lead-${i}`} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const date = iso(y, m, i + 1);
          return <Day key={date} date={date} today={today} current={current} record={byDate.get(date)} onPick={onPick} />;
        })}
      </div>
    </div>
  );
}

interface DayProps {
  date: string;
  today: string;
  current: string;
  record: DayRecord | undefined;
  onPick: (date: string) => void;
}

function Day({ date, today, current, record, onPick }: DayProps) {
  if (date < site.launchDate) return <div />;
  const n = Number(date.slice(8));
  const long = utc(date).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const base = "tnum grid aspect-square place-items-center rounded-md text-[13px] font-semibold transition";

  if (date > today) {
    return (
      <button type="button" disabled aria-label={`${long}, not out yet`} data-testid={`day-${date}`} className={`${base} bg-panel-2/40 text-faint/40`}>
        {n}
      </button>
    );
  }

  let look: string;
  let status: string;
  if (record?.completed) {
    look = TIER[tierOf(record)];
    status = `${totalOf(record)} points${record.archive ? ", played from the archive" : ""}`;
  } else if (record && record.results.length > 0) {
    look = "border border-dashed border-accent bg-panel-2 text-text";
    status = `in progress, ${record.results.length} of 5`;
  } else {
    look = "border border-border bg-panel-2 text-muted";
    status = "not played";
  }
  const ring = date === current ? " ring-2 ring-text ring-offset-2 ring-offset-panel" : date === today ? " ring-1 ring-accent" : "";
  return (
    <button
      type="button"
      onClick={() => onPick(date)}
      aria-label={`${long}${date === today ? " (today)" : ""}, ${status}`}
      aria-current={date === current ? "date" : undefined}
      data-testid={`day-${date}`}
      className={`${base} ${look}${ring} hover:brightness-110 active:scale-95`}
    >
      {n}
    </button>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-faint">
      <span className="flex items-center gap-1">
        Lower
        {LEGEND.map((e) => (
          <span key={e} className={`h-3 w-3 rounded-sm ${SWATCH[e]}`} aria-hidden="true" />
        ))}
        Higher
      </span>
      <span className="flex items-center gap-1">
        <span className="h-3 w-3 rounded-sm border border-border bg-panel-2" aria-hidden="true" />
        Not played
      </span>
      <span className="flex items-center gap-1">
        <span className="h-3 w-3 rounded-sm border border-dashed border-accent bg-panel-2" aria-hidden="true" />
        In progress
      </span>
    </div>
  );
}

function Stat({ label, value, unit, testId }: { label: string; value: number | string; unit?: string; testId: string }) {
  return (
    <div className="rounded-lg border border-border bg-panel-2 px-3 py-2.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tnum mt-0.5 text-2xl font-bold text-text" data-testid={testId}>
        {value}
        {unit && <span className="ml-1 text-sm font-medium text-muted">{unit}</span>}
      </dd>
    </div>
  );
}
