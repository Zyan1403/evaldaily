import { emojiFor, formatCountdown, formatEval, msUntilLocalMidnight, shareText, type GuessResult } from "@evalio/shared";
import { useCountUp, useNow } from "../lib/hooks";
import { useEffect, useRef } from "react";
import { ChevronRight, CopyIcon, ShareIcon } from "./Icons";

interface Props {
  number: number;
  results: GuessResult[];
  total: number;
  percentile: number | null;
  players: number | null;
  onOpen: (i: number) => void;
  onShared: (msg: string) => void;
  /** Open the archive side panel. */
  onArchive: () => void;
  animate: boolean;
  /** Set when this day ended while the player was finishing it, or for an archive day: offer today's puzzle instead of a countdown. */
  onNewDay?: (() => void) | null;
  /** Played from the archive: ranked against the day's live players without counting. */
  archive?: boolean;
}

export function Results({ number, results, total, percentile, players, onOpen, onShared, onArchive, animate, onNewDay, archive = false }: Props) {
  // Arriving from "See results" (the button is gone): put focus on this screen so Tab continues from here.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, []);
  const [shown, done] = useCountUp(total, 1200, animate);
  const now = useNow(1000);
  const left = msUntilLocalMidnight(now);
  const scores = results.map((r) => r.score);
  const max = results.length * 100;

  /** The system share sheet where there is one; otherwise (or if it fails) the clipboard. */
  async function share() {
    const text = shareText(number, scores);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
      }
    }
    await copy();
  }

  async function copy() {
    const text = shareText(number, scores);
    try {
      await navigator.clipboard.writeText(text);
      onShared("Copied!");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      onShared(ok ? "Copied!" : "Couldn't copy. Try again");
    }
  }

  return (
    <div
      ref={root}
      tabIndex={-1}
      aria-label={`Results for #${number}`}
      className="mx-auto flex w-full max-w-lg flex-col items-center px-4 pb-16 outline-none animate-fade-up"
      data-testid="results"
    >
      <div className="mt-4 text-[11px] font-semibold tracking-[0.18em] text-muted uppercase">{archive ? `Puzzle #${number}` : "Today's score"}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="tnum text-7xl leading-none font-bold" data-testid="total">
          {shown}
        </span>
        <span className="tnum text-xl text-muted">/{max}</span>
      </div>
      <div className={`mt-4 text-3xl tracking-[0.15em] ${done ? "animate-pop" : "opacity-0"}`} aria-label="Score grid">
        {scores.map(emojiFor).join("")}
      </div>
      <p className="mt-3 min-h-6 text-[15px] text-muted" data-testid="percentile">
        {archive ? (
          percentile !== null ? (
            <>
              You'd have beaten <span className="tnum font-semibold text-text">{percentile}%</span> of players on the day
            </>
          ) : (
            "Archive play: not counted in the day's stats"
          )
        ) : players === 1 ? (
          <span className="font-semibold text-text">First to finish today!</span>
        ) : percentile !== null ? (
          <>
            You beat <span className="tnum font-semibold text-text">{percentile}%</span> of players today
          </>
        ) : (
          " "
        )}
      </p>

      <ol className="mt-6 w-full divide-y divide-border overflow-hidden rounded-xl border border-border bg-panel/80">
        {results.map((r, i) => (
          <li key={r.positionId}>
            <button
              type="button"
              onClick={() => onOpen(i)}
              className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-panel-2"
            >
              {/* The accessible name is the visible text plus a few sr-only words (voice control needs the match). */}
              <span className="tnum w-5 text-sm text-faint">
                <span aria-hidden="true">{i + 1}</span>
                <span className="sr-only">Position {i + 1}:</span>
              </span>
              <span className="text-xl" aria-hidden="true">
                {emojiFor(r.score)}
              </span>
              <span className="tnum flex-1 text-sm text-muted">
                You <span className="font-semibold text-text">{formatEval(r.guessCp)}</span>
                <span className="mx-2 text-faint" aria-hidden="true">
                  ·
                </span>
                <span className="sr-only">,</span> SF <span className="font-semibold text-accent">{formatEval(r.answerCp)}</span>
              </span>
              <span className="tnum w-8 text-right font-bold">
                <span className="sr-only">, score</span>{" "}
                {r.score}
              </span>
              <ChevronRight className="text-faint transition-transform group-hover:translate-x-0.5" />
            </button>
          </li>
        ))}
      </ol>

      <div className="mt-6 flex w-full gap-3">
        <button
          type="button"
          onClick={copy}
          data-testid="copy"
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-accent text-base font-bold text-accent-ink shadow-[0_6px_24px_-8px_rgba(61,220,132,0.6)] transition hover:bg-accent-strong active:scale-[0.99]"
        >
          <CopyIcon />
          Copy result
        </button>
        <button
          type="button"
          onClick={share}
          data-testid="share"
          className="flex h-12 items-center justify-center gap-2 rounded-lg border border-border bg-panel px-5 text-base font-semibold transition hover:bg-panel-2 active:scale-[0.99]"
        >
          <ShareIcon />
          Share
        </button>
      </div>
      <p className="mt-3 text-sm text-muted">
        or check out the{" "}
        <button
          type="button"
          onClick={onArchive}
          data-testid="results-archive"
          className="font-semibold text-accent underline underline-offset-2 hover:text-accent-strong"
        >
          Archive
        </button>
      </p>

      {onNewDay ? (
        <button
          type="button"
          onClick={onNewDay}
          data-testid="new-day"
          className="mt-8 h-11 rounded-lg border border-border bg-panel px-6 font-semibold hover:bg-panel-2"
        >
          Play today's puzzle
        </button>
      ) : (
        <div className="mt-8 text-center">
          <div className="text-[11px] font-semibold tracking-[0.18em] text-muted uppercase">Next puzzle in</div>
          <div className="tnum mt-1 text-2xl font-semibold" data-testid="countdown">
            {formatCountdown(left)}
          </div>
        </div>
      )}
    </div>
  );
}
