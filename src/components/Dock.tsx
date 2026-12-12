import React from "react";

interface DockProps {
  count: number;
  busy: boolean;
  drawSeconds: number;
  onDrawSecondsChange: (seconds: number) => void;
  onAdd: (name: string) => boolean;
  onDraw: () => void;
  onReset: () => void;
  dockRef: React.RefObject<HTMLDivElement | null>;
}

export function Dock({
  count,
  busy,
  drawSeconds,
  onDrawSecondsChange,
  onAdd,
  onDraw,
  onReset,
  dockRef,
}: DockProps) {
  const [value, setValue] = React.useState("");

  return (
    <div className="dock" ref={dockRef}>
      <span className="count" aria-live="polite">
        {count} {count === 1 ? "name" : "names"}
      </span>

      <label className="timer">
        <span>Time</span>
        <select
          value={drawSeconds}
          onChange={(event) => onDrawSecondsChange(Number(event.target.value))}
          disabled={busy}
          aria-label="Draw time"
        >
          <option value={15}>15s</option>
          <option value={20}>20s</option>
          <option value={30}>30s</option>
          <option value={45}>45s</option>
          <option value={60}>60s</option>
        </select>
      </label>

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