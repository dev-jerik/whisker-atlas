import { CatArt } from "./CatArt";

interface WinnerCardProps {
  name: string;
  showCat?: boolean;
}

export function WinnerCard({ name, showCat }: WinnerCardProps) {
  return (
    <div className="winner-card" role="status" aria-live="polite">
      <span className="winner-card__label">Winner</span>
      <span className="winner-card__name">{name}</span>
      <span className="winner-card__hint">The cat chose this one</span>
      {showCat && (
        <div className="winner-cat" aria-hidden="true">
          <CatArt />
        </div>
      )}
    </div>
  );
}