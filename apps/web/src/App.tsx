import { useCallback, useEffect, useRef, useState } from "react";
import { isIsoDate, localDate, msUntilLocalMidnight } from "@evalio/shared";
import { Header } from "./components/Header";
import { Menu } from "./components/Menu";
import { PositionView } from "./components/PositionView";
import { Results } from "./components/Results";
import { LaunchCountdown, LoadingSkeleton, Message, Toast } from "./components/States";
import { useGame } from "./state/game";

const DEV_TOOLS = import.meta.env.DEV || import.meta.env.VITE_API_MODE === "mock";

function initialDate(): string {
  if (DEV_TOOLS) {
    const d = new URLSearchParams(location.search).get("date");
    if (d && isIsoDate(d)) return d;
  }
  return localDate();
}

export function App() {
  const g = useGame();
  const [menuOpen, setMenuOpen] = useState(false);
  const [date, setDate] = useState(initialDate);
  const [animateResults, setAnimateResults] = useState(true);

  useEffect(() => {
    void g.load(date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  // Roll over to the new puzzle at local midnight (unless mid-game or using a dev date).
  useEffect(() => {
    const t = setTimeout(() => {
      const s = useGame.getState();
      const overridden = DEV_TOOLS && new URLSearchParams(location.search).has("date");
      if (overridden) return;
      if (s.view === "results" || s.record.results.length === 0) setDate(localDate());
    }, msUntilLocalMidnight() + 500);
    return () => clearTimeout(t);
  }, [date]);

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
      <Message title="No puzzle today" body="Check back soon.">
        <LaunchCountdown onLaunch={() => setDate(localDate())} />
      </Message>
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
        animate={animateResults}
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
      <Header number={daily?.number ?? null} onMenu={() => setMenuOpen(true)} />
      <main className="flex-1">{body}</main>
      <Menu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        engine={daily?.engine ?? null}
        dev={
          DEV_TOOLS
            ? {
                date,
                onDate: (d) => {
                  if (!isIsoDate(d)) return;
                  const url = new URL(location.href);
                  url.searchParams.set("date", d);
                  history.replaceState(null, "", url);
                  setAnimateResults(true);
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
      <Toast toast={g.toast} onDone={clearToast} />
    </div>
  );
}
