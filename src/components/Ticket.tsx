import React from "react";
import { fontFor } from "../logic";

export interface TileLayout {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface TicketProps {
  name: string;
  layout: TileLayout | null;
  isWinner: boolean;
}

export function Ticket({ name, layout, isWinner }: TicketProps) {
  return (
    <div
      className={isWinner ? "ticket is-winner" : "ticket"}
      data-name={name}
      style={
        layout
          ? {
              transform: `translate3d(${layout.x}px, ${layout.y}px, 0)`,
              visibility: "visible",
              fontSize: `${fontFor(name)}px`,
            }
          : {
              transform: "translate3d(-9999px, -9999px, 0)",
              visibility: "hidden",
              fontSize: `${fontFor(name)}px`,
            }
      }
    >
      <span className="ticket__text">{name}</span>
    </div>
  );
}