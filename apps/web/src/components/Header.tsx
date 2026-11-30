import { HelpIcon, MenuIcon } from "./Icons";
import { Wordmark } from "./Wordmark";

interface Props {
  number: number | null;
  /** Playing a past day. */
  archive: boolean;
  onArchive: () => void;
  onHelp: () => void;
}

const iconButton =
  "absolute grid h-10 w-10 place-items-center rounded-lg text-muted transition-colors hover:bg-panel hover:text-text";

export function Header({ number, archive, onArchive, onHelp }: Props) {
  return (
    <header className="mx-auto w-full max-w-[1400px] px-3 pt-[max(0.5rem,env(safe-area-inset-top))] lg:px-8">
      <div className="relative flex h-14 items-center justify-center">
        <button
          type="button"
          onClick={onArchive}
          aria-label="Archive and stats"
          aria-haspopup="dialog"
          data-testid="open-archive"
          className={`${iconButton} left-0`}
        >
          <MenuIcon />
        </button>
        <h1 className="text-lg font-bold tracking-tight lg:text-xl">
          <Wordmark />
          {number !== null && <span className="tnum ml-1.5 font-semibold text-muted">#{number}</span>}
          {archive && (
            <span className="ml-2 rounded border border-border px-1.5 py-0.5 align-middle text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
              Archive
            </span>
          )}
        </h1>
        <button
          type="button"
          onClick={onHelp}
          aria-label="Help"
          aria-haspopup="dialog"
          className={`${iconButton} right-0`}
        >
          <HelpIcon />
        </button>
      </div>
      <div className="mx-auto mb-1 h-px max-w-xl bg-border" />
    </header>
  );
}
