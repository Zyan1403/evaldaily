import { useEffect, useRef } from "react";
import { CloseIcon } from "./Icons";

interface Props {
  side: "left" | "right";
  label: string;
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  testId?: string;
}

/** A modal side panel: traps focus, closes on Escape or a click outside, and gives focus back on close. */
export function Drawer({ side, label, title, onClose, children, testId }: Props) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>("button:not(:disabled), a, input");
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      prev?.focus();
    };
  }, [onClose]);

  const left = side === "left";
  return (
    <div className={`fixed inset-0 z-40 flex ${left ? "justify-start" : "justify-end"}`} role="dialog" aria-modal="true" aria-label={label}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={panel}
        data-testid={testId}
        className={`relative flex h-full w-full max-w-md flex-col overflow-y-auto border-border bg-panel px-6 pt-5 pb-10 animate-fade-up ${left ? "border-r" : "border-l"}`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${label.toLowerCase()}`}
            className="grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-panel-2 hover:text-text"
          >
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-border py-5 text-[15px] leading-relaxed text-muted">
      <h3 className="mb-2 text-[11px] font-semibold tracking-[0.16em] text-text uppercase">{title}</h3>
      {children}
    </section>
  );
}
