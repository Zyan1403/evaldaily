import { useEffect } from "react";
import { formatLongCountdown, localMidnight, site } from "@evalio/shared";
import { useNow } from "../lib/hooks";

/** Before launch: a live countdown to puzzle #1 at the player's local midnight. Renders nothing afterwards. */
export function LaunchCountdown({ onLaunch }: { onLaunch: () => void }) {
  const now = useNow(1000);
  const launch = localMidnight(site.launchDate);
  const left = launch.getTime() - now.getTime();
  useEffect(() => {
    if (left <= 0) onLaunch();
  }, [left <= 0]); // eslint-disable-line react-hooks/exhaustive-deps
  if (left <= 0) return null;
  const when = launch.toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
  return (
    <div className="mt-8 flex flex-col items-center">
      <div className="text-[11px] font-semibold tracking-[0.18em] text-muted uppercase">Puzzle #1 in</div>
      {/* Ticks every second, so it's hidden from screen readers; they get the fixed launch time instead. */}
      <div className="tnum mt-2 text-xl font-semibold sm:text-2xl" aria-hidden="true" data-testid="launch-countdown">
        {/* Wrap only between units ("4 hours," never splits from its number). */}
        {formatLongCountdown(left)
          .split(", ")
          .map((part, i, all) => (
            <span key={part.split(" ")[1]} className="whitespace-nowrap">
              {part}
              {i < all.length - 1 ? "," : ""}
            </span>
          ))
          .reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, " ", el] : [el]), [])}
      </div>
      <div className="mt-2 text-sm text-faint">{when}, your time</div>
    </div>
  );
}

export function LoadingSkeleton() {
  // Mirrors PositionView's layout so nothing shifts when the puzzle arrives.
  return (
    <div className="mx-auto flex w-full flex-col items-center gap-y-4 px-3 lg:flex-row lg:items-stretch lg:justify-center lg:gap-x-10 lg:px-8" aria-busy="true" aria-label="Loading">
      <div className="flex w-fit flex-col">
        <div className="h-10 lg:h-12" />
        <div className="flex gap-2 lg:gap-3">
          <div className="skeleton w-6 rounded-[5px] lg:w-8" />
          <div className="board-size skeleton aspect-square rounded-[5px]" />
        </div>
        <div className="mt-3 flex w-full gap-3">
          <div className="skeleton h-9 w-28 rounded-md" />
          <div className="skeleton h-9 w-32 rounded-md" />
        </div>
      </div>
      <div className="hidden lg:block lg:w-[20rem]" />
    </div>
  );
}

export function Message({
  title,
  body,
  action,
  children,
}: {
  title: string;
  body: string;
  action?: { label: string; onClick: () => void };
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto mt-16 flex max-w-xl flex-col items-center px-6 text-center animate-fade-up">
      <div role="status">
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="mt-2 text-muted">{body}</p>
      </div>
      {children}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-6 h-11 rounded-lg bg-accent px-6 font-bold text-accent-ink hover:bg-accent-strong"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

export function Toast({ toast, onDone }: { toast: { id: number; text: string } | null; onDone: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDone, 1800);
    return () => clearTimeout(t);
  }, [toast, onDone]);
  if (!toast) return null;
  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-1/2 z-50 rounded-full border border-border bg-text px-4 py-2 text-sm font-semibold text-bg shadow-lg animate-toast"
    >
      {toast.text}
    </div>
  );
}
