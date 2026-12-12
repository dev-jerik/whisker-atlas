import React from "react";

interface WinnerBannerProps {
  name: string | null;
}

export function WinnerBanner({ name }: WinnerBannerProps) {
  if (!name) return null;

  return (
    <div className="banner" role="status" aria-live="polite">
      <span className="banner__label">Winner</span>
      <span className="banner__name">{name}</span>
    </div>
  );
}