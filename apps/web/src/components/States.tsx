import { useEffect } from "react";

export function LoadingSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-[1400px] grid-cols-1 gap-x-8 px-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-8" aria-busy="true" aria-label="Loading">
      <div className="hidden lg:block" />
      <div className="flex flex-col items-center lg:items-stretch">
        <div className="flex gap-2 lg:gap-3">
          <div className="skeleton w-6 rounded-[5px] lg:w-8" />
          <div className="board-size skeleton aspect-square rounded-[5px]" />
        </div>
        <div className="mt-3 flex w-full gap-3">
          <div className="skeleton h-9 w-28 rounded-md" />
          <div className="skeleton h-9 w-32 rounded-md" />
        </div>
      </div>
      <div className="hidden lg:block" />
    </div>
  );
}

export function Message({ title, body, action }: { title: string; body: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="mx-auto mt-16 flex max-w-sm flex-col items-center px-6 text-center animate-fade-up" role="status">
      <h2 className="text-xl font-bold">{title}</h2>
      <p className="mt-2 text-muted">{body}</p>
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
