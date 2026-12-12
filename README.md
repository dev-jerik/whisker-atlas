# Whisker Atlas

Names are scattered across a map that shrinks to fit the names and grows only
when they no longer fit without overlap. Each name sits in a ticket rectangle
sized to fit just that name, with a clear cat-sized spot above it. A cat with
a side-body and front-facing face walks around the map with animated legs,
tail, ears and eyes, sized to each ticket, visits names and bites the winner when you draw.

React + TypeScript + Vite with plain CSS. No backend, no database.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173/whisker-atlas/

Production build:

```bash
npm run build
```

This type-checks and writes `dist/`. GitHub Pages builds and deploys that folder
from `main` via `.github/workflows/deploy.yml`.

## Use

- **Draw winner** (or press `Space`): choose a time from 15 to 60 seconds. The
  cat follows the map camera and visits as many names as it can before the time
  runs out, landing just above each name with its head centred on the name and
  pausing 0.8-2 seconds there so the cat looks like it's thinking. The scatter
  keeps a clear cat-sized spot above every name, so visits don't land beside or
  below one. It then goes to the winner from the left, bites it and shows the
  card.
- The map starts small and expands only when the names cannot fit without
  overlap; when they fit in less space it shrinks and crops to the names plus a
  small margin. The camera follows the cat smoothly, and paths are smoothed
  instead of grid stair-steps.
- Names keep their full text. Ticket size and font adjust to fit the name, and
  the scatter avoids overlaps.
- **Add a name**: adds it to the map and saves it in that browser's
  `localStorage` (still no server or database). Duplicates are rejected and the
  list caps at 500 names.
- **Reset**: restores the 12 sample names and clears the saved list.
- The prototype was tested with 100 and 500 names: no ticket overlaps, and a
  20-second draw visited 10 names before revealing the winner. The map sizes
  itself to the names (12 names used a compact map around 870x430 at
  1280x800), so it only grows when the names need it. The 500-name cap is in
  place.

## How it's organized

- `src/App.tsx` — board state, scattering, draw sequence, cat movement queue
- `src/components/CatArt.tsx` — side-body, front-face SVG cat with animated
  legs, tail, ears and eyes
- `src/components/Ticket.tsx` — ticket box and per-name font sizing
- `src/components/WinnerCard.tsx` — the big winner reveal card
- `src/components/Dock.tsx` — add/draw/reset controls
- `src/logic.ts` — collision-free placement, picking, font sizing
- `src/map.ts` — dynamic world sizing, cat targets, blocked grid, A* and path smoothing
- `src/styles.css` — ground/map, tickets, cat animation, dock, winner card

## Change the sample names

Edit `src/names.ts`, then commit and push:

```bash
git add .
git commit -m "Update raffle names"
git push
```

GitHub Pages rebuilds and serves the new site.

If you add names in the browser, they stay local to that browser. To make a
fixed list everyone sees, change `SAMPLE_NAMES` and redeploy.

Note: free GitHub Pages needs a public repository, so anything baked into the
build is public. Keep personal names out of `SAMPLE_NAMES` and use the in-app,
browser-local list for private raffles.