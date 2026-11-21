import { useEffect, useRef, useState } from "react";
import { formatPawns, site } from "@evalio/shared";
import { CloseIcon } from "./Icons";
import { Wordmark } from "./Wordmark";

interface Props {
  open: boolean;
  onClose: () => void;
  engine: string | null;
  dev?: { date: string; onDate: (d: string) => void; onReset: () => void } | null;
}

export function Menu({ open, onClose, engine, dev }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const [devDate, setDevDate] = useState(dev?.date ?? "");

  useEffect(() => setDevDate(dev?.date ?? ""), [dev?.date]);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>("button, a, input");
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
  }, [open, onClose]);

  if (!open) return null;
  const e = site.scoring.emoji;
  const engineName = engine ?? "the engine";

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label="Menu">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={panel}
        className="relative flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-border bg-panel px-6 pt-5 pb-10 animate-fade-up"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">
            <Wordmark />
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-panel-2 hover:text-text"
          >
            <CloseIcon />
          </button>
        </div>

        <Section title="How to play">
          <p>Every day there are 5 chess positions. For each one, guess how {engineName} evaluates it.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Drag the bar or type a number in pawns, e.g. <Kbd>+1.5</Kbd> or <Kbd>−0.3</Kbd>.</li>
            <li>
              <b className="text-text">+</b> means White is better and <b className="text-text">−</b> means Black is better, whoever is to move.
            </li>
            <li>Press Submit (or Enter) to see the answer, your score and the engine's best line.</li>
            <li>Use ← and → to step through the line. Right-click the board to mark squares; right-drag to draw arrows.</li>
            <li>A new set of positions arrives at midnight, your local time.</li>
          </ul>
        </Section>

        <Section title="Scoring">
          <p>
            Each position scores up to 100. The gap is measured in winning chances, so being off by a pawn matters a lot in a
            level position and very little when one side is already winning. Picking the wrong side scores at most{" "}
            {e.yellow - 1} (🟧), unless the position is within ±{formatPawns(site.scoring.wrongSideMinCp)} of equal.
          </p>
          <ul className="tnum mt-2 grid grid-cols-2 gap-1 text-sm">
            <li>🟩 {e.green}–100</li>
            <li>🟨 {e.yellow}–{e.green - 1}</li>
            <li>🟧 {e.orange}–{e.yellow - 1}</li>
            <li>🟥 {e.red}–{e.orange - 1}</li>
            <li>⬛ 0–{e.red - 1}</li>
          </ul>
        </Section>

        <Section title="Credits">
          <p>
            Positions come from real games in the{" "}
            <a className="underline underline-offset-2" href="https://database.lichess.org/" target="_blank" rel="noreferrer">
              Lichess open database
            </a>{" "}
            (CC0), analysed by {engineName} (GPLv3). Board by{" "}
            <a className="underline underline-offset-2" href="https://github.com/Clariity/react-chessboard" target="_blank" rel="noreferrer">
              react-chessboard
            </a>{" "}
            (MIT).
          </p>
        </Section>

        {dev && (
          <Section title="Dev tools">
            <label className="flex items-center gap-2 text-sm">
              Date
              <input
                type="date"
                value={devDate}
                onChange={(ev) => setDevDate(ev.target.value)}
                className="rounded border border-border bg-bg px-2 py-1 text-text"
              />
              <button
                type="button"
                className="rounded border border-border px-2 py-1 hover:bg-panel-2"
                onClick={() => {
                  dev.onDate(devDate);
                  onClose();
                }}
              >
                Go
              </button>
            </label>
            <button
              type="button"
              className="mt-3 rounded border border-warn/50 px-3 py-1.5 text-sm text-warn hover:bg-warn/10"
              onClick={() => {
                dev.onReset();
                onClose();
              }}
            >
              Reset this day
            </button>
          </Section>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-border py-5 text-[15px] leading-relaxed text-muted">
      <h3 className="mb-2 text-[11px] font-semibold tracking-[0.16em] text-text uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <code className="tnum rounded bg-bg px-1 py-0.5 text-[13px] text-text">{children}</code>;
}
