import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Chessboard } from "react-chessboard";
import { describePosition } from "../lib/describe";
import { usePrefersReducedMotion } from "../lib/hooks";

interface Props {
  id: string;
  fen: string;
  orientation: "white" | "black";
  lastMove?: { from: string; to: string } | null;
  /** The engine's best move, drawn as a green arrow. */
  bestMove?: { from: string; to: string } | null;
}

const LIGHT = "#cdd5c8";
const DARK = "#6a8a6c";

const HIGHLIGHT: CSSProperties = { boxShadow: "inset 0 0 0 100px rgba(235, 97, 80, 0.55)" };
const LAST_MOVE: CSSProperties = { boxShadow: "inset 0 0 0 100px rgba(61, 220, 132, 0.32)" };

/**
 * Static board. Right-drag draws arrows (built in), right-click highlights squares,
 * left-click clears both. Remount with a new `key` to clear on position change.
 */
export function Board({ id, fen, orientation, lastMove, bestMove }: Props) {
  const [highlights, setHighlights] = useState<Set<string>>(() => new Set());
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLDivElement>(null);

  // The library renders every piece as a focusable "draggable" button even with dragging off, which puts
  // 32 unnamed tab stops before the eval bar. The board is presented as one image with a text description.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const strip = () => {
      for (const d of el.querySelectorAll('[aria-roledescription="draggable"]')) {
        for (const a of ["role", "tabindex", "aria-disabled", "aria-roledescription", "aria-describedby", "aria-pressed"]) d.removeAttribute(a);
      }
    };
    strip();
    const mo = new MutationObserver(strip);
    mo.observe(el, { subtree: true, childList: true });
    return () => mo.disconnect();
  }, []);

  const squareStyles = useMemo(() => {
    const s: Record<string, CSSProperties> = {};
    if (lastMove) {
      s[lastMove.from] = LAST_MOVE;
      s[lastMove.to] = LAST_MOVE;
    }
    for (const sq of highlights) s[sq] = HIGHLIGHT;
    return s;
  }, [highlights, lastMove]);

  return (
    <div
      ref={ref}
      role="img"
      aria-label={describePosition(fen)}
      className="h-full w-full overflow-hidden rounded-[5px] ring-1 ring-border"
      onContextMenu={(e) => e.preventDefault()}
      data-testid="board"
    >
      <Chessboard
        options={{
          id: `board-${id}`,
          position: fen,
          boardOrientation: orientation,
          allowDragging: false,
          allowDrawingArrows: true,
          showAnimations: !reduced,
          animationDurationInMs: 180,
          lightSquareStyle: { backgroundColor: LIGHT },
          darkSquareStyle: { backgroundColor: DARK },
          lightSquareNotationStyle: { color: DARK, fontWeight: 600 },
          darkSquareNotationStyle: { color: LIGHT, fontWeight: 600 },
          alphaNotationStyle: { fontSize: "clamp(8px, 1.6vmin, 12px)", position: "absolute", bottom: 1, right: 3, userSelect: "none" },
          numericNotationStyle: { fontSize: "clamp(8px, 1.6vmin, 12px)", position: "absolute", top: 1, left: 3, userSelect: "none" },
          arrowOptions: {
            colors: {
              default: "#3ddc84",
              shift: "#eb6150",
              ctrl: "#4aa3ff",
              alt: "#f5b84b",
              meta: "#4aa3ff",
            },
            color: "#3ddc84",
            secondaryColor: "#eb6150",
            tertiaryColor: "#4aa3ff",
            arrowLengthReducerDenominator: 8,
            sameTargetArrowLengthReducerDenominator: 4,
            arrowWidthDenominator: 5,
            activeArrowWidthMultiplier: 0.9,
            opacity: 0.75,
            activeOpacity: 0.5,
            arrowStartOffset: 0,
          },
          squareStyles,
          arrows: bestMove ? [{ startSquare: bestMove.from, endSquare: bestMove.to, color: "#3ddc84" }] : [],
          onSquareRightClick: ({ square }) =>
            setHighlights((h) => {
              const n = new Set(h);
              if (n.has(square)) n.delete(square);
              else n.add(square);
              return n;
            }),
          onSquareClick: () => setHighlights((h) => (h.size ? new Set() : h)),
        }}
      />
    </div>
  );
}
