import React from "react";

interface DockProps {
  count: number;
  busy: boolean;
  onAdd: (name: string) => boolean;
  onDraw: () => void;
  onReset: () => void;
  dockRef: React.RefObject<HTMLDivElement | null>;
}

export function Dock({ count, busy, onAdd, onDraw, onReset, dockRef }: DockProps) {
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