import React from "react";
import { DRAW_LENGTH_OPTIONS } from "../logic";

interface DockProps {
  count: number;
  busy: boolean;
  drawMs: number;
  onAdd: (name: string) => boolean;
  onDraw: () => void;
  onDrawLengthChange: (ms: number) => void;
  onReset: () => void;
  dockRef: React.RefObject<HTMLDivElement | null>;
}

export function Dock({
  count,
  busy,
  drawMs,
  onAdd,
  onDraw,
  onDrawLengthChange,
  onReset,
  dockRef,
}: DockProps) {
  const [value, setValue] = React.useState("");

  return (
    <div className="dock" ref={dockRef}>
      <span className="count" aria-live="polite">
        {count} {count === 1 ? "name" : "names"}
      </span>

      <form
        className="add"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          if (onAdd(value)) setValue("");
        }}
      >
        <label className="sr-only" htmlFor="nameInput">
          Add a name
        </label>
        <input
          id="nameInput"
          type="text"
          placeholder="Add a name…"
          maxLength={40}
          enterKeyHint="done"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="submit" className="btn btn--ghost">
          Add
        </button>
      </form>

      <label className="length">
        <span>Draw length</span>
        <select
          value={String(drawMs)}
          onChange={(event) => onDrawLengthChange(Number(event.target.value))}
          disabled={busy}
        >
          {DRAW_LENGTH_OPTIONS.map((ms) => (
            <option key={ms} value={String(ms)}>
              {ms / 1000}s
            </option>
          ))}
        </select>
      </label>

      <button
        id="drawBtn"
        type="button"
        className="btn btn--primary"
        onClick={onDraw}
        disabled={busy || count === 0}
      >
        {busy ? "Drawing…" : "Draw winner"}
      </button>
      <button
        id="resetBtn"
        type="button"
        className="btn btn--icon"
        onClick={onReset}
        title="Restore sample names"
        aria-label="Restore sample names"
      >
        &#8635;
      </button>
    </div>
  );
}