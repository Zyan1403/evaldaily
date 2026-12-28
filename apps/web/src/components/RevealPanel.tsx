import { emojiFor, formatEval, formatPawns, type GuessResult } from "@evalio/shared";
import { useCountUp, useMediaQuery } from "../lib/hooks";
import { LineViewer } from "./LineViewer";

interface Props {
  result: GuessResult;
  fen: string;
  ply: number;
  maxPly: number;
  onPly: (ply: number) => void;
  /** Skip the count-up (e.g. reviewing from the results screen). */
  instant?: boolean;
}

export function RevealPanel({ result, fen, ply, maxPly, onPly, instant }: Props) {
  const [shown, done] = useCountUp(result.score, 1000, !instant);
  const off = Math.abs(result.guessCp - result.answerCp);
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const hasLine = result.pvSan.length > 0;
  const avgNote = result.avgCp === null ? "Not enough guesses yet for an average" : `Average of ${result.avgCount} guesses`;

  // Phones: numbers stacked on the left, engine line on the right, so both fit above the Next button.
  const compact = (
    <>
      <div className={`grid gap-2 ${hasLine ? "grid-cols-[minmax(0,1fr)_auto]" : ""}`}>
        <div className="@container flex flex-col rounded-lg border border-border bg-panel/70 p-2.5">
          <div className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">Score</div>
          <div className="flex items-baseline gap-2">
            <span className="tnum text-4xl leading-none font-bold @min-[10rem]:text-5xl" data-testid="score" aria-live="polite">
              {shown}
            </span>
            <span className="tnum hidden text-sm text-muted @min-[11.5rem]:inline">/100</span>
            <span
              className={`ml-auto text-2xl leading-none @min-[10rem]:text-3xl ${done ? "animate-pop" : "opacity-0"}`}
              aria-label={done ? `rating ${emojiFor(result.score)}` : undefined}
            >
              {emojiFor(result.score)}
            </span>
          </div>
          <dl className="mt-auto pt-2">
            <Row swatch={<span className="block h-[4px] w-4 bg-accent" />} label="SF" value={formatEval(result.answerCp)} color="text-accent" testId="answer" />
            <Row swatch={<span className="block h-[7px] w-4 rounded-[2px] border-2 border-accent" />} label="You" value={formatEval(result.guessCp)} />
            <Row
              swatch={<span className="block h-[2px] w-4 bg-[#6b7686]" />}
              label="Avg"
              value={result.avgCp !== null ? formatEval(result.avgCp) : "–"}
              color="text-muted"
            />
            <Row swatch={null} label="Off by" value={formatPawns(off)} />
          </dl>
        </div>
        {hasLine && <LineViewer stacked fen={fen} pvSan={result.pvSan} ply={ply} maxPly={maxPly} onPly={onPly} />}
      </div>
      <p className="-mt-2 text-xs text-faint">{avgNote}</p>
    </>
  );

  const wide = (
    <>
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">Score</div>
          <div className="flex items-baseline gap-2">
            <span className="tnum text-5xl leading-none font-bold" data-testid="score" aria-live="polite">
              {shown}
            </span>
            <span className="tnum text-sm text-muted">/100</span>
            <span
              className={`ml-1 text-3xl leading-none ${done ? "animate-pop" : "opacity-0"}`}
              aria-label={done ? `rating ${emojiFor(result.score)}` : undefined}
            >
              {emojiFor(result.score)}
            </span>
          </div>
        </div>
        <div className="text-right">
          <div className="flex items-center justify-end gap-1.5 text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
            <span className="block h-[4px] w-4 bg-accent" aria-hidden />
            SF
          </div>
          <div className="tnum text-3xl leading-none font-bold text-accent" data-testid="answer">
            {formatEval(result.answerCp)}
          </div>
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-2 text-sm">
        <Stat swatch={<span className="block h-[7px] w-4 rounded-[2px] border-2 border-accent" />} label="You" value={formatEval(result.guessCp)} />
        <Stat
          swatch={<span className="block h-[2px] w-4 bg-[#6b7686]" />}
          label="Avg"
          value={result.avgCp !== null ? formatEval(result.avgCp) : "–"}
          muted
        />
        <Stat swatch={null} label="Off by" value={formatPawns(off)} />
      </dl>
      <p className="-mt-2 text-xs text-faint">{avgNote}</p>

      {hasLine && <LineViewer fen={fen} pvSan={result.pvSan} ply={ply} maxPly={maxPly} onPly={onPly} />}
    </>
  );

  return (
    <div className="flex flex-col gap-4 animate-fade-up" data-testid="reveal">
      {isDesktop ? wide : compact}

      {result.sourceGame && (
        <p className="text-xs text-faint">
          From a{" "}
          <a href={result.sourceGame.url} target="_blank" rel="noreferrer" className="underline decoration-faint underline-offset-2 hover:text-muted">
            Lichess game
          </a>
          {result.sourceGame.whiteElo && result.sourceGame.blackElo && (
            <span className="tnum">
              {" "}
              · {result.sourceGame.whiteElo} vs {result.sourceGame.blackElo}
            </span>
          )}
        </p>
      )}
      <span className="sr-only" aria-live="polite">
        {`Stockfish says ${formatEval(result.answerCp)}. You guessed ${formatEval(result.guessCp)}. Score ${result.score} out of 100.`}
      </span>
    </div>
  );
}

function Stat(props: { swatch: React.ReactNode; label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className="rounded-md border border-border bg-panel/70 px-2 py-1.5">
      <dt className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.12em] text-muted uppercase">
        {props.swatch}
        {props.label}
      </dt>
      <dd className={`tnum mt-0.5 font-semibold ${props.strong ? "text-accent" : props.muted ? "text-muted" : "text-text"}`}>
        {props.value}
      </dd>
    </div>
  );
}

/** One label/value line in the phone layout. */
function Row(props: { swatch: React.ReactNode; label: string; value: string; color?: string; testId?: string }) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-border py-1">
      <dt className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.1em] whitespace-nowrap text-muted uppercase">
        {props.swatch}
        {props.label}
      </dt>
      <dd className={`tnum text-[15px] font-semibold ${props.color ?? "text-text"}`} data-testid={props.testId}>
        {props.value}
      </dd>
    </div>
  );
}
