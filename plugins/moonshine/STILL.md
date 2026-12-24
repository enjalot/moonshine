---
name: still
description: Opinionated Vite + React project structure for moonshine articles where prose lives in pristine markdown and figures are first-class React components
---

# Still: Structured Moonshine Articles

`/moonshine:still` is the opinionated counterpart to `/moonshine:shine`.
Where `shine` produces a self-contained HTML file you can email, `still`
scaffolds a Vite + React project where prose and figure code evolve
independently and the article can grow into something substantial.

Use `still` when:
- The article will keep being edited after first publication.
- Figures need React state, hand-arranged diagrams, or other component
  libraries that don't fit cleanly into a single HTML file.
- Multiple people may edit the prose without touching figure code.
- The work is a series, or could become one.

Use `shine` when:
- You're drafting fast or sharing a single HTML file.
- The article is one-shot and won't keep being edited.

The two share the editorial principles, anti-slop rules, type stack, and
palette from `SKILL.md` and `EDITORIAL.md`. Only the rendering substrate differs.

## Quick Navigation

| Need | Jump to |
|---|---|
| Markdown grammar & term links | [The Three Directives](#the-three-directives), [Interaction Model](#interaction-model-hover-and-click) |
| Citing sources, footnotes | [Citations and Notes](#citations-and-notes) |
| Template directory map | [File Layout](#file-layout) |
| Adding figures, `DEFAULTS`, knob panel | [How a Figure Gets Added](#how-a-figure-gets-added), [Recommended Visualization Libraries](#recommended-visualization-libraries) |
| System & process diagrams | [Diagrams](#diagrams) (plus `../diagram/SKILL.md`) |
| Author-inserted blocks & in-page editing | [Author-Added Content](#author-added-content-the--between-blocks-dev-only), [In-Place Prose Editing](#in-place-prose-editing-dev-only) |
| Shared git memory, comments & suggestions | [Git: the Shared Memory](#git-the-shared-memory-between-author-and-agent), [Authorship Feedback](#authorship-feedback-comments-from-the-rendered-page-dev-only), [Suggestions](#suggestions-changes-the-author-decides-on-dev-only) |
| Step-by-step project bootstrap & publishing | [Workflow When Building an Article](#workflow-when-building-an-article-with-this-skill), [Publishing](#publishing) |

## Core Principle: The Markdown Stays Pristine

Writers never see JSX, `import` statements, or framework tags in their
`.md` files. Everything they need to express is either standard
CommonMark or one of three directive flavors. If you find yourself
wanting to write `<Component>` in markdown, stop and pull that into a
figure component instead.

## The Three Directives

Authors have exactly three things to learn:

```md
:::figure{id=loss-landscape}
Optional caption goes here as markdown.
:::

The :term[gradient]{to=gradient-field} of the loss points uphill.

Step size matters: too small :inline-viz{kind=mini-spark value=0.15}
and you stall.
```

**Container directive** (`:::name{}`...`:::`) — block-level. Used for
figures that take their own paragraph. The id matches an entry in the
figure registry. Inner content becomes the caption — except a *leading*
heading (any level), which renders as the figure's **title** above the
figure:

```md
:::figure{id=loss-landscape lr=0.12}
### Descending a two-well surface
Drag to set a starting point; the path settles into the nearest minimum.
:::
```

Title and caption are ordinary markdown blocks inside the directive, so
both are editable in place exactly like body prose. The heading level
carries no meaning inside a figure (it styles to one consistent size);
only the first block counts — a heading later in the content stays in
the caption.

Math also works out of the box: `$\eta$` inline and `$$...$$` display
blocks render through remark-math + KaTeX (styles bundled from npm, no
CDN). It's standard markdown-math syntax, not a directive.

**Text directive — labeled** (`:name[label]{}`) — inline. Wraps a word
or phrase in prose. The most common use is `:term[word]{to=figure-id}`,
which makes the word a clickable button that highlights the linked
figure.

**Text directive — unlabeled** (`:name{}`) — also inline. The `[label]`
part is optional; when omitted, the directive renders as a stand-alone
inline element. Used for mid-paragraph visuals:
`:inline-viz{kind=mini-spark value=0.8}`. The `kind` attribute selects
which inline figure to render; all other attributes pass through as
props.

(There is also a `::name{}` leaf directive in remark-directive, but it
parses as a *block-level* element on its own line — not what you want
for an inline visual. Use the single-colon text directive form for
anything that should sit mid-paragraph.)

These come from `remark-directive`, which converts directives into AST
nodes our handler maps to dashed HTML tag names (`mn-figure`,
`mn-term`, `mn-inline-viz`). `react-markdown`'s `components` map then
renders those as React components.

## Interaction Model: Hover and Click

`<Term>` exposes two interactions:

- **Hover or focus** sets `hoveredTermRef` in the Zustand store. Linked
  figure gets a soft outline. No scrolling. The reader is just glancing.
- **Click** sets `pinnedTermRef`. Linked figure gets a strong outline
  and auto-scrolls into view. Clicking the same term again unpins;
  clicking a different term moves the pin; Escape clears it.

This two-tier model lets a reader skim with hover and commit with
click. It mirrors how Distill's `<dt-fn>` footnote chips work, and how
Bret Victor's *Tangle* highlights its bindings.

### Targeting parts of a figure

The `to` attribute uses dotted notation to target a specific element
WITHIN a figure, not just outline the whole figure:

```md
:term[gradient]{to=gradient-field.well}      → highlights the `well` part
:term[step size]{to=flow-diagram.update}     → highlights the `update` node
:term[loss]{to=loss-landscape}               → highlights the whole figure
```

A figure that wants part-level highlighting reads the store via
`useFigureHighlight('figure-id')` and inspects `activePart`:

```ts
const { activePart } = useFigureHighlight('flow-diagram')
// activePart === undefined → no term targets this figure
// activePart === null      → a term targets the whole figure (no .part)
// activePart === 'update'  → a term targets the `update` part
```

Figures that don't opt in just ignore the part suffix — the whole-figure
outline still fires. This is how `GradientField.tsx` (highlights a
cluster of arrows tagged `partId: 'well'`) and `FlowDiagram.tsx`
(highlights the diagram node whose spec id matches `activePart`) work
in the template.

When designing a figure, pick part-ids that read naturally in prose:
`flow-diagram.update`, not `flow-diagram.node3`.

One constraint: figure ids must not contain `.` — the first dot in a
`to=` reference separates the figure id from the part id.

## Citations and Notes

Two kinds of superscript, both standard in every still article.

**A citation names a source.** Write the key where the claim is, and put
the work in `content/references.json`:

```markdown
Momentum carries a fraction of the last update forward:cite[polyak1964].
Two at once: :cite[polyak1964;kingma2014].
```

```json
{
  "polyak1964": {
    "authors": "Boris T. Polyak",
    "title": "Some methods of speeding up the convergence of iteration methods",
    "venue": "USSR Computational Mathematics and Mathematical Physics 4(5)",
    "year": 1964,
    "url": "https://doi.org/10.1016/0041-5553(64)90137-5",
    "note": "optional: which section, or what it shows"
  }
}
```

Only `title` is required. The template does the rest: bracketed numbers
in order of first appearance, a hover preview of the entry (it stays
while the pointer is on it, so its link can be followed), and a
**References** list at the end of the article holding only the works
that were cited, in number order. A key with no entry shows in red on
the page during `npm run dev` and fails `npm run build` by name.

**A footnote is an aside.** Plain GFM, no file:

```markdown
The floor is 13px[^floor].

[^floor]: Measured from the rendered label, after the figure's scaling.
```

Footnotes get the same hover preview and are listed under **Footnotes**,
before the references.

When to use which, and when to use neither:

- Someone else's finding, method, dataset or number: **cite it**, at the
  sentence that leans on it. A number the article computes itself is
  shown by a figure or a table, and needs no citation.
- Detail a careful reader may want and most will skip (a caveat, a
  derivation, where a number came from in the project's own data): a
  **footnote**.
- A link the reader should follow now (a tool, a demo, the dataset's
  page) stays an ordinary inline link.
- A "Further reading" list of uncited works is prose under its own
  heading. The reference list is only what the article cites.

Use a real, checked entry for every key: the title, authors, venue and
year from the source itself, and a URL that resolves (a DOI or arXiv
link where there is one). An entry made from memory is a fabricated
citation; if the source cannot be checked, say so and leave the claim
uncited or cut it.

## File Layout

```
template/
  content/                   ← writers edit only here
    example.md
    diagrams.md              ← gallery of built-in diagram features
    figures/
      flow-diagram.json      ← author's diagram arrangement (see Diagrams)
      diagram-1.json         ← a browser-added diagram: spec + arrangement
    series/
      index.md
      01-gradient-descent.md
      02-momentum.md
  src/
    main.tsx
    App.tsx                  ← routing: / and /:slug (base-aware builds)
    store.ts                 ← Zustand: hover + pinned state
    components/
      Article.tsx            ← renders one article
      SeriesIndex.tsx        ← renders the cards list (with thumbnails)
      SeriesNav.tsx          ← series line above an article's title
      Cite.tsx               ← `:cite[key]`: a numbered link to its reference
      References.tsx         ← the reference list, written from what was cited
      NotePopover.tsx        ← hover preview for citations and footnotes
      Figure.tsx             ← container-directive handler + knob panel host
      FigureKnobs.tsx        ← dev-only parameter panel (DEFAULTS-driven)
      Term.tsx               ← text-directive handler
      InlineViz.tsx          ← unlabeled text-directive handler
      LazyIsland.tsx         ← visibility-gated hydration wrapper
      EditableBlock.tsx      ← per-block edit affordance (dev only)
      EditableField.tsx      ← title/lede frontmatter editing (dev only)
      SourceEditor.tsx       ← the raw-markdown textarea (dev only)
      EditChrome.tsx         ← undo toast, draft banner, HUD mount
      EditHelp.tsx           ← the "?" in the corner pill: the editing gestures
      BlockReorderLayer.tsx  ← Cmd-drag block reordering (dev only)
      InsertLayer.tsx        ← the "+" between blocks: text, diagram, image (dev only)
      AuthorshipHUD.tsx      ← feedback status + listener controls (dev only)
      CommentBox.tsx         ← 💬 comment composer (dev only)
      SuggestionInline.tsx   ← a suggestion drawn in place of its passage (dev only)
      SuggestionCards.tsx    ← card fallback: figures, passages that cross blocks (dev only)
      MoonshineFooter.tsx
    lib/
      directive-handler.ts   ← remark plugin: maps directives to tags
      citations.ts           ← `:cite[key]` numbering over content/references.json
      EditContext.tsx        ← edit state + offset-splice save pipeline
      blocks.ts              ← top-level block geometry for reordering
      bakedFigures.ts        ← loads content/figures/*.json bakes
      feedback.ts            ← typed client for the feedback endpoints
      FeedbackContext.tsx    ← feedback state (capabilities, comments, suggestions)
      suggestions.ts         ← suggestion locate + word-diff helpers
      rehype-suggestions.ts  ← swaps a suggested passage for <mn-suggestion> (dev only)
      useSuggestion.ts       ← accept / edit / reject logic
      types.ts
    figures/
      registry.ts            ← id → {component, height, wide, defaults, paramHints}
      Sparkline.tsx          ← D3 example, laid out at its measured width
      GradientField.tsx      ← plain SVG example
      LossLandscape.tsx      ← draggable figure: pull the path, the start follows
      StepSize.tsx           ← draggable figure: a slider with detents
      DiagramFigure.tsx      ← spec + arrangement → live SVG diagram
      FlowDiagram.tsx        ← example DiagramSpec on DiagramFigure
      TrainingSystem.tsx     ← example icon-tile DiagramSpec
      DiagramGallery.tsx     ← specs backing content/diagrams.md
      AuthoredDiagram.tsx    ← built-in kind=diagram: spec saved in its JSON
      builtin.ts             ← built-in figure kinds (no registry entry)
      drag/
        README.md            ← declarative dragging: patterns and rules
        DragFigure.tsx       ← frame for a draggable figure (scales to the column)
        Renderer.tsx         ← Dragology's renderer, with moonshine's fixes
        each.ts              ← lists inside a drawing
      diagram/
        spec.ts              ← DiagramSpec + BakedDiagram types
        glyphs.tsx           ← built-in 24-unit icon glyphs + registerGlyphs
        layout.ts            ← ELK auto-layout + merge with saved boxes
        bake.ts              ← lays diagrams out during `npm run build`
        metrics.ts           ← label widths for that (no browser to measure)
        geometry.ts          ← edge routes, groups, the reader frame
        draw.tsx             ← boxes, groups, arrows, notes as SVG
        text.ts              ← label measuring and wrapping
        DiagramArrange.tsx   ← dev-only full-screen diagram editor (lazy)
      lib/
        params.ts            ← attr→number/bool/string coercers
        useFigureWidth.ts    ← the figure's real width, and `narrow` for phones
        lossSurface.ts       ← constants shared between figures
      inline/
        MiniSpark.tsx        ← inline visual example
    styles/
      tokens.css             ← shared palette + type stack
      article.css            ← article + figure + term + edit-chrome styling
  velite.config.ts           ← schema for frontmatter; emits typed JSON
  vite.config.ts
  vite-plugin-moonshine-edit.ts      ← dev-only save endpoint + auto-commit
  vite-plugin-moonshine-feedback.ts  ← dev-only feedback & suggestions endpoints
  vite-plugin-moonshine-icons.ts     ← bundles only Tabler icons referenced in article
  vite-plugin-moonshine-layouts.ts   ← bakes diagram layouts at build time (drops ELK)
  moonshine.config.json      ← feedback.enabled kill switch (see below)
  tsconfig.json
  tsconfig.node.json
  index.html
  package.json
```

## How a Figure Gets Added

Three steps, in this order:

1. Drop a React component file in `src/figures/`. It can use D3,
   react-three-fiber, plain SVG, Canvas, WebGL, or the template's
   `DiagramFigure` — anything
   that fits in a React component. Default export, typed
   `(props: FigureProps)`.

2. Register it in `src/figures/registry.ts` under a stable id (no dots).
   Block figures go in `figures` as a metadata record:
   ```ts
   'your-new-figure': { component: YourFigure, height: 320, wide: true }
   ```
   `height` reserves vertical space before the figure lazily mounts (no
   layout shift, term-pin scroll lands correctly); `wide` breaks it out
   of the article column by default. The directive's own `wide` (or
   `wide=false`) attribute overrides it per use, and is what the
   author's **Wide** toggle writes. A figure's width is always one of
   these choices, never a side effect of its content. Inline figures go
   in `inlineFigures`.

3. Reference the id in markdown:
   ```md
   :::figure{id=your-new-figure}:::
   ```

The writer never sees step 1 or 2.

### Width: lay the figure out at the width it has

A reader's phone gives a figure about 300px. A fixed
`viewBox="0 0 680 400"` scaled into that turns 13px labels into 5px
ones, and nothing on a desktop shows it. Any figure with text in it
uses `useFigureWidth()` (`src/figures/lib/useFigureWidth.ts`):

```tsx
const { ref, width, narrow } = useFigureWidth()
const x = d3.scaleLinear([0, n], [narrow ? 32 : 48, width - 12])
return (
  <div ref={ref}>
    <svg viewBox={`0 0 ${width} ${H}`} width="100%" role="img" aria-label="…"
         style={{ fontSize: 'var(--mn-fig-text)' }}>
```

One unit is one pixel, so text is the size you wrote at every width,
desktop included. Set it with `var(--mn-fig-text)`, which is 13px.
`narrow` (under 520px, or the width you pass) is where the layout
changes instead of shrinking:

- fewer ticks, and shorter forms of long labels;
- row names above their bars instead of in a left margin;
- names on lines moved to an HTML legend that wraps;
- side-by-side panels stacked, each with its own `useFigureWidth()`;
- a wide drawing of boxes restacked top to bottom.

`Sparkline.tsx` is the worked example. `DiagramFigure` already does this
itself. A `DragFigure` scales its drawing and holds the text at 13px; if
the labels then collide, give it the measured size as well
(`drag/README.md`).

**Check it.** With the dev server running,
`node <skill>/scripts/check-diagrams.mjs <url> --strict` measures the
text of every SVG figure on the page at 360 to 1440px, and lists labels
under 13px, labels on top of each other and labels cut off. It does not
see text on a canvas or in HTML, so look at those yourself. A figure
that shows small text on purpose opts out with `data-mn-small-text` on
an element around it.

### Parameters: DEFAULTS + markdown attributes

Every directive attribute passes to the component as a prop (always a
string), plus an injected `figureId` — use `useFigureHighlight(figureId)`
rather than hardcoding the id, so highlighting can't fall out of sync
with the registry key.

Expose each figure's tunable values as an exported `DEFAULTS` const at
the top of the file, and parse incoming attributes against it with the
helpers in `src/figures/lib/params.ts`:

```ts
export const DEFAULTS = {
  lr: 0.08,  // gradient-descent step size (η)
  steps: 80, // max iterations
}

export default function LossLandscape(props: FigureProps) {
  const lr = num(props.lr, DEFAULTS.lr)
  const steps = num(props.steps, DEFAULTS.steps)
  ...
}
```

This gives the author two tweak surfaces that both stay visible to the
agent: override per-instance in markdown
(`:::figure{id=loss-landscape lr=0.15}`), or edit the `DEFAULTS` block
in code. Never bury a tunable as a magic number in render logic — if it
shapes what the reader sees, it belongs in `DEFAULTS`. Constants shared
by several figures (like the loss surface both example figures depict)
go in `src/figures/lib/` so the figures can't drift apart.

### The knob panel (dev only)

Register the `DEFAULTS` const in the figure's registry entry
(`defaults: lossLandscapeDefaults`) and the author gets a third tweak
surface for free: the edit button at the figure's bottom right (it
appears on hover, beside delete; **Cmd/Ctrl+click the figure** does the
same) during `npm run dev` opens a panel of controls generated from the DEFAULTS types — slider +
number input for numbers, checkbox for booleans, text for strings.
Changes apply to the live figure immediately; **Save to markdown**
rewrites the directive's attributes in the `.md` (through the same
conflict-checked, auto-committing save path as prose edits), writing
only values that differ from the defaults. The author dials in `lr` by
feel; the result lands in markdown where you can read it. Clicks on
the caption still open the prose editor; figures without registered
defaults explain how to opt in. Every figure's panel also has **Wide**
(toggles the `wide` attribute) and **Delete** (removes the block from
the markdown; undoable like any save); diagrams show **delete** in the
bar under them too.

Slider bounds come from the default's order of magnitude, and an
**integer default infers an integer step** (`rows: 10` slides 9, 10,
11 — never 10.3). When the heuristic guesses a range wrong, export
`PARAM_HINTS` next to `DEFAULTS` and register it as `paramHints`:

```ts
export const PARAM_HINTS = {
  lr: { min: 0.005, max: 0.5, step: 0.005 },
  startX: { min: -1, max: 1, step: 0.05 },
}
```

Hints win field by field over the heuristic. Use them for bounded
coordinates, parameters with a meaningful ceiling, or any place the
slider's feel matters — the paired number input stays unconstrained
either way.

## Recommended Visualization Libraries

The figure layer is open. But there are real choices to make per figure:

- **`DiagramFigure`** for node-link, system, and pipeline
  diagrams (see "Diagrams" below). You declare a small spec; the author
  arranges it; readers get a live diagram at the article's type size.
  Every node, group and edge has a stable id, so
  `:term[word]{to=diagram-id.node-id}` highlights one part inside the
  diagram. Choose it whenever you'd reach for Mermaid. Nodes are labelled
  boxes, or icon tiles with the label outside (`icon`); links can be
  coloured by what they carry (`family`) and one-way, two-way or
  undirected (`arrows`). `../diagram/SKILL.md` (at `skills/diagram/SKILL.md`
  from the plugin root) covers what a diagram
  should contain and how to match the ones an article already has. Authors can add
  their own diagrams with the **+** between blocks, built in the same
  editor.

- **D3 v7** for custom data visualization — scales, axes, force
  layouts, contours, anything where the existing `VISUALS.md`
  patterns apply. Inside a React component, treat the SVG element as
  D3-owned (use `useRef` + `useEffect`).

- **Plain SVG** for static diagrams or small figures where D3 would be
  overkill. The `GradientField.tsx` example shows this pattern.

- **Declarative dragging** (Dragology, `src/figures/drag/`) for anything
  a reader drags. Draw the figure as a function of its state, and for
  each draggable element say which states dragging it can reach:
  `d.vary(state, param('x'))` for a slider, `d.closest(orders)
  .withFloating()` for a reorderable list, `d.closest(detents).whenFar(
  d.vary(...))` for a slider that snaps to the values the prose names.
  Dragology works out the motion, snapping and drop animation. Its best
  trick: `d.vary` moves *whatever element is dragged* under the pointer,
  so readers can drag an output (a point on a computed path, where a
  step lands) and the inputs follow. `LossLandscape.tsx` and
  `StepSize.tsx` show both; read `src/figures/drag/README.md` (patterns
  and rules) before writing one. Prefer it to hand-written pointer
  handlers and `d3.drag`.

- **react-three-fiber** for 3D. Wrap heavy 3D figures in
  `<LazyIsland>` so they only boot when scrolled to.

- **Canvas / WebGL** when SVG element counts get past ~2,000.

- **Scroll-driven tours** when the explanation walks a reader across one
  rich visualization step by step: see `examples/os-taxonomy-map` in the
  moonshine repo for a clean `::::scrolly-tour` / `:::step` container
  directive pattern where card prose stays in markdown and camera choreography
  lives in a React component.

- **Avoid Mermaid.** It's tempting because of the declarative syntax,
  but its output can't be arranged by the author or targeted by terms.
  A `DiagramSpec` is just as quick to write.

## Diagrams

Node positions, framing, and the small annotations that make a diagram
read well are many-small-tweaks design work: people are good at it,
generated code is bad at it. The template splits a diagram in two:

- **Machine-owned semantics.** A figure file declares a `DiagramSpec`
  and hands it to `DiagramFigure`. Regenerate it freely:

  ```tsx
  const SPEC: DiagramSpec = {
    direction: 'RIGHT',                         // or 'DOWN'
    groups: [{ id: 'gpu', label: 'on the GPU box' }],
    nodes: [
      { id: 'chunks', label: 'parquet chunks', kind: 'data' },
      { id: 'embed', label: 'embedder', kind: 'accent', group: 'gpu',
        detail: 'all-MiniLM-L6-v2, batch 1024' },   // shown on hover
      { id: 'index', label: 'faiss index', kind: 'store', group: 'gpu' },
    ],
    edges: [
      { from: 'chunks', to: 'embed', animated: true },
      { from: 'embed', to: 'index', label: 'kNN' },
    ],
  }
  export default function Pipeline({ figureId }: FigureProps) {
    return <DiagramFigure figureId={figureId} spec={SPEC} />
  }
  ```

  Kinds: `process` (default), `data` (dashed), `store` (pill),
  `external` (dotted), `decision`, `accent` (tinted, for the node the
  prose is about), `note`. Ids are stable handles: they key the author's
  arrangement and are the part ids terms target (edges default to
  `from--to`; groups and author annotations by their ids). Rename an id
  only when the thing changed.

  **Icon tiles.** Give a node an `icon` and it is drawn as a tile: a
  rounded square holding a glyph, with the label outside it (the label is
  part of the node and moves with it). Use them for systems, where each
  node is a kind of thing (a service, a database, a person), and keep
  labelled boxes for nodes that are sentences.

  ```ts
  nodes: [
    { id: 'api', label: 'API', icon: 'service', tone: 'flow', badge: '3' },
    { id: 'db', label: 'Orders', icon: 'database', tone: 'data', labelSide: 'right' },
    { id: 'cache', label: 'Cache', icon: 'store', dashed: true },
  ],
  edges: [
    { from: 'api', to: 'db', label: 'reads, writes', family: 'data', arrows: 'both' },
  ],
  ```

  Node fields: `icon`, `labelSide` (`above`, `below`, `left`, `right`;
  by default below the tile, or to its right in a `DOWN` diagram),
  `tone` (the glyph's colour family), `badge`, `dashed`, and `row`
  (optional row number to stack a multi-row horizontal layout). An `icon` is one
  of three things:
  - a built-in glyph: `person`, `service`, `database`, `store`, `queue`,
    `document`, `function`, `key`, `browser`, `cloud`, `folder`, `gear`,
    `clock`, `bolt`, or one added with `registerGlyphs` from
    `diagram/glyphs`;
  - any Tabler icon (tabler.io/icons, over 5,000) as `tabler:<name>`,
    for example `tabler:flame`. Only the ones an article uses are bundled
    (`vite-plugin-moonshine-icons.ts` collects them from `src/figures/`
    and `content/`); a name that does not exist warns at build;
  - anything else is drawn as written, which is how an emoji is used:
    `icon: '🌾'`.

  A group takes `style` (`box` default, `corners`, `tint`, `dashed`),
  `tone`, and `row` (for stacking phase groups or aligned before/after
  tracks into separate left-to-right rows; independent rows with equal
  step counts align their columns and container widths automatically).
  Long horizontal chains without `row` hints also wrap automatically into
  short left-to-right rows once a single strip would exceed desktop
  reading width. Edge
  fields: `family` (the link's colour: `flow`, `data`, `control`,
  `access`, tokens `--dg-*` in `tokens.css`) and `arrows` (`end` default,
  `both`, `start`, `none`). A labelled link shows its direction in the
  label as well as at its end, and a label moves beside the line when the
  run is too short to show past it or when another label is in the way.
  A link meets a tile at the middle of
  its side. In the editor the author picks the icon (a built-in one, a
  typed emoji, or a search of the Tabler set), label side, colour and
  direction from the selection toolbar, and a box added to a diagram of
  tiles is a tile. `content/diagrams.md` in the template shows each of
  these plus multi-row phases, auto-wrapping, aligned comparisons,
  branching flows, and dense routing (`src/figures/DiagramGallery.tsx`).

- **Author-owned arrangement.** In `npm run dev`, the edit button at the
  diagram's bottom right (it and a delete button appear on hover, as on
  every figure) opens a full-screen editor built on direct
  manipulation, drawn by Dragology like the reader's diagram: drag boxes
  (8px grid, alignment guides; dropped inside a group's box, a box joins
  the group, dragged out it leaves, and the group grows to take it in as
  you drag), add a group with the Group tool (G) and set its boundary
  style and colour or remove it from its toolbar, drag the
  canvas to select, double-click the canvas for a new box, drag a box's
  side dot to another box to connect (or onto empty canvas for a new
  connected box), Tab for the next box in the flow, double-click (or
  Enter) to edit any label in place. Drag a selected arrow's end and the
  arrow re-routes live to the nearest side of any box; far from every
  side, it follows the pointer and snaps back if dropped there. Drag a
  selected arrow's label to slide it along the arrow (saved as
  `labelAt`). Undo, tidy and align animate from the old diagram to the
  new.
  A small toolbar above the selection holds the rest: a box's kind and
  hover text, an arrow's label, dashing, direction and delete, align and
  tidy (ELK) for several boxes. **B / T / N** place a box, text label or
  note; ⌘Z / ⇧⌘Z undo. The **reader frame** (what readers see) is always
  on the canvas: everything drawn (boxes, arrows, labels, notes) plus a
  margin per side, so it follows the diagram as it changes. Dragging any
  frame edge or corner sets that side's margin (negative crops); saved
  as `framePad`. Its tab says how the diagram fits the figure ("shrinks
  to 91%", or "too wide to read: readers get the narrow layout").
  **Wide / Narrow (phones)** hold two arrangements: wide is what readers
  normally see; narrow is for screens too small for it (below).
  **Column / Wide** sets the figure's width (the directive's `wide`
  attribute; wide figures break out up to ~1020px outer / ~970px inner on
  desktop) and draws live dashed container-width guides on the canvas
  (including a 324px phone guide on the Narrow tab) so you immediately see
  whether the diagram fits or will fall back to the narrow layout.
  **Save** (⌘S) writes `content/figures/<id>.json` through the same
  auto-committing save path as prose (last writer wins, no conflict
  check).

- **Structure edits move the spec into the JSON.** The author can add,
  rename, connect, restyle and delete boxes in the editor, on any
  diagram. Once they do, Save writes the whole spec into
  `content/figures/<id>.json` (`spec`, plus `specFrom`, a fingerprint of
  the code spec it started from), and from then on that copy is drawn:
  the spec in the figure code is ignored. The dev bar says "structure
  edited in the browser"; if the code spec changes afterwards it says so
  and offers **use code version** (which drops the JSON copy, keeping
  positions by id). Layout-only edits leave the code spec in charge.

Readers get a live SVG diagram built from both (drawn by Dragology, so a
screen that switches between the wide and narrow arrangements sees the
boxes move to their new places), drawn from the tokens so it follows
light/dark. Edges
run border to border, or orthogonally out of an author-chosen side; an
edge that would cross a node bows around the row. Nodes with `detail`
show it on hover or focus.

**Readability floor.** Node labels (in a box or beside a tile) are
15px at full size and never render below 13px (the caption size), at
any screen width. Link labels and group names are 13px at full size
and shrink with the diagram, to about 11px at the floor: an accepted
exception, since they are secondary to the node names. A diagram
wider than its figure (column or wide: always a choice, never
automatic), in order:

1. shrinks, but only down to the floor;
2. switches to its narrow arrangement if that reads larger: the
   author's saved one, or else an automatic top-to-bottom layout (or a
   compact 2–3 column grid for unconnected vocabularies; only when the
   diagram has no annotations, whose positions belong to the wide
   arrangement);
3. scrolls sideways at the floor, like a wide table, with a hint line.

`<skill>/scripts/check-diagrams.mjs <url>` measures rendered
label sizes (both boxes and icon tiles, and the text of every other SVG
figure on the page) at 360–1440px and checks for
label overlaps, text leaving the SVG, edge crossings away from endpoints,
missing captions, and phone scroll (`--strict` fails on geometry issues
as well as the 13px floor). A diagram that scrolls on phones is a sign to
arrange its Narrow tab (or to cut nodes).

When the agent changes a spec after the author arranged it, nothing
breaks: new nodes are laid out by ELK next to their arranged neighbours
(the dev bar says how many; the editor shows them dashed), removed ones
disappear with their edges, changed labels just render. ELK loads only
when some node has no saved position.

**Published articles do not ship ELK.** It is over a megabyte, so
`npm run build` lays out every diagram that still needs it (the wide
arrangement when some node was never placed, and the phone arrangement
when the author saved none) and the article carries the positions. The
build log says how many it laid out. Nothing is written to
`content/figures/`: the author's saved boxes still win, and a diagram
nobody arranged still re-flows when its spec changes, because a
build-time layout is used only for the exact spec it was made from. ELK
stays in the bundle, fetched only if needed, in two cases the log names:
the layout step failed, or a figure cannot render outside a browser
(it reads `window` or `document` while rendering, not in an effect), so
the build cannot tell whether it holds a diagram. A spec assembled at
run time has no build-time layout; give a diagram one fixed spec.

Rules for agents:

- Never edit the arrangement in `content/figures/*.json` (positions,
  sizes, sides, annotations, frame, narrow). It is the author's surface,
  like their prose.
- Before changing a diagram's spec, check its JSON for `spec`. If it is
  there (a `kind=diagram` figure, or one whose structure the author
  edited in the browser), that is the spec readers see: edit it there,
  not in the figure code, and only when a comment asks you to (add a
  box, rename, connect). Keep existing ids so the arrangement still
  applies; new nodes get placed automatically. If there is no `spec` in
  the JSON, the spec in the figure code is the one to edit.
- Keep diagrams editorial: roughly 3–12 nodes. Past that you're
  building a tool, not an article.
- For a figure that needs more than node-link (custom node rendering,
  live data inside nodes, boxes readers can drag), build on
  `diagram/draw.tsx` and `diagram/geometry.ts` inside a Dragology
  drawing (see `src/figures/drag/README.md`) rather than starting over.

## Author-Added Content: the "+" Between Blocks (dev only)

Hovering the gap between two top-level blocks (or after the last) shows
a **+**, notebook-style. It inserts, at that spot in the markdown:

- **Text**: a block written in place (any markdown, directives included).
- **Diagram**: opens the diagram editor on a starter diagram (two
  boxes and an arrow), the same editor as every other diagram (see
  Diagrams). Save writes `figures/diagram-N.json` (spec and arrangement
  together) and inserts `:::figure{id=diagram-N kind=diagram}`.
  `kind=diagram` is a built-in figure (`src/figures/builtin.ts`): no
  registry entry or figure file. Its edit button re-opens the
  editor. Readers get the same live diagram, readability floor
  included, as any `DiagramFigure`.
- **Image**: uploads to `public/media/` through
  `POST /__moonshine/upload` and inserts `![alt](media/name.png)`;
  `media/` paths resolve against the site base, so they work under a
  Pages subpath.

All three go through the conflict-checked save path and auto-commit like
any author edit, so the agent sees them in `git log`. The author can 💬
on the new block (Cmd/Ctrl+click a diagram for its comment button) to
ask the agent to extend or restyle it, or to rebuild it as a coded
figure.
Agents treat author-added content like author prose: change it only
when asked.

## Velite and Typed Metadata

`velite.config.ts` defines a Zod-flavored schema for the frontmatter of
every article. At build time (and in watch mode during `npm run dev`),
Velite reads `content/**/*.md`, validates each file, and emits typed
JSON into `.velite/`. The app imports it as `articles` from `#content`.

What this buys you:

- **Series indexes.** The cards on the index page render off the
  typed `articles[]` array. Add a new article file, save it, the
  index updates. No manual list to keep in sync.
- **Series navigation.** Derived once from `order` (`src/lib/series.ts`).
  An article in a series carries one line above its title: the series
  name (back to the index), "Part 2 of 5" (a menu of every part) and
  arrows to the parts either side. The footer repeats prev/next for the
  reader who finished. Nothing to write: give each file `series:` and
  `order:`.
- **Thumbnails.** `thumbnail:` in an article's frontmatter puts a still
  of its main figure on its index card (see "Thumbnails" below).
- **Validation.** A typo in `series:`, a missing `title:`, or a
  `:cite[key]` with no entry in `content/references.json` fails the
  build with a clear error (`velite --strict`), not a runtime undefined.
- **Cross-references.** You can extend the schema to validate that
  every `:term[word]{to=foo}` references a figure id that actually
  exists. Catch typos at build time.

What it costs:

- A second watch process (Vite plus Velite, run via concurrently).
- One config file.
- ~15 MB of node_modules.

For a single throwaway article it's modest overkill, but it scales up
gracefully. The template ships with it configured.

## Live-Reload Story

Two independent pipelines run during `npm run dev`:

1. **Velite watcher** re-emits `.velite/index.js` on any change in
   `content/**/*.md`. Vite picks up the new module and re-renders the
   article without losing scroll position.

2. **Vite + React Fast Refresh** hot-swaps any change in `src/**`.
   Editing a figure component keeps the rest of the page mounted, so
   you can iterate on a visualization without losing the interaction
   state on neighboring figures.

Edits on either side don't disturb the other. This is why we don't use
MDX — MDX would re-bundle the whole article on any prose change.

## In-Place Prose Editing (dev only)

During `npm run dev` the author can edit prose directly in the rendered
page — no jumping back to the `.md` file for small wording changes.

- **Hover a block** and a hairline appears in the left margin: it can be
  edited. **Hold Cmd/Ctrl** and the block under the pointer is tinted,
  with the hairline in the accent colour: that is what a click will open.
- **Cmd/Ctrl+click a block** (paragraph, heading, list, blockquote, or
  the title/lede) to open it. The rendered block is swapped for a
  textarea showing its *raw markdown* — directives like
  `:term[word]{to=fig}` and `:inline-viz{kind=…}` appear as source, so
  you edit exactly what's on disk.
- **Cmd/Ctrl+Enter** (or the **✓** save button, which sits in a floating
  control rail to the right of the editing box) writes the change back
  to the `.md` file; **Esc** cancels.
- **Reorder sections and figures.** Cmd/Ctrl+drag any block up or down to
  move it: the block lifts and follows the pointer while the others slide
  apart to show where it will land (declarative dragging over every
  possible order), and releasing rewrites the markdown. The open editor (and a
  figure's knob panel) also carry **↑ / ↓** buttons that move the block
  one step. Both act on whole top-level blocks — a paragraph, a heading,
  a `:::figure`, a `$$` math block — so editing a caption and pressing ↓
  moves the whole figure. Up/down folds in any unsaved textarea edit
  before moving.
- **On a tablet or phone** there is no modifier key, so a touch held in
  place stands in for it: **touch and hold a block** (about half a second,
  until it is tinted) and lift to open it; **keep holding and
  drag** to reorder; **touch and hold a figure** for its knob panel; **tap
  between two blocks** to show the "+". The editor's **×** button cancels.
  Text in the page cannot be selected by touch during `npm run dev`,
  because a long press is the edit gesture. In the diagram editor a finger
  on empty canvas moves the view and two fingers pinch to zoom; rename and
  delete from the bar above a selected box. Published articles are
  unaffected.
- One pill sits in the bottom-right corner: the agent's status, the
  suggestions switch when there are any, and a **?** whose tooltip lists
  these gestures. After each body
  save a transient **Undo** toast can restore the previous text (through
  the same conflict-checked save path). Title/lede and figure-layout
  saves aren't covered by the toast — the git history is their undo.
- Edits are safe against concurrent changes: if the agent edits the file
  while a block is open in the browser, the editor re-anchors when it
  can, parks the draft in a recovery banner when it can't, and the save
  endpoint rejects stale writes (409) rather than overwriting.

How it holds together:

- **Offsets, not DOM.** react-markdown hands each block component a hast
  `node` carrying `position.start.offset`/`end.offset` into the body
  string. Editing is a pure splice — `body.slice(0,start) + edited +
  body.slice(end)` — so a directive's source survives a round-trip
  untouched. We never serialize rendered HTML back to markdown.
- **Body vs frontmatter.** Body blocks splice into the markdown body;
  the title and lede patch the `title:`/`description:` frontmatter keys
  in place, leaving the rest of the frontmatter alone.
- **The write path.** `vite-plugin-moonshine-edit.ts` adds a
  `POST /__moonshine/save` middleware (`apply: 'serve'`) that preserves
  frontmatter and writes the file; Velite re-emits and the page
  hot-reloads. Velite's schema exposes a `path` field so the endpoint
  knows which file a block came from.
- **Static builds are inert.** Every affordance is gated on
  `import.meta.env.DEV`, which is `false` in `vite build`: no edit UI
  renders, and the `fetch` to the save endpoint is dead-code-eliminated
  from the bundle. The middleware never ships either. A static export is
  plain, read-only prose.

The pieces live in `src/lib/EditContext.tsx`, `src/components/
EditableBlock.tsx`, `EditableField.tsx`, and `SourceEditor.tsx`, wired up
in `Article.tsx`. Reordering adds `src/lib/blocks.ts` (parses the body
into top-level block ranges and rebuilds it in a new order) and
`src/components/BlockReorderLayer.tsx` (the Cmd-drag controller: it
draws clones of the blocks in a Dragology overlay for the drag); the
splice it produces goes through the same conflict-checked save path.

What's editable in place: paragraphs, headings, lists, blockquotes, the
title/lede — and **figure titles and captions**, because both are the
directive's inner content (a leading heading and the blocks after it),
rendered as ordinary markdown whose source offsets point into the file.
The directive line itself
(`:::figure{id=…}` and its attributes) and figure component code are not
editable in the browser — change those in the `.md` source or the
component files as usual.

## Git: the Shared Memory Between Author and Agent

The author edits prose in the browser; you (the agent) edit the same
files directly. Git is how the two surfaces stay aware of each other
without explicit handoffs:

- Every successful browser save **auto-commits** with a
  `moonshine-edit: <file> (<what>)` message (only when the project is
  its own git repository — the dev-only save endpoint checks).
- **Before you edit anything under `content/`**, check what the author
  changed since your last commit: `git log --oneline -- content/` and
  look for `moonshine-edit:` commits, then `git diff <your-last-commit>
  -- content/` to see their actual wording. **Author edits are
  authoritative.** Never regenerate or paraphrase a block the author
  touched; build around their words. If your planned change conflicts
  with theirs, show the conflict and ask.
- Commit your own changes as you work, with messages that aren't
  prefixed `moonshine-edit:`, so the boundary between surfaces stays
  legible in the log.
- The author's in-browser Undo only covers the most recent save; the
  commit history is the real undo. If the author asks to restore older
  wording, use git.

## Authorship Feedback: Comments From the Rendered Page (dev only)

Git carries edits the author *made*; the feedback loop carries changes they
want *you* to make. During `npm run dev` the author can hold Cmd/Ctrl, open a
prose block or a figure's knob panel, and hit **💬** to send you a comment
about that exact passage — "this is too hand-wavy," "make this figure start
zoomed out." Each comment is written as a file under `<project>/.feedback/`.

Comments **accumulate by default** — nothing is delivered until the author
asks. When they press **Address** in the HUD (or turn on auto-address), your
harness's **Stop hook** (Claude Code via `hooks/hooks.json`; Antigravity via
root `hooks.json`; a project needs no hook configuration) injects the pending
comments at a turn boundary and keeps the turn going until you handle them.
Delivery requests carry the article's authoring `sessionId`, so another active
session leaves them untouched. The author may also just ask you
directly (e.g. "address my moonshine comments on <project>") — in that case
drain the `.feedback/` inbox yourself following the same steps, but only if an
`address.json` sessionId is absent or matches your session ID
(`$CLAUDE_CODE_SESSION_ID` in Claude Code, or your Conversation ID in
Antigravity); delete the matching request file when you're done. For each comment:

1. Edit the referenced source file (`<project>/content/<target.path>`) — or the
   figure component / registry for a `figure` comment — to address the note.
   The comment carries an `excerpt` and an `anchorHash`; if the hash no longer
   matches the file, the prose moved, so locate the passage by `excerpt` rather
   than trusting stale offsets.
2. Record the outcome in the comment's own JSON file: set `status:"addressed"`,
   an ISO-8601 `addressedAt`, and a one-line `reply`. The reply surfaces back in
   the author's HUD next to their comment, so keep it short and factual.

If the author enables continuous auto-address, requests left while you're
parked at the prompt are covered by the idle listener — run
`/moonshine-listen` (uses `schedule` in Antigravity) or
`/loop /moonshine:moonshine-listen` (Claude Code) to keep ticking; it also
powers the HUD's live "listening / paused" status.

**Contract boundaries.** Only the per-comment `<id>.json` files are your shared
surface with the author. `heartbeat.json`, `control.json`, `address.json`, and
`adapter.json` in that directory are adapter-owned bookkeeping — never
hand-edit them (deleting a consumed `address.json` is part of the adapter's
job, not an edit). Skip any
comment whose `status` is `dismissed` (the author closed it). The full protocol,
including the reserved comment kinds not yet wired to UI, is specified in
`FEEDBACK.md`.

**Kill switch.** The whole subsystem is off when `moonshine.config.json` sets
`feedback.enabled: false`, or per-invocation with `MOONSHINE_FEEDBACK=off` in
the environment (which the dev server, the Stop hook, and the listener all
honor). This loop is still-only — shine articles have no feedback surface.

## Suggestions: Changes the Author Decides On (dev only)

The reverse of a comment. When a change is the author's call, propose it and
let them accept, edit or reject it in the page. Each suggestion is drawn in
place of the passage it refers to, as a diff, with your reason and the
accept, edit and reject buttons beside it in the margin; a switch in the HUD
(bottom right) shows and hides them. Keep `find` inside one block (one
paragraph, heading, list item): a suggestion that crosses blocks cannot be
drawn in place and falls back to a card under the first of them.

Propose, and do not apply, when:

- the passage is the author's own writing (`git log` shows a
  `moonshine-edit:` commit touching it), and they did not ask you to change it;
- the author asked for a review, an edit pass or a critique of an article
  they are developing, as opposed to asking you to fix something;
- the change alters a claim, a number, or what a figure shows, and you cannot
  establish the truth yourself. Use a remark (no `replace`) that says what is
  doubtful and what would settle it. The author can send a remark back to you
  as a comment, so phrase the note so that it also works as the instruction
  ("Label the table as an illustration, or replace the numbers with ones the
  figure computes").

Apply directly, as before, when the author asked for the change, when you are
addressing their comment, or when you are fixing your own draft before they
have read it.

Write the suggestions as a JSON array and hand it to the script, which
verifies each `find` against the file:

```bash
node <skill>/scripts/suggest.mjs <project> /path/to/suggestions.json --source "editing pass"
```
(From `skills/moonshine/`, the script is at `scripts/suggest.mjs`; from sibling skills like `critique`, use `../moonshine/scripts/suggest.mjs`.)

```json
[
  { "path": "example.md",
    "find": "direction to step — every arrow",
    "replace": "direction to step: every arrow",
    "note": "Em dash." },
  { "path": "example.md",
    "find": "| 0.01 | 1,840 | 0.0031 | converges slowly |",
    "note": "These rows were not produced by the figure above. Label the table as an illustration, or replace the numbers with ones the figure computes." }
]
```

Rules that make a suggestion worth the author's click:

- **One decision per suggestion.** Two unrelated fixes in one paragraph are two
  suggestions, so one can be accepted without the other. A sentence rewrite is
  one.
- **Smallest `find` that is unique.** The diff of `find` against `replace`
  stands in for the passage; a whole paragraph for a two-word change buries
  the change.
- **The note gives the reason, specifically**: which rule, what the reader
  loses, what the figure actually shows. "Clearer" is not a reason.
- **`replace` is finished prose** that already passes the Editing Pass. The
  author should be able to accept without editing.
- Suggestions on the same passage must not overlap. If one depends on
  another, make them one suggestion.

Then tell the author how many you left and where. Later, read the outcome
with `--list`: rejected suggestions and ones the author rewrote before
accepting show what they want, so do not re-propose a rejected change, and
match the rewrites in what you propose next. Accepted ones arrive in `git log`
as `moonshine-edit:` commits like any author edit. The record format and
endpoints are in `FEEDBACK.md`.

## Workflow When Building an Article With This Skill

This section is canonical — the `still` skill (`/still` in Antigravity,
`/moonshine:still` in Claude Code, `$still` in Codex) is a thin wrapper that
points here.
Follow the moonshine process from `SKILL.md` — story discovery first, no
skipping to code.
Once the outline is agreed:

1. **Bootstrap the project.**
   - Pick a kebab-case project name from the user's topic. Resolve the
     project root to `~/.agent/moonshine/<project-name>/`. If it already
     exists, ask the user whether to reuse, rename, or wipe before
     continuing.
   - Copy `template/` from the plugin into the project root, excluding
     artifacts the in-repo dev harness may have left behind — the
     compiled config mirrors would silently shadow the real `.ts`
     configs (Vite resolves `vite.config.js` first), and stale
     `.feedback/` files would be delivered as phantom comments in the
     new project:
     `rsync -a --exclude node_modules --exclude .velite --exclude dist
     --exclude '*.tsbuildinfo' --exclude .feedback
     --exclude vite.config.js --exclude vite.config.d.ts
     --exclude velite.config.js template/ <project-root>/`
   - Record which template it came from, so a later upgrade knows its
     starting point: write `<project-root>/.moonshine-template.json`
     with `{"version": <plugin version>, "commit": <short git sha of the
     plugin checkout, if any>}`.
   - `git init` the project and make an initial commit ("moonshine still
     scaffold"). The template ships a `.gitignore`. This powers the
     author/agent shared history described in "Git: the Shared Memory"
     below; if git isn't available, continue without it — everything
     still works, history just won't accrue.
   - Write `moonshine.meta.json` at the project root — this is what the
     moonshine directory (`directory/` in the plugin repo) shows on the
     article's card, and how a future session finds its way back to this
     conversation. Commit it with the article:

     ```json
     {
       "title": "<the article's working title>",
       "summary": "<1–2 sentences: the intent behind the article, from story discovery — why it exists, not just what it covers>",
       "sessionId": "<your session or conversation id>",
       "created": "<today, YYYY-MM-DD>"
     }
     ```

     In Claude Code, read `$CLAUDE_CODE_SESSION_ID`; in Antigravity, use your
     Conversation ID (from `<user_information>`). Leave `sessionId` out if
     neither is available. Update `title`/`summary` later if
     the article's focus shifts. The directory server adds a `port` field
     when it first starts the dev server — leave that alone.
   - Run `npm install` in the background — it takes about a minute and
     you can keep talking to the user while it goes.
   - Start the dev server in the background: `npm run dev`, or
     `npm run dev:lan` when the user browses from another device (binds
     `0.0.0.0`; mDNS hostnames like `http://<hostname>.local:5173` are
     allowed through Vite's host check). The server uses
     `strictPort: true` with default port 5173; set
     `MOONSHINE_PORT=<port>` in the environment to use another.
   - **Read the actual URL from Vite's stdout** — do not assume
     `localhost:5173`. Vite logs `➜  Local: http://...` once ready.
     If Vite failed (port collision under strictPort), surface the
     error and ask the user how to resolve it. Do NOT auto-open the
     URL — the user keeps the page open and refreshes manually.

2. **Open in browser.** The reader sees the example content. Don't
   delete it yet — it's the demonstration that everything works.
   It is scaffolding, though: see step 7.

3. **Write the first section.** Edit `content/example.md` (or create
   `content/your-topic.md` and delete the example). Use directives to
   place figures the writer wants. The figures don't need to exist
   yet — `<Figure>` shows a clear "no figure registered" placeholder.

4. **Build the first figure.** Pick the most important figure from
   the outline. Add it under `src/figures/` and register it. Confirm
   it appears in the article when its id is referenced.

5. **Iterate per-figure.** Open in browser, ask the user what to
   change, edit the figure file, watch HMR. Don't move to the next
   figure until this one teaches.

6. **Series, if planned.** The template ships with both modes wired up;
   there is no config switch. Single article → work in
   `content/example.md` (or your renamed file) and delete the
   `content/series/` folder. Series → create `content/series/index.md`
   and one `.md` per article in `content/series/`, and delete
   `content/example.md`. The root URL renders a series index when more
   than one article exists, and a single article when only one does.

7. **Remove the scaffolding once the first real figure exists.** The
   template's demonstration figures are there to show the mechanisms,
   and they have stayed registered in every project that was not told
   to remove them. Delete `content/example.md` (if you made your own
   file), `content/diagrams.md` and `content/series/`, the demo figure
   files (`GradientField`, `LossLandscape`, `StepSize`, `Sparkline`,
   `FlowDiagram`, `TrainingSystem`, `DiagramGallery`, `StepSize.css`
   and `lib/lossSurface.ts`),
   their entries in `src/figures/registry.ts`, the demo's
   `content/figures/flow-diagram.json`, the demo thumbnails in
   `public/media/thumbs/`, the four demo entries in
   `content/references.json`, and the README sections that
   describe them. Keep the infrastructure they demonstrate: `drag/`,
   `diagram/`, `DiagramFigure.tsx`, `lib/params.ts`,
   `lib/useFigureWidth.ts`. `npm run build`
   afterwards confirms nothing still imports them.

8. **Give each article a thumbnail** once its hero figure teaches (see
   "Thumbnails" below). With the dev server running:
   `node <skill>/scripts/thumbnail.mjs <project-root> --url <dev url>`.

9. **Verify before delivering.** The checkpoint in `SKILL.md` Phase 4
   applies in full: run `node <skill>/scripts/slop.mjs <project-root>`
   and iterate until it exits `0`, console clean, 360px and 1100px,
   light and dark, the Honest Figures pass. Check the built output
   (`npm run build && npx vite preview`), not only the dev server,
   since the reader never sees the dev chrome (including the dev-only
   Slop Lens wavy underlines, left-gutter DualDet passage heat, optional
   Slop Sans font preview, and one-click `Rewrite` comment button, which
   can also be toggled off with `MOONSHINE_SLOP=off` or `slop.enabled:
   false` in `moonshine.config.json`). A figure's own CSS goes
   in a stylesheet beside the figure (`src/figures/<name>.css`,
   imported by the component), not appended to `src/styles/article.css`,
   which the template upgrade replaces.

## Thumbnails

Every article gets a thumbnail, derived from its hero figure. It is the
picture on the article's card in a series index, and the natural image for
the landing page card or a link preview when the article is published. Make
it when the hero figure is done, and remake it if that figure changes
enough that the card would misrepresent the article.

It lives in `public/media/thumbs/` and the article names it in frontmatter:

```yaml
thumbnail: media/thumbs/02-momentum.png
```

Two ways to make one. Pick per article; a series reads best when its cards
agree.

- **A screenshot of the hero figure.** With the dev server (or
  `vite preview`) running:

  ```bash
  node <skill>/scripts/thumbnail.mjs <project-root> --url http://127.0.0.1:5173/
  ```

  It opens each article that has no `thumbnail:` yet, takes the first
  figure on the page without its title, caption or dev chrome, crops it to
  4:3 (a wide, short figure is padded above and below instead, so a
  diagram keeps both ends), writes `public/media/thumbs/<slug>.png` (480px wide) and sets the
  frontmatter. `--article <slug> --figure <id>` picks a different figure,
  `--force` retakes them all, `--wait <ms>` gives a simulation time to
  reach a frame worth showing. It needs `playwright-core` (set
  `PLAYWRIGHT_CORE` to an install if it isn't resolvable) and a Chromium
  from `~/.cache/ms-playwright`.
- **A stylized drawing of it.** A screenshot of a dense figure turns to
  grey mush at card size: a field of 200 thin arrows, a scatter of 5,000
  points, a diagram whose labels are the content. Draw those instead: an
  SVG (4:3, e.g. `viewBox="0 0 480 360"`) saved beside the others and
  named in `thumbnail:`. Derive it from the figure, with the same data or
  the same shape, the article's colours, a handful of thick marks, no
  text. A sine wave standing in for "embeddings" is decoration; ten of the
  figure's real arrows drawn large is a thumbnail.

Look at the index after making them. Each card should be recognizably its
article at 132px wide, in light and dark (an SVG with a transparent
background sits on the card's own; give a PNG a background that works on
both).

## Publishing

`npm run build` produces a static site in `dist/` — typecheck, Velite
validation, and Vite build in one step. The output is plain read-only
prose: every authoring affordance (editing, knobs, reorder, feedback)
is dev-only and absent from the bundle.

- **Served from a domain root** (Netlify, Vercel, `<user>.github.io`):
  deploy `dist/` as-is.
- **Served under a subpath** (a project Pages site, a directory on an
  existing server): build with `npm run build -- --base=/that/subpath/`.
  The router follows the base automatically. For deep links on GitHub
  Pages, the custom 404 must live at the **site root** (per-directory
  404 files never fire): a root `404.html` packs the path into `?/` and
  the template's `index.html` restores it before the app boots (the
  spa-github-pages pattern; `scripts/publish-example.sh` writes the
  root file).
- **Publishing an example to the moonshine repo's own Pages site**: use
  `scripts/publish-example.sh` in the plugin repo (see `DEVELOPING.md`),
  which does the base, title, and 404 steps and syncs into `docs/<slug>/`.
  If the build needs environment variables or must leave large assets
  out, record them in the project's `moonshine.publish.json` (see the
  script's header) so the next publish repeats them.

The static `<title>` in `index.html` is the template's generic one
(article titles are set at runtime); patch it in `dist/` after building
so link unfurls show the article title.

## The Moonshine Directory

The plugin repo ships a small LAN dashboard at `directory/` (see its
README): one stdlib-Python server that indexes every article under
`~/.agent/moonshine`, shows each card's `moonshine.meta.json`
(title, intent summary, authoring session), links running dev servers,
and can start a stopped article's dev server from the browser. If the
machine runs it, tell the user their article will appear there — it's
the durable way back to any article and its conversation. This is why
writing `moonshine.meta.json` at bootstrap matters: without it the card
falls back to frontmatter and loses the session linkage.

## What Not to Do

- **Don't put JSX in markdown.** If you reach for `<Component prop="x" />`,
  add a directive handler or extend the registry instead.
- **Don't use MDX.** It would let writers import components, breaking
  the pristine-markdown invariant.
- **Don't use Mermaid for diagrams.** Declare a `DiagramSpec` on
  `DiagramFigure` instead.
- **Don't hardcode colors in figure files.** Reference the CSS custom
  properties (`var(--accent)`, `var(--text-2)`) from `tokens.css`.
  Canvas and WebGL can't use `var()`: add the colour to `tokens.css`
  with a dark value and read it with `getComputedStyle`.
- **Don't scale a fixed `viewBox` that has text in it.** Use
  `useFigureWidth()` (see "Width" above). No text in a figure renders
  under 13px, at any width.
- **Don't trap the page scroll**: see "Phones and touch" in `VISUALS.md`.
- **Don't leave the demo figures registered** in a real article.
- **Don't mount heavy figures eagerly.** Wrap them in `<LazyIsland>`
  (the default `<Figure>` already does this).
- **Don't write KPI cards, status badges, or metric grids.** Same
  anti-slop rules as `SKILL.md`. This is still an article.

## Cross-References

- `SKILL.md` — story discovery, editorial principles, anti-slop checklist
- `VISUALS.md` — visualization patterns; applies inside figure components
  (see its "In a still project" preamble for the substrate differences)
- `FEEDBACK.md` — the authorship-feedback protocol in full
- `ARTICLE.md` — the shine reference; don't take scaffold, state
  coordination, or series mechanics from it. The palette and type stack
  live in this template's `src/styles/tokens.css`.
