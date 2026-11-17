import { useState } from "react";
import { describe, expect, it, vi, beforeAll } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { barFromCp } from "@evalio/shared";
import { EvalBar } from "../src/components/EvalBar";
import { GuessInput } from "../src/components/GuessInput";

beforeAll(() => {
  // jsdom lacks these
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
});

const RECT = { top: 100, height: 400, left: 0, width: 30, bottom: 500, right: 30, x: 0, y: 100, toJSON() {} };

function Harness({ orientation = "white" as "white" | "black", onSubmit = () => {} }) {
  const [cp, setCp] = useState(0);
  return (
    <div>
      <EvalBar valueCp={cp} onChange={setCp} onSubmit={onSubmit} orientation={orientation} />
      <GuessInput valueCp={cp} onChange={setCp} onSubmit={onSubmit} />
      <span data-testid="value">{cp}</span>
    </div>
  );
}

function bar() {
  const el = screen.getByTestId("eval-bar");
  el.getBoundingClientRect = () => RECT as DOMRect;
  return el;
}
const value = () => Number(screen.getByTestId("value").textContent);

describe("EvalBar", () => {
  it("dragging sets the value (white at bottom: up = White better)", () => {
    render(<Harness />);
    const el = bar();
    fireEvent.pointerDown(el, { clientY: 100 + 400 * 0.25, pointerId: 1, button: 0, pointerType: "mouse" });
    const v1 = value();
    expect(v1).toBeGreaterThan(0);
    expect(barFromCp(v1)).toBeCloseTo(0.75, 2);
    fireEvent.pointerMove(el, { clientY: 100 + 400 * 0.9, pointerId: 1 });
    expect(value()).toBeLessThan(0);
    fireEvent.pointerUp(el, { pointerId: 1 });
    // After release, moving does nothing
    const after = value();
    fireEvent.pointerMove(el, { clientY: 110, pointerId: 1 });
    expect(value()).toBe(after);
  });

  it("flipped board: White's share is at the top, sign is unchanged", () => {
    render(<Harness orientation="black" />);
    const el = bar();
    fireEvent.pointerDown(el, { clientY: 100 + 400 * 0.25, pointerId: 1, button: 0, pointerType: "mouse" });
    expect(value()).toBeLessThan(0);
  });

  it("dragging clamps to about ±14.4", () => {
    render(<Harness />);
    const el = bar();
    fireEvent.pointerDown(el, { clientY: 0, pointerId: 1, button: 0, pointerType: "mouse" });
    expect(value()).toBeGreaterThan(1400);
    expect(value()).toBeLessThan(1500);
  });

  it("keyboard nudges by 0.1, Shift by 1.0, Enter submits", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    const el = bar();
    fireEvent.keyDown(el, { key: "ArrowUp" });
    expect(value()).toBe(10);
    fireEvent.keyDown(el, { key: "ArrowUp", shiftKey: true });
    expect(value()).toBe(110);
    fireEvent.keyDown(el, { key: "ArrowDown" });
    fireEvent.keyDown(el, { key: "ArrowDown" });
    expect(value()).toBe(90);
    fireEvent.keyDown(el, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("dragging updates the typed box", () => {
    render(<Harness />);
    fireEvent.keyDown(bar(), { key: "ArrowUp", shiftKey: true });
    expect(screen.getByTestId("guess-input")).toHaveValue("+1.0");
  });
});

describe("GuessInput", () => {
  it("typing moves the bar", async () => {
    render(<Harness />);
    const input = screen.getByTestId("guess-input");
    await userEvent.clear(input);
    await userEvent.type(input, "−2,5");
    expect(value()).toBe(-250);
    expect(bar()).toHaveAttribute("aria-valuenow", "-2.5");
  });

  it("shows a gentle hint for invalid input and keeps the last value", async () => {
    render(<Harness />);
    const input = screen.getByTestId("guess-input");
    await userEvent.clear(input);
    await userEvent.type(input, "1.5");
    await userEvent.type(input, "x");
    expect(screen.getByRole("status")).toHaveTextContent(/number like/);
    expect(value()).toBe(150);
    await userEvent.clear(input);
    await userEvent.type(input, "150");
    expect(screen.getByRole("status")).toHaveTextContent(/Between/);
  });

  it("± flips the sign", async () => {
    render(<Harness />);
    const input = screen.getByTestId("guess-input");
    await userEvent.clear(input);
    await userEvent.type(input, "0.7");
    await userEvent.click(screen.getByRole("button", { name: "Flip sign" }));
    expect(value()).toBe(-70);
  });

  it("Enter in the box submits", async () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    await userEvent.type(screen.getByTestId("guess-input"), "{Enter}");
    expect(onSubmit).toHaveBeenCalledOnce();
  });
});
