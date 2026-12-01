import { useCallback, useEffect, useRef, useState } from "react";
import { isIsoDate, localDate, msUntilLocalMidnight, site } from "@evalio/shared";
import { Header } from "./components/Header";
import { Help } from "./components/Help";
import { Sidebar } from "./components/Sidebar";
import { PositionView } from "./components/PositionView";
import { Results } from "./components/Results";
import { LaunchCountdown, LoadingSkeleton, Message, Toast } from "./components/States";
import { useGame } from "./state/game";

const DEV_TOOLS = import.meta.env.DEV || import.meta.env.VITE_API_MODE === "mock";

/** The player's today: their local date, or the dev `?date=` override. */
function readToday(): string {
  if (DEV_TOOLS) {
    const d = new URLSearchParams(location.search).get("date");
    if (d && isIsoDate(d)) return d;
  }
  return localDate();
}

interface Day {
  date: string;
  /** A past day opened from the archive (`?day=`). */
  archive: boolean;
}

function readDay(today: string): Day {
  const d = new URLSearchParams(location.search).get("day");
  if (d && isIsoDate(d) && d >= site.launchDate && d < today) return { date: d, archive: true };
  return { date: today, archive: false };
}

export function App() {
  const g = useGame();
  const [panel, setPanel] = useState<"help" | "archive" | null>(null);
  const [today, setToday] = useState(readToday);
  const [day, setDay] = useState(() => readDay(readToday()));
  const date = day.date;
  const setDate = (d: string) => setDay({ date: d, archive: false });
  const [animateResults, setAnimateResults] = useState(true);

  useEffect(() => {
    void g.load(day.date, day.archive);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day.date, day.archive]);

  /** Open a day from the archive calendar (today, or a past day). */
  const go = useCallback(
    (d: string) => {
      const url = new URL(location.href);
      if (d >= today) url.searchParams.delete("day");
      else url.searchParams.set("day", d);
      if (url.href !== location.href) history.pushState(null, "", url);
      setAnimateResults(true);
      setDay(d >= today ? { date: today, archive: false } : { date: d, archive: true });
    },
    [today],
  );

  // Back/forward between archive days.
  useEffect(() => {
    const onPop = () => {
      const t = readToday();
      setToday(t);
      setDay(readDay(t));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Roll over to the new puzzle once the local date changes (unless mid-game or using a dev date).
  // Timers don't run while a laptop sleeps or a phone tab is frozen, so also check whenever the page
  // becomes visible again and every 30 s; that also catches finishing yesterday's game after midnight.
  const [staleDay, setStaleDay] = useState(false);
  useEffect(() => {
    setStaleDay(false);
    let keep = false; // was mid-game when the date changed: let them finish (and share) this day
    const check = () => {
      const overridden = DEV_TOOLS && new URLSearchParams(location.search).has("date");
      if (overridden) return;
      setToday(localDate());
      // An archive day stays put: the player chose it.
      if (keep || day.archive || localDate() === date) return;
      const s = useGame.getState();
      if (s.status !== "ready" || s.view === "results" || s.record.results.length === 0) setDate(localDate());
      else {
        keep = true;
        setStaleDay(true);
      }
    };
    const t = setTimeout(check, msUntilLocalMidnight() + 500);
    const iv = setInterval(check, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
    };
  }, [date, day.archive]);

  // A failed guess retries on its own with backoff (2 s, 4 s, … 30 s) while the player can also tap Retry.
  const retries = useRef(0);
  useEffect(() => {
    if (!g.record.pending) retries.current = 0; // confirmed: start the backoff afresh next time
  }, [g.record.pending]);
  useEffect(() => {
    if (!g.submitError) return;
    const delay = Math.min(30_000, 2000 * 2 ** retries.current++);
    const t = setTimeout(() => {
      if (useGame.getState().submitError) void useGame.getState().submit();
    }, delay);
    return () => clearTimeout(t);
  }, [g.submitError]);

  // Retry a pending guess when the connection comes back.
  useEffect(() => {
    const on = () => {
      if (useGame.getState().submitError) void useGame.getState().submit();
    };
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, []);

  const clearToast = useCallback(() => useGame.setState({ toast: null }), []);
  const closePanel = useCallback(() => setPanel(null), []);
  const submit = useCallback(() => void useGame.getState().submit(), []);
  const next = useCallback(() => useGame.getState().next(), []);
  const closeReview = useCallback(() => useGame.getState().closeReview(), []);

  const { daily, record, status, view, reviewIndex } = g;
  const total = daily?.positions.length ?? 5;
  const runningScore = record.results.reduce((a, r) => a + r.score, 0);

  let body: React.ReactNode;
  
  if (status === "loading") body = <LoadingSkeleton />;
  else if (status === "error")
    body = (
      <Message
        title="Can't reach the server"
        body="Check your connection and try again."
        action={{ label: "Retry", onClick: () => void g.load(date) }}
      />
    );
  else if (status === "missing" || !daily)
    body = (
      day.archive ? (
        <Message title="No puzzle for this day" body="Pick another day from the archive." action={{ label: "Play today's puzzle", onClick: () => go(today) }} />
      ) : (
        <Message title="No puzzle today" body="Check back soon.">
          <LaunchCountdown onLaunch={() => setDate(localDate())} />
        </Message>
      )
    );
  else if (reviewIndex !== null) {
    const pos = daily.positions[reviewIndex]!;
    const result = record.results.find((r) => r.positionId === pos.id) ?? null;
    body = (
      <PositionView
        key={`review-${pos.id}`}
        position={pos}
        engine={daily.engine}
        result={result}
        draftCp={result?.guessCp ?? 0}
        onDraft={() => {}}
        onSubmit={() => {}}
        onNext={closeReview}
        nextLabel="Back to results"
        locked
        review
        round={{ label: "Review", current: reviewIndex + 1, total, score: runningScore }}
        reviewNav={{
          onPrev: reviewIndex > 0 ? () => g.openReview(reviewIndex - 1) : null,
          onNext: reviewIndex < record.results.length - 1 ? () => g.openReview(reviewIndex + 1) : null,
        }}
      />
    );
  } else if (view === "results") {
    body = (
      <Results
        number={daily.number}
        results={record.results}
        total={record.dailyTotal ?? runningScore}
        percentile={record.percentile}
        players={record.players}
        onOpen={(i) => {
          setAnimateResults(false);
          g.openReview(i);
        }}
        onShared={(m) => g.showToast(m)}
        onArchive={() => setPanel("archive")}
        animate={animateResults}
        archive={day.archive}
        onNewDay={
          day.archive
            ? () => go(today)
            : staleDay
              ? () => {
                  setAnimateResults(true);
                  setDate(localDate());
                }
              : null
        }
      />
    );
  } else {
    const pos = daily.positions[record.cursor]!;
    const result = record.results.find((r) => r.positionId === pos.id) ?? null;
    const pendingCp = record.pending?.positionId === pos.id ? record.pending.guessCp : null;
    body = (
      <PositionView
        key={pos.id}
        position={pos}
        engine={daily.engine}
        result={result}
        draftCp={pendingCp ?? g.drafts[pos.id] ?? 0}
        onDraft={(cp) => g.setDraft(pos.id, cp)}
        onSubmit={submit}
        onNext={next}
        nextLabel={record.cursor >= total - 1 ? "See results" : "Next"}
        round={{ label: "Round", current: record.cursor + 1, total, score: runningScore }}
        submitting={g.submitting}
        submitError={g.submitError}
        locked={pendingCp !== null}
      />
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <Header
        number={daily?.number ?? null}
        archive={day.archive}
        onArchive={() => setPanel("archive")}
        onHelp={() => setPanel("help")}
      />
      <main className="flex-1">{body}</main>
      {panel === "archive" && (
        <Sidebar
          today={today}
          current={date}
          onPick={(d) => {
            setPanel(null);
            go(d);
          }}
          onClose={closePanel}
        />
      )}
      {panel === "help" && (
        <Help
          onClose={closePanel}
          engine={daily?.engine ?? null}
          dev={
            DEV_TOOLS
              ? {
                  date: today,
                  onDate: (d) => {
                    if (!isIsoDate(d)) return;
                    const url = new URL(location.href);
                    url.searchParams.set("date", d);
                    url.searchParams.delete("day");
                    history.replaceState(null, "", url);
                    setAnimateResults(true);
                    setToday(d);
                    setDate(d);
                  },
                  onReset: () => {
                    setAnimateResults(true);
                    void g.resetDay();
                  },
                }
              : null
          }
        />
      )}
      <Toast toast={g.toast} onDone={clearToast} />
    </div>
  );
}
