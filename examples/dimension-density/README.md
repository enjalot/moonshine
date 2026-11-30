# How much fits in a square of screen?

A moonshine still article on dimensionality and information density: a
10 × 10 grid against a 10 × 10 × 10 cube in about the same screen area, what
turning, an open shell and flying in recover, how dense the cube can get, and
what a fourth axis costs.

- Prose: `content/dimension-density.md`
- Figures: `src/figures/` (registered in `registry.ts`). They share
  `lib/lattice.ts` (projection, and the rasteriser every count comes from) and
  `lib/stage.tsx` (canvas, theme, controls).
- `node scripts/bake.ts` rewrites `src/figures/data/scaling.json` (about two
  minutes) and prints the tumble, flight and 4D numbers the prose quotes.
  `node scripts/quote.ts` prints the rest (mark sizes, the room, the 4D turn).
  Rerun both after changing the lattice code, a threshold or a default.

Run it with `npm install` and `npm run dev`.
