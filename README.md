# Raffle Picker

Names are scattered across a whole-screen ground, each inside a raffle-ticket
rectangle sized to fit just that name. A cat walks smoothly and jumps around the
ground, then ends up beside the winner when you draw.

No backend, no database. TypeScript + CSS, built to a single `app.js`.

## Run it

```bash
npm install
npm run dev
```

Open the URL esbuild prints (usually http://localhost:8080).

Production build:

```bash
npm run build
```

This type-checks and writes the minified `app.js` that `index.html` loads.

## Use

- **Draw winner** (or press `Space`): the cat walks/jumps around the tickets and
  finishes beside the winning ticket, with a banner and confetti.
- **Add a name**: adds it to the board and saves it in that browser's
  `localStorage` (still no server or database). Duplicates are rejected and the
  list caps at 200 names.
- **Reset**: restores the 12 sample names and clears the saved list.
- Tickets scatter randomly on load, when a new name needs a spot, and after a
  resize. They keep a gap and stay clear of the control dock.

## Change the sample names

Edit `src/names.ts`, then:

```bash
npm run build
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