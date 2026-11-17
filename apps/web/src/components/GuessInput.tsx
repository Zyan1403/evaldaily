import { useEffect, useId, useRef, useState } from "react";
import { formatEval, normalizeGuessCp, parseEvalInput, site } from "@evalio/shared";

interface Props {
  valueCp: number;
  onChange: (cp: number) => void;
  onSubmit: () => void;
  disabled?: boolean;
  className?: string;
}

const HINTS = {
  invalid: "Try a number like +1.5 or −0.3",
  range: `Between −${site.bar.typedMaxPawns} and +${site.bar.typedMaxPawns}`,
} as const;

export function GuessInput({ valueCp, onChange, onSubmit, disabled, className = "" }: Props) {
  const [text, setText] = useState(() => formatEval(valueCp));
  const [hint, setHint] = useState<string | null>(null);
  const focused = useRef(false);
  const hintId = useId();

  // Dragging the bar updates the box (unless the player is typing in it).
  useEffect(() => {
    if (!focused.current) {
      setText(formatEval(valueCp));
      setHint(null);
    }
  }, [valueCp]);

  function handle(raw: string) {
    setText(raw);
    const r = parseEvalInput(raw);
    if (r.ok) {
      setHint(null);
      onChange(r.cp);
    } else {
      setHint(r.reason === "empty" ? null : HINTS[r.reason]);
    }
  }

  function flipSign() {
    const next = normalizeGuessCp(-valueCp);
    onChange(next);
    setText(formatEval(next));
    setHint(null);
  }

  return (
    <div className={`relative ${className}`}>
      <div className="flex items-stretch gap-1">
        <input
          aria-label="Type your evaluation in pawns"
          aria-describedby={hint ? hintId : undefined}
          aria-invalid={!!hint}
          data-testid="guess-input"
          disabled={disabled}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={text}
          onFocus={(e) => {
            focused.current = true;
            e.currentTarget.select();
          }}
          onBlur={() => {
            focused.current = false;
            setText(formatEval(valueCp));
            setHint(null);
          }}
          onChange={(e) => handle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              const r = parseEvalInput(text);
              if (r.ok || r.reason === "empty") onSubmit();
            }
          }}
          className={`tnum h-9 w-[4.5rem] rounded-md border bg-panel px-2 text-center text-[15px] font-semibold text-text outline-none transition-colors focus:border-accent disabled:opacity-60 ${
            hint ? "border-warn/70" : "border-border"
          }`}
        />
        <button
          type="button"
          onClick={flipSign}
          disabled={disabled}
          aria-label="Flip sign"
          title="Flip sign"
          className="h-9 w-8 rounded-md border border-border bg-panel text-sm text-muted hover:text-text disabled:opacity-40"
        >
          ±
        </button>
      </div>
      {hint && (
        <p id={hintId} role="status" className="absolute top-full left-0 mt-1 text-[11px] whitespace-nowrap text-warn">
          {hint}
        </p>
      )}
    </div>
  );
}
