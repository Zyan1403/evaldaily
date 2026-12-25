import { useEffect, useMemo, useRef, useState } from "react";
import type { DailyPosition, GuessResult } from "@evalio/shared";
import { useMediaQuery } from "../lib/hooks";
import { Board } from "./Board";
import { EvalBar } from "./EvalBar";
import { GuessInput } from "./GuessInput";
import { ChevronLeft, ChevronRight, FlipIcon } from "./Icons";
import { buildLine } from "./LineViewer";
import { RevealPanel } from "./RevealPanel";

interface Props {
  position: DailyPosition;
  engine: string;
  result: GuessResult | null;
  draftCp: number;
  onDraft: (cp: number) => void;
  onSubmit: () => void;
  onNext: () => void;
  nextLabel: string;
  submitting?: boolean;
  submitError?: boolean;
  locked?: boolean;
  review?: boolean;
  /** Review mode: step to the previous/next position without going back to results. */
  round: { label: string; current: number; total: number; score: number };
  reviewNav?: { onPrev: (() => void) | null; onNext: (() => void) | null } | null;
}

export function PositionView(props: Props) {
  const { position, engine, result, draftCp, onDraft, onSubmit, onNext, nextLabel, submitting, submitError, locked, review, reviewNav, round } = props;
  const sideToMove = position.sideToMove === "w" ? "white" : "black";
  const [orientation, setOrientation] = useState<"white" | "black">(sideToMove);
  const [ply, setPly] = useState(0);
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const line = useMemo(() => buildLine(position.fen, result?.pvUci ?? []), [position.fen, result?.pvUci]);
  const maxPly = line.length - 1;
  const step = line[Math.min(ply, maxPly)]!;
  const revealed = !!result;

  // Focus management: when the focused control disappears (Submit → reveal, Next → new position), move focus
  // somewhere useful instead of leaving it on <body>: the Next button after a reveal, the eval bar on a new round.
  const root = useRef<HTMLDivElement>(null);
  const focusLost = () => !document.activeElement || document.activeElement === document.body;
  useEffect(() => {
    if (revealed && !review && focusLost()) root.current?.querySelector<HTMLElement>('[data-testid="next"]')?.focus();
  }, [revealed, review]);
  useEffect(() => {
    if (!revealed && round.current > 1 && focusLost()) root.current?.querySelector<HTMLElement>('[data-testid="eval-bar"]')?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard: Enter submits / advances; ←/→ step through the engine line.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      const inField = t?.tagName === "INPUT" || t?.tagName === "TEXTAREA";
      const onControl = t?.tagName === "BUTTON" || t?.tagName === "A" || t?.getAttribute("role") === "slider";
      if (e.key === "Enter" && !e.repeat && !inField && !onControl) {
        e.preventDefault();
        if (revealed) onNext();
        else onSubmit();
      }
      if (reviewNav && !inField && !e.repeat && (e.key === "[" || e.key === "]")) {
        const go = e.key === "[" ? reviewNav.onPrev : reviewNav.onNext;
        if (go) {
          e.preventDefault();
          go();
        }
      }
      if (revealed && !inField && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        setPly((p) => (e.key === "ArrowLeft" ? Math.max(0, p - 1) : Math.min(maxPly, p + 1)));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [revealed, onNext, onSubmit, maxPly, reviewNav]);

  const navBtn =
    "flex h-12 shrink-0 items-center justify-center gap-1 rounded-lg border border-border bg-panel px-3 text-sm font-semibold text-text/90 transition-colors hover:border-faint disabled:opacity-35 disabled:hover:border-border";
  const actionButton = reviewNav ? (
    <div className="flex w-full gap-1.5 lg:w-auto">
      <button
        type="button"
        onClick={reviewNav.onPrev ?? undefined}
        disabled={!reviewNav.onPrev}
        data-testid="review-prev"
        aria-label="Previous position ([)"
        title="Previous position ( [ )"
        className={navBtn}
      >
        <ChevronLeft />
        <span className="hidden sm:inline">Prev</span>
      </button>
      <button
        type="button"
        onClick={onNext}
        data-testid="next"
        className="h-12 flex-1 rounded-lg bg-accent px-4 text-base font-bold text-accent-ink shadow-[0_6px_24px_-8px_rgba(61,220,132,0.6)] transition hover:bg-accent-strong active:scale-[0.99] lg:flex-none"
      >
        {nextLabel}
      </button>
      <button
        type="button"
        onClick={reviewNav.onNext ?? undefined}
        disabled={!reviewNav.onNext}
        data-testid="review-next"
        aria-label="Next position (])"
        title="Next position ( ] )"
        className={navBtn}
      >
        <span className="hidden sm:inline">Next</span>
        <ChevronRight />
      </button>
    </div>
  ) : revealed ? (
    <button
      type="button"
      onClick={onNext}
      data-testid="next"
      className="h-12 w-full rounded-lg bg-accent px-6 text-base font-bold text-accent-ink shadow-[0_6px_24px_-8px_rgba(61,220,132,0.6)] transition hover:bg-accent-strong active:scale-[0.99] lg:w-auto lg:min-w-40"
    >
      {nextLabel}
    </button>
  ) : (
    <button
      type="button"
      onClick={onSubmit}
      disabled={submitting}
      data-testid="submit"
      className="h-12 w-full rounded-lg bg-accent px-6 text-base font-bold text-accent-ink shadow-[0_6px_24px_-8px_rgba(61,220,132,0.6)] transition hover:bg-accent-strong active:scale-[0.99] disabled:opacity-70 lg:w-auto lg:min-w-40"
    >
      {submitting ? "Checking…" : submitError ? "Retry" : "Submit"}
    </button>
  );

  const errorLine = submitError && !revealed && (
    <p role="alert" className="text-sm text-warn">
      Couldn't reach the server. Your guess is saved; tap Retry.
    </p>
  );

  return (
    // Desktop: bar + board + side panel are centred together as one block.
    <div ref={root} className="mx-auto flex w-full flex-col items-center gap-y-4 px-3 pb-28 lg:flex-row lg:items-stretch lg:justify-center lg:gap-x-10 lg:px-8 lg:pb-8">
      {/* Bar + board + controls */}
      <section className="flex justify-center" aria-label={`Position ${position.slot}`}>
       <div className="flex w-fit flex-col">
        <RoundBar round={round} />
        <div className="flex gap-2 lg:gap-3">
          <div className="w-6 shrink-0 lg:w-8">
            <EvalBar
              valueCp={draftCp}
              onChange={onDraft}
              onSubmit={revealed ? onNext : onSubmit}
              orientation={orientation}
              disabled={locked || revealed}
              reveal={result ? { answerCp: result.answerCp, guessCp: result.guessCp, avgCp: result.avgCp } : null}
              showLabels={isDesktop}
            />
          </div>
          <div className="board-size aspect-square">
            <Board key={position.id} id={position.id} fen={step.fen} orientation={orientation} lastMove={step.lastMove} bestMove={ply === 0 ? (line[1]?.lastMove ?? null) : null} />
          </div>
        </div>

        <div className="mt-3 flex w-full items-center gap-3">
          <GuessInput
            valueCp={result ? result.guessCp : draftCp}
            onChange={onDraft}
            onSubmit={onSubmit}
            disabled={locked || revealed}
          />
          <SideToMove color={position.sideToMove} />
          <button
            type="button"
            onClick={() => setOrientation((o) => (o === "white" ? "black" : "white"))}
            className="ml-auto flex h-9 items-center gap-1.5 rounded-md border border-border bg-panel px-3 text-sm text-muted transition-colors hover:text-text"
            aria-label="Flip board"
            title="Flip board"
          >
            <FlipIcon />
            <span className="hidden sm:inline">Flip</span>
          </button>
        </div>

        {/* Phone-only hint */}
        <div className="mt-3 w-full text-center lg:hidden">
          {!revealed && <p className="text-[13px] text-muted">Drag the bar or type. + is White, − is Black.</p>}
          <p className="mt-0.5 text-[11px] text-faint">
            Evaluated by <span className="font-semibold text-muted">{engine}</span>
          </p>
        </div>
       </div>
      </section>

      {/* Right: blurb or reveal, action at the bottom */}
      <aside className="flex w-full max-w-[560px] flex-col lg:w-[20rem] lg:max-w-none lg:pt-12">
        <div className="flex-1">
          {result ? (
            <RevealPanel
              key={result.positionId}
              result={result}
              fen={position.fen}
              ply={ply}
              maxPly={maxPly}
              onPly={setPly}
              instant={review}
            />
          ) : (
            <div className="hidden pt-6 text-[15px] leading-relaxed text-text/45 lg:block">
              <p>
                Guess how Stockfish rates this position. Drag the bar or type a number.{" "}
                <span className="text-text/60">+</span> favours White, <span className="text-text/60">−</span> Black.
              </p>
              <p className="mt-4 font-bold text-text/75">Evaluated by {engine}</p>
            </div>
          )}
        </div>
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-bg/90 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <div className="mx-auto flex max-w-[560px] flex-col gap-2 lg:max-w-none lg:items-end">
            {errorLine}
            {actionButton}
          </div>
        </div>
      </aside>
    </div>
  );
}

/** "ROUND 2 / 5   SCORE 171", centred over the bar + board. */
function RoundBar({ round }: { round: Props["round"] }) {
  return (
    <div className="tnum flex h-10 items-center justify-center gap-8 pl-8 text-[11px] font-semibold tracking-[0.18em] text-muted uppercase lg:h-12 lg:pl-11">
      <span>
        {round.label} <span className="text-text">{round.current}</span> / {round.total}
      </span>
      <span>
        Score <span className="text-text" data-testid="running-score">{round.score}</span>
      </span>
    </div>
  );
}

function SideToMove({ color }: { color: "w" | "b" }) {
  return (
    <div className="flex items-center gap-2 text-sm text-text/90" data-testid="side-to-move">
      <span
        className={`inline-block h-3 w-3 rounded-full ring-1 ${color === "w" ? "bg-bar-white ring-white/40" : "bg-black ring-white/40"}`}
        aria-hidden
      />
      {color === "w" ? "White" : "Black"} to move
    </div>
  );
}
