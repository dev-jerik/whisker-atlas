# Whisker Atlas

Names are scattered across a whole-screen ground, each inside a raffle-ticket
rectangle sized to fit just that name; tickets never overlap. A cat with a
side-body and front-facing face walks around the ground with animated legs,
tail, ears and eyes, sized to each ticket, visits a random subset of names,
lands on the winning ticket and bites it when you draw. The cat moves through
free space and hovers above each name, so it never covers a name.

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

- **Draw winner** (or press `Space`): the cat visits a random subset of
  names over the chosen length, including travel and pauses, then lands on
  the winning ticket and bites it. A winner card and confetti show the winner.
- **Draw length**: choose 15, 20, 30, or 45 seconds in the dock; 20 seconds
  is the default and the choice is saved in this browser. The cat always
  ends on the winner.
- The cat moves through continuous free space on the shortest clear route
  (no grid cells) and hovers directly above the name it is visiting, leaving
  the name visible. It never overlaps a ticket, and it scales down with the
  layout when the board is crowded.
- **Add a name**: adds it to the board and saves it in that browser's
  `localStorage` (still no server or database). Duplicates are rejected and the
  list caps at 200 names.
- **Reset**: restores the 12 sample names and clears the saved list.
- Tickets scatter randomly on load, when a new name needs a spot, and after a
  resize. They keep a gap and stay clear of the control dock. If the board runs
  out of room, the whole layout scales down to fit; names are never placed in
  rows or shelves, so tickets never overlap and every name stays visible. The
  cat uses the same gaps and routes through free space.

## How it's organized

- `src/App.tsx` — board state, random scattering, draw sequence, cat movement
  through free space
- `src/components/CatArt.tsx` — side-body, front-face SVG cat with animated
  legs, tail, ears and eyes
- `src/components/Ticket.tsx` — ticket box and per-name font sizing
- `src/components/WinnerCard.tsx` — the big winner reveal card
- `src/components/Dock.tsx` — add/draw/reset controls
- `src/logic.ts` — random scatter with scaling, continuous free-space
  pathfinding, draw planning, picking, font sizing
- `src/styles.css` — ground, tickets, cat animation, dock, winner card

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