import { Chess } from "chess.js";
import { ChevronLeft, ChevronRight, ResetIcon } from "./Icons";

export interface LineStep {
  fen: string;
  lastMove: { from: string; to: string } | null;
}

/** Replays a UCI line from a FEN. Index 0 is the puzzle position. */
export function buildLine(fen: string, pvUci: string[]): LineStep[] {
  const steps: LineStep[] = [{ fen, lastMove: null }];
  const game = new Chess(fen);
  for (const uci of pvUci) {
    try {
      const m = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      steps.push({ fen: game.fen(), lastMove: { from: m.from, to: m.to } });
    } catch {
      break;
    }
  }
  return steps;
}

interface Props {
  fen: string;
  pvSan: string[];
  ply: number;
  maxPly: number;
  onPly: (ply: number) => void;
  /** Phone layout: one move pair per row, step buttons underneath. */
  stacked?: boolean;
}

export function LineViewer({ fen, pvSan, ply, maxPly, onPly, stacked }: Props) {
  const parts = fen.split(" ");
  const whiteFirst = parts[1] !== "b";
  const startMove = Number(parts[5] ?? 1) || 1;
  const sans = pvSan.slice(0, maxPly);

  const buttons = (
    <>
      <IconBtn stretch={stacked} label="Reset to puzzle position" onClick={() => onPly(0)} disabled={ply === 0}>
        <ResetIcon />
      </IconBtn>
      <IconBtn stretch={stacked} label="Previous move (←)" onClick={() => onPly(Math.max(0, ply - 1))} disabled={ply === 0}>
        <ChevronLeft />
      </IconBtn>
      <IconBtn stretch={stacked} label="Next move (→)" onClick={() => onPly(Math.min(maxPly, ply + 1))} disabled={ply >= maxPly}>
        <ChevronRight />
      </IconBtn>
    </>
  );
  const move = (i: number) => {
    const active = ply === i + 1;
    return (
      <button
        type="button"
        onClick={() => onPly(i + 1)}
        aria-current={active ? "step" : undefined}
        className={`rounded transition-colors ${stacked ? "px-0.5 text-left min-[360px]:px-1" : "px-1"} ${
          active ? "bg-accent text-accent-ink" : "text-text/90 hover:bg-panel-2"
        }`}
      >
        {sans[i]}
      </button>
    );
  };
  const box = "rounded-lg border border-accent/30 bg-panel/70 shadow-[0_0_22px_-6px_rgba(61,220,132,0.28)]";
  const title = <span className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">Engine line</span>;

  if (stacked) {
    // Half-moves counted from White's move in the first row, so a line starting with Black leaves that cell as "…".
    const offset = whiteFirst ? 0 : 1;
    const rows = Array.from({ length: Math.ceil((sans.length + offset) / 2) }, (_, r) => r * 2 - offset);
    return (
      <div className={`${box} flex min-w-36 flex-col p-2.5`}>
        {title}
        <ol
          className="tnum mt-1 mb-2 grid grid-cols-[auto_1fr_1fr] gap-x-0.5 font-mono text-xs leading-6 min-[360px]:gap-x-1 min-[360px]:text-[13px]"
          aria-label="Engine line moves"
        >
          {rows.map((i, r) => (
            <li key={i} className="col-span-3 grid grid-cols-subgrid">
              <span className="text-faint">{startMove + r}.</span>
              {i < 0 ? <span className="px-1 text-faint">…</span> : move(i)}
              {i + 1 < sans.length && move(i + 1)}
            </li>
          ))}
        </ol>
        <div className="mt-auto grid grid-cols-3 gap-1">{buttons}</div>
      </div>
    );
  }

  return (
    <div className={`${box} p-3`}>
      <div className="mb-2 flex items-center justify-between">
        {title}
        <div className="flex gap-1">{buttons}</div>
      </div>
      <ol className="tnum flex flex-wrap gap-x-1 gap-y-0.5 font-mono text-[13px] leading-6" aria-label="Engine line moves">
        {sans.map((_, i) => {
          const isWhite = whiteFirst ? i % 2 === 0 : i % 2 === 1;
          const moveNo = startMove + Math.floor((i + (whiteFirst ? 0 : 1)) / 2);
          const prefix = isWhite ? `${moveNo}.` : i === 0 ? `${moveNo}…` : "";
          return (
            <li key={i} className="flex items-baseline">
              {prefix && <span className="mr-0.5 text-faint">{prefix}</span>}
              {move(i)}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function IconBtn(props: { label: string; onClick: () => void; disabled?: boolean; stretch?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      disabled={props.disabled}
      className={`grid place-items-center rounded-md border border-border bg-panel-2 text-xs text-text/90 transition-colors hover:border-faint disabled:opacity-35 ${
        props.stretch ? "h-8 w-full" : "h-7 w-8"
      }`}
    >
      {props.children}
    </button>
  );
}
