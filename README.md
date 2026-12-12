# Raffle Picker

A full-screen raffle board: every name sits in its own ticket square, and a cat
walks between the tickets for about a second before landing on the winner.

No backend, no database. TypeScript + CSS, built to a single `app.js`.

## Run it

```bash
npm install
npm run dev
```

Open the URL esbuild prints (usually http://localhost:8080).

For a production build:

```bash
npm run build
```

This type-checks and writes the minified `app.js` that `index.html` loads.

## Use it

- **Draw winner** (or press Space) sends the cat on a random walk for ~1 second.
  The cat ends on the winning ticket and the winner is announced.
- **Add a name** types a name and adds it to the board. Names are saved in that
  browser's `localStorage` (still no server or database).
- **Reset** restores the sample names and clears the saved list.
- Duplicate names are rejected, and the list caps at 200 names.

The board re-lays out its square tickets for the window size, so it works on
desktop and phone.

## Change the sample names

Edit `src/names.ts`, then:

```bash
npm run build
git add .
git commit -m "Update raffle names"
git push
```

If you add names in the browser instead, they stay local to that browser. To
make the list authoritative for everyone, change `SAMPLE_NAMES` and redeploy.

Note: the names in the repository are visible to anyone who can see the GitHub
repository. Keep personal names out of `SAMPLE_NAMES` if the repo is public, or
use the in-app list (browser-local) for private raffles.