import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { barFromCp, cpFromBar, cpFromP, formatEval, normalizeGuessCp, site } from "@evalio/shared";

export interface RevealMarkers {
  answerCp: number;
  guessCp: number;
  avgCp: number | null;
}

interface Props {
  valueCp: number;
  onChange?: (cp: number) => void;
  onSubmit?: () => void;
  /** Which colour is at the bottom of the board. */
  orientation: "white" | "black";
  disabled?: boolean;
  reveal?: RevealMarkers | null;
  /** Show marker labels beside the bar (desktop). */
  showLabels?: boolean;
  className?: string;
}

const LIMIT_PAWNS = Math.abs(cpFromP(site.bar.maxP) / 100);

/** Vertical position (0 = top, 1 = bottom) of a value on the bar. */
function yOf(cp: number, orientation: "white" | "black"): number {
  const p = barFromCp(cp);
  return orientation === "white" ? 1 - p : p;
}

function describe(cp: number): string {
  const v = formatEval(cp);
  if (cp === 0) return `${v}, equal`;
  return `${v}, ${cp > 0 ? "White" : "Black"} better`;
}

type Label = { key: string; y: number; text: string; cls: string };

/** Push overlapping labels apart (pixel space), keeping them inside the bar. */
function layoutLabels(labels: Label[], height: number, minGap = 20): (Label & { px: number })[] {
  const sorted = labels.map((l) => ({ ...l, px: l.y * height })).sort((a, b) => a.px - b.px);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const cur = sorted[i]!;
    if (cur.px - prev.px < minGap) cur.px = prev.px + minGap;
  }
  const overflow = (sorted.at(-1)?.px ?? 0) - (height - 8);
  if (overflow > 0) for (const l of sorted) l.px -= overflow;
  for (let i = 0; i < sorted.length; i++) sorted[i]!.px = Math.max(8 + i * minGap, sorted[i]!.px);
  return sorted;
}

export function EvalBar({ valueCp, onChange, onSubmit, orientation, disabled, reveal, showLabels, className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    setHeight(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  const interactive = !disabled && !reveal && !!onChange;
  const fillCp = reveal ? reveal.answerCp : valueCp;
  const whiteShare = barFromCp(fillCp) * 100;

  function setFromPointer(e: PointerEvent) {
    const el = ref.current;
    if (!el || !onChange) return;
    const rect = el.getBoundingClientRect();
    const rel = (e.clientY - rect.top) / rect.height;
    const p = orientation === "white" ? 1 - rel : rel;
    onChange(cpFromBar(p));
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!interactive || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    ref.current?.focus({ preventScroll: true });
    ref.current?.setPointerCapture?.(e.pointerId);
    dragging.current = true;
    setFromPointer(e);
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (dragging.current) setFromPointer(e);
  }
  function endDrag(e: PointerEvent<HTMLDivElement>) {
    dragging.current = false;
    ref.current?.releasePointerCapture?.(e.pointerId);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      onSubmit?.();
      return;
    }
    if (!interactive) return;
    const step = e.shiftKey ? 100 : 10;
    let next: number | null = null;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") next = valueCp + step;
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") next = valueCp - step;
    else if (e.key === "PageUp") next = valueCp + 100;
    else if (e.key === "PageDown") next = valueCp - 100;
    else if (e.key === "Home") next = 0;
    if (next !== null) {
      e.preventDefault();
      onChange?.(normalizeGuessCp(next));
    }
  }

  // White fills from White's side of the board.
  const fillStyle =
    orientation === "white" ? { bottom: 0, height: `${whiteShare}%` } : { top: 0, height: `${whiteShare}%` };

  const labels: Label[] = reveal
    ? [
        { key: "sf", y: yOf(reveal.answerCp, orientation), text: `SF ${formatEval(reveal.answerCp)}`, cls: "text-accent font-bold" },
        { key: "you", y: yOf(reveal.guessCp, orientation), text: `You ${formatEval(reveal.guessCp)}`, cls: "text-text" },
        ...(reveal.avgCp !== null
          ? [{ key: "avg", y: yOf(reveal.avgCp, orientation), text: `avg ${formatEval(reveal.avgCp)}`, cls: "text-muted/80 font-normal" }]
          : []),
      ]
    : [];

  return (
    <div className={`relative h-full ${className}`}>
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label="Your evaluation guess (White's point of view, in pawns)"
        aria-orientation="vertical"
        aria-valuemin={-LIMIT_PAWNS}
        aria-valuemax={LIMIT_PAWNS}
        aria-valuenow={Math.round(fillCp / 10) / 10}
        aria-valuetext={describe(reveal ? reveal.guessCp : valueCp)}
        aria-disabled={!interactive}
        data-testid="eval-bar"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        className={`relative h-full w-full overflow-hidden rounded-[5px] bg-bar-black ring-1 ring-border select-none ${
          interactive ? "cursor-ns-resize" : ""
        }`}
        style={{ touchAction: "none" }}
      >
        <div
          className="absolute inset-x-0 bg-bar-white"
          style={{
            ...fillStyle,
            transition: reveal ? "height 750ms cubic-bezier(0.22, 1, 0.36, 1)" : dragging.current ? "none" : "height 90ms ease-out",
          }}
        />
        {/* midline */}
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#7d8796]/50" />

        {!reveal && (
          <div
            className="pointer-events-none absolute inset-x-0 -translate-y-1/2"
            style={{ top: `${yOf(valueCp, orientation) * 100}%`, transition: dragging.current ? "none" : "top 90ms ease-out" }}
          >
            <div className="mx-[2px] h-[8px] rounded-[2px] bg-accent shadow-[0_0_0_1.5px_rgba(4,20,11,0.85)]" />
          </div>
        )}

        {reveal && (
          <>
            {reveal.avgCp !== null && (
              <div
                data-testid="marker-avg"
                className="pointer-events-none absolute inset-x-0 h-[2px] -translate-y-1/2 bg-[#6b7686] opacity-90 animate-fade-up"
                style={{ top: `${yOf(reveal.avgCp, orientation) * 100}%`, animationDelay: "900ms" }}
              />
            )}
            <div
              data-testid="marker-guess"
              className="pointer-events-none absolute inset-x-[2px] h-[7px] -translate-y-1/2 rounded-[2px] border-2 border-accent bg-transparent mix-blend-normal"
              style={{ top: `${yOf(reveal.guessCp, orientation) * 100}%` }}
            />
            <div
              data-testid="marker-answer"
              className="pointer-events-none absolute inset-x-0 h-[4px] -translate-y-1/2 bg-accent shadow-[0_0_8px_rgba(61,220,132,0.6)] animate-fade-up"
              style={{ top: `${yOf(reveal.answerCp, orientation) * 100}%`, animationDelay: "550ms" }}
            />
          </>
        )}
      </div>

      {showLabels && reveal && height > 0 && (
        <div className="pointer-events-none absolute top-0 right-full mr-2 h-full w-24">
          {layoutLabels(labels, height).map((l, i) => (
            <div
              key={l.key}
              className={`tnum absolute right-0 -translate-y-1/2 text-xs font-semibold whitespace-nowrap animate-fade-up ${l.cls}`}
              style={{ top: l.px, animationDelay: `${400 + i * 150}ms` }}
            >
              {l.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
