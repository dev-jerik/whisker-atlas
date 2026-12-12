interface WinnerCardProps {
  name: string;
}

export function WinnerCard({ name }: WinnerCardProps) {
  return (
    <div className="winner-card" role="status" aria-live="polite">
      <span className="winner-card__label">Winner</span>
      <span className="winner-card__name">{name}</span>
      <span className="winner-card__hint">The cat chose this one</span>
    </div>
  );
}