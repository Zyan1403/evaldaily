import { MenuIcon } from "./Icons";
import { Wordmark } from "./Wordmark";

interface Props {
  number: number | null;
  onMenu: () => void;
}

export function Header({ number, onMenu }: Props) {
  return (
    <header className="mx-auto w-full max-w-[1400px] px-3 pt-[max(0.5rem,env(safe-area-inset-top))] lg:px-8">
      <div className="relative flex h-14 items-center justify-center">
        <h1 className="text-lg font-bold tracking-tight lg:text-xl">
          <Wordmark />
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
      <div className="mx-auto mb-1 h-px max-w-xl bg-border" />
    </header>
  );
}
