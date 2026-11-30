import { useEffect, useState } from "react";
import { formatPawns, site } from "@evalio/shared";
import { Drawer, Section } from "./Drawer";
import { Wordmark } from "./Wordmark";

interface Props {
  onClose: () => void;
  engine: string | null;
  dev?: { date: string; onDate: (d: string) => void; onReset: () => void } | null;
}

/** "?" in the header: how to play, scoring, credits (and dev tools in development). */
export function Help({ onClose, engine, dev }: Props) {
  const [devDate, setDevDate] = useState(dev?.date ?? "");
  useEffect(() => setDevDate(dev?.date ?? ""), [dev?.date]);

  const e = site.scoring.emoji;
  const engineName = engine ?? "the engine";

  return (
    <Drawer side="right" label="Help" title={<Wordmark />} onClose={onClose}>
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
          <li>Missed a day? Open the archive (☰, top left) to play any past day. Archive plays don't count towards the day's averages or your streak.</li>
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
    </Drawer>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <code className="tnum rounded bg-bg px-1 py-0.5 text-[13px] text-text">{children}</code>;
}
