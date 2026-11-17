import { site } from "@evalio/shared";
import { MenuIcon } from "./Icons";

interface Props {
  number: number | null;
  onMenu: () => void;
  round?: { current: number; total: number; score: number; label?: string } | null;
}

export function Header({ number, onMenu, round }: Props) {
  return (
    <header className="mx-auto w-full max-w-[1400px] px-3 pt-[max(0.5rem,env(safe-area-inset-top))] lg:px-8">
      <div className="relative flex h-14 items-center justify-center">
        <h1 className="text-lg font-bold tracking-tight lg:text-xl">
          {site.name}
          {number !== null && <span className="tnum ml-1.5 font-semibold text-muted">#{number}</span>}
        </h1>
        <button
          type="button"
          onClick={onMenu}
          aria-label="Menu"
          aria-haspopup="dialog"
          className="absolute right-0 grid h-10 w-10 place-items-center rounded-lg text-muted transition-colors hover:bg-panel hover:text-text"
        >
          <MenuIcon />
        </button>
      </div>
      <div className="mx-auto h-px max-w-xl bg-border" />
      <div className="tnum flex h-10 items-center justify-center gap-8 text-[11px] font-semibold tracking-[0.18em] text-muted uppercase lg:h-12">
        {round ? (
          <>
            <span>
              {round.label ?? "Round"} <span className="text-text">{round.current}</span> / {round.total}
            </span>
            <span>
              Score <span className="text-text" data-testid="running-score">{round.score}</span>
            </span>
          </>
        ) : (
          <span>&nbsp;</span>
        )}
      </div>
    </header>
  );
}
