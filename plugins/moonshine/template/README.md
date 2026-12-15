# Moonshine Still — Article Template

A Vite + React project for a moonshine article where prose lives in
pristine markdown (`content/*.md`) and figures are first-class React
components (`src/figures/`).

For the full architecture and design rationale, see the plugin's
`STILL.md`. This README is the survival guide for working inside a
scaffolded project.

## Run

```bash
npm install        # first time; respects exact pins in package.json
npm run dev        # vite + velite in watch mode
```

Open <http://localhost:5173>. Two watchers run: Velite re-emits typed
content on any `content/**/*.md` change, Vite hot-swaps anything under
`src/`.

- `npm run dev:lan` binds `0.0.0.0` for browsing from another device
  (`http://<hostname>.local:5173` passes Vite's host check). This
  exposes the dev-only write endpoints to your LAN — trusted networks
  only.
- The port is strict (no silent fallback). Run a second project with
  `MOONSHINE_PORT=5180 npm run dev`.
- `npm ci` for reproducible installs from `package-lock.json`.

## Editing in the page (dev only)

During `npm run dev` the rendered article is an editing surface:

- **Hold Cmd/Ctrl** to reveal block boundaries; **Cmd/Ctrl+click a
  block** (paragraph, heading, list, caption, title/lede) to edit its
  raw markdown in place. **Cmd/Ctrl+Enter** or the **✓** button saves;
  **Esc** cancels. After a body save, a transient **Undo** toast can
  restore the previous text.
- **Hover a figure** for its edit and delete buttons, at the bottom
  right. Edit (or **Cmd/Ctrl+click the figure**) opens the knob panel, or
  the diagram editor on a diagram. The knob panel has sliders,
  checkboxes, and text inputs generated from the figure's registered
  `DEFAULTS`. Changes apply live; **Save to markdown** writes the
  values into the directive's attributes (only the ones that differ
  from the defaults). Figures without registered defaults explain how
  to opt in.
- **Cmd/Ctrl+drag a block** to reorder: the block lifts and follows the
  pointer while the others slide apart to show where it lands. The open editor
  and the knob panel also carry **↑ / ↓** buttons.
- **On a tablet or phone**, touch and hold stands in for Cmd/Ctrl: hold a
  block and lift to edit it, keep holding and drag to reorder, hold a
  figure for its knobs, and tap between two blocks for the "+".
- **💬 Comment to the agent** from the editor or knob panel sends
  feedback about that exact passage into `.feedback/`; the authoring
  agent picks it up and replies in the HUD (bottom corner), which also
  shows whether a listener is running.
- **Suggestions** the agent leaves (proposed rewrites, or remarks)
  show in place of their passage, with accept / edit / reject in the
  margin beside it; the HUD
  switches them on and off and can accept or reject all. A remark can
  be sent back to the agent as a comment.
- Every successful save **auto-commits** (message prefix
  `moonshine-edit:`) when the project is its own git repo, so you and
  the agent share one history. Older wording lives in `git log`.

Concurrent edits are safe: stale writes are rejected instead of
overwriting, and an open editor re-anchors (or parks your draft in a
recovery banner) when the file changes underneath it.

To turn the feedback subsystem off: set `feedback.enabled: false` in
`moonshine.config.json`, or `MOONSHINE_FEEDBACK=off` in the
environment.

None of this ships: a production `vite build` contains no edit UI and
no write endpoints.

## What's where

```
content/                  ← writers edit only here
  example.md
  diagrams.md             ← gallery of built-in diagram features
  figures/                ← author-saved diagram arrangements (+ specs the author edited or added)
  series/
    index.md
    01-...md

src/
  components/             ← article rendering + the dev-only edit chrome
    Article.tsx, SeriesIndex.tsx, SeriesNav.tsx, Figure.tsx, Term.tsx, InlineViz.tsx,
    LazyIsland.tsx, FigureKnobs.tsx, EditableBlock.tsx, EditableField.tsx,
    SourceEditor.tsx, EditChrome.tsx, BlockReorderLayer.tsx, InsertLayer.tsx,
    AuthorshipHUD.tsx, CommentBox.tsx, SuggestionInline.tsx, SuggestionCards.tsx,
    MoonshineFooter.tsx
  figures/
    registry.ts           ← id → {component, height, wide, defaults, paramHints}
    Sparkline.tsx         ← D3 example (registered knobs)
    GradientField.tsx     ← plain SVG example
    LossLandscape.tsx     ← draggable figure: pull the path, the start follows
    StepSize.tsx          ← draggable figure: a slider with detents
    drag/                 ← declarative dragging (Dragology): README, DragFigure
    DiagramFigure.tsx     ← DiagramSpec + saved arrangement → live SVG diagram
    FlowDiagram.tsx       ← example DiagramSpec
    TrainingSystem.tsx    ← example icon-tile DiagramSpec
    DiagramGallery.tsx    ← specs backing content/diagrams.md
    AuthoredDiagram.tsx   ← built-in kind=diagram (spec saved with its arrangement)
    diagram/              ← spec types, glyphs, ELK layout, routing, SVG drawing, the editor
    lib/params.ts         ← attr→number/bool/string coercers
    inline/MiniSpark.tsx  ← inline visual example
  lib/                    ← editing, block geometry, reorder animation, feedback, suggestions
  store.ts                ← Zustand: hover + pinned state
  styles/                 ← tokens.css (palette + type) + article.css

velite.config.ts          ← frontmatter schema; emits typed JSON
vite-plugin-moonshine-edit.ts      ← dev-only save endpoint + auto-commit
vite-plugin-moonshine-feedback.ts  ← dev-only feedback & suggestions endpoints
vite-plugin-moonshine-icons.ts     ← bundles only Tabler icons referenced in article
vite-plugin-moonshine-layouts.ts   ← bakes diagram layouts at build time (drops ELK)
moonshine.config.json     ← feedback kill switch
```

## Markdown grammar

Three directives, plus standard CommonMark and math (`$\eta$` inline,
`$$...$$` display — KaTeX, bundled from npm).

```md
:::figure{id=loss-landscape lr=0.12}
### Optional figure title (a leading heading)
Optional caption as markdown. Attributes become props.
:::

The :term[gradient]{to=gradient-field.well} points uphill.

Too small :inline-viz{kind=mini-spark value=0.15} and you stall.
```

- `:::figure{id=name attr=value}` ... `:::` — block figure; every
  attribute passes to the component as a string prop. A leading heading
  in the inner content renders as the figure's title above the figure;
  the rest is the caption below. Both edit in place like any block.
- `:term[word]{to=id}` — clickable term; hover soft-highlights the
  linked figure, click pins it and scrolls it into view. Dotted refs
  (`to=figure-id.part`) target a specific element inside the figure.
- `:inline-viz{kind=foo attr=bar}` — mid-text visual.

## Add a figure

1. Create `src/figures/MyFigure.tsx` with a default-exported component
   typed `(props: FigureProps)`. Export a `DEFAULTS` const for its
   tunable values and parse props against it with `lib/params.ts`.
2. Register it in `src/figures/registry.ts`:
   ```ts
   import MyFigure, { DEFAULTS as myFigureDefaults } from './MyFigure'
   export const figures = {
     // ...
     'my-figure': { component: MyFigure, height: 320, defaults: myFigureDefaults },
   }
   ```
   `height` reserves space before lazy mount; `wide` breaks out of the
   article column; `defaults` powers the knob panel; add `paramHints`
   when a slider needs explicit bounds.
3. Reference it in markdown: `:::figure{id=my-figure}:::`.

Inline figures register under `inlineFigures` and render with
`:inline-viz{kind=my-figure ...attrs}`. For node-link diagrams, build
on `DiagramFigure` (see `FlowDiagram.tsx`) — never Mermaid. For anything
a reader drags, use declarative dragging: see `src/figures/drag/README.md`.

## Citations and notes

`:cite[key]` in the prose cites a work listed in
`content/references.json`; the numbers, a hover preview and the
**References** list at the end of the article are generated. `[^key]`
is an ordinary markdown footnote, with the same hover preview. A cited
key with no entry fails `npm run build`. The example article uses both.

## Single article vs series

Both modes are wired; what's in `content/` decides. More than one
article → the root URL renders a cards index; exactly one → that
article directly. Delete `content/series/` for single-article mode, or
`content/example.md` for series mode.

In a series, each article shows a line above its title with the series
name (back to the index), "Part 2 of 5" (a menu of every part) and arrows
to the parts either side, all derived from `series:` and `order:`.

`thumbnail:` in an article's frontmatter (a file under `public/`, e.g.
`media/thumbs/02-momentum.png`) puts a still of its main figure on its
index card. The moonshine skill's `scripts/thumbnail.mjs` takes one from
the article's first figure; the two demo articles show a drawn one and a
screenshot.

## Build and publish

```bash
npm run typecheck   # velite + tsc over src/ and the node-side configs
npm run build       # static site in dist/, no editing machinery
```

Deploying under a subpath? `npm run build -- --base=/that/path/` — the
router follows automatically. Patch the `<title>` in `dist/index.html`
(article titles are set at runtime). For deep links on GitHub Pages,
the custom 404 must sit at the site root; `index.html` already decodes
the `?/`-packed path a root `404.html` produces (the spa-github-pages
pattern — the moonshine repo's publish script writes that root file).

## Supply-chain hygiene

- All top-level deps are exact versions; `.npmrc` sets
  `save-exact=true` and `engine-strict=true` (Node ≥ 20).
- **Commit `package-lock.json`** — it pins transitive deps by hash and
  is what `npm ci` reads.
- Run `npm audit` periodically; upgrade deliberately and retest.

## Notes

- Don't use MDX or write JSX in markdown — use directives.
- Reference CSS custom properties in figure code (`var(--accent)`,
  `var(--text-2)`) from `tokens.css`, not hardcoded hex.
- Wrap heavy figures in `<LazyIsland>` (`<Figure>` already does this).
- `content/figures/` is the author's arrangement surface. Agents
  regenerate diagram *specs*, never the arrangement. If a figure's JSON
  has a `spec` (the author edited the structure, or added the diagram),
  that copy is the one drawn: edit it there, only when asked.
