import React from "react";
import { fontFor } from "../logic";

export interface TileLayout {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  scale?: number;
}

interface TicketProps {
  name: string;
  layout: TileLayout | null;
  isWinner: boolean;
  isHighlighted?: boolean;
  isBiting?: boolean;
}

export function Ticket({
  name,
  layout,
  isWinner,
  isHighlighted = false,
  isBiting = false,
}: TicketProps) {
  const className = [
    "ticket",
    isWinner ? "is-winner" : "",
    isHighlighted ? "is-highlighted" : "",
    isBiting ? "is-biting" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={className}
      data-name={name}
      style={
        layout
          ? {
            transform: `translate3d(${layout.x}px, ${layout.y}px, 0) scale(${layout.scale ?? 1})`,
            transformOrigin: "top left",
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