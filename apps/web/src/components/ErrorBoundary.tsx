import { Component, type ReactNode } from "react";

const RELOADED = "evalio:crash-reload";

/**
 * Last line of defence against a blank page. The first crash offers a reload; if it crashes again straight
 * after reloading (e.g. a corrupt saved day), the button also clears saved days. The device id is kept,
 * so the server rebuilds today's progress.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(err: unknown) {
    console.error(err);
  }

  private recover = () => {
    try {
      if (sessionStorage.getItem(RELOADED)) {
        for (const k of Object.keys(localStorage)) if (k.startsWith("evalio:day:")) localStorage.removeItem(k);
        sessionStorage.removeItem(RELOADED);
      } else sessionStorage.setItem(RELOADED, "1");
    } catch {
      /* storage blocked: just reload */
    }
    location.reload();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto mt-24 flex max-w-md flex-col items-center px-6 text-center">
        <h1 className="text-xl font-bold">Something went wrong</h1>
        <p className="mt-2 text-muted">Reloading usually fixes it. Your guesses are saved.</p>
        <button
          type="button"
          onClick={this.recover}
          className="mt-6 h-11 rounded-lg bg-accent px-6 font-bold text-accent-ink hover:bg-accent-strong"
        >
          Reload
        </button>
      </div>
    );
  }
}
