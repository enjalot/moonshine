# Developing moonshine

How to work on the skill itself: run the template in-repo, see your changes
live, and extend the built-in functionality. This applies equally to human
contributors and coding agents working on this repo.

## Install the skill from your checkout

The plugin marketplace install gives you a snapshot; for development you want
the live skill to track your working tree:

```bash
# Claude Code (symlink tracks edits immediately)
rm -rf ~/.claude/skills/moonshine
ln -s "$(pwd)/plugins/moonshine" ~/.claude/skills/moonshine

# Antigravity (validate, then install from checkout; re-run install after edits)
agy plugin validate ./plugins/moonshine
agy plugin install ./plugins/moonshine
```

Opening this repository itself in Antigravity also auto-discovers
`plugins/moonshine` via `.agents/plugins.json`. Restart your session so
`/still`, `/shine` (Antigravity) or `/moonshine:still`, `/moonshine:shine`
(Claude Code) pick up changes.

## The dev harness: run the template in place

The `still` template at `plugins/moonshine/template/` is itself a runnable
project, and its example content (`content/example.md`, `content/series/`)
demonstrates every built-in feature: the three directives, term→figure
highlighting, the figure registry, and in-place prose editing. Run it directly
to develop against it:

```bash
cd plugins/moonshine/template
npm install
npm run dev          # localhost only
npm run dev:lan      # binds 0.0.0.0 for browsing from another device
```

With `dev:lan` on a LAN, open `http://<hostname>.local:5173` (mDNS hostnames
under `.local` are allowed through Vite's host check) or the machine's IP.

The dev server uses `strictPort: true`. If you already have an article project
running on 5173, give the harness its own port:

```bash
MOONSHINE_PORT=5180 npm run dev:lan
```

Two watchers run concurrently: Velite re-emits typed content on any
`content/**/*.md` change, and Vite hot-swaps anything under `src/`. Either
side reloads without disturbing the other.

> **Security note:** `dev:lan` exposes the dev server — including the
> `/__moonshine/save` and `/__moonshine/feedback` write endpoints — to your
> local network. Both apply the same content-type + `sec-fetch-site` guards,
> but use `dev:lan` only on networks you trust.

### The example content is the regression surface

When you add built-in functionality, demonstrate it in the example content
(`content/example.md` or the series). The harness page is how reviewers and
future contributors eyeball that everything still works; a feature that isn't
visible there is a feature that will silently break.

### Verify before pushing

```bash
cd plugins/moonshine/template
npm run typecheck    # tsc over src/ and the node-side configs
npm run build        # velite + tsc + vite build — must stay green
```

A production build must contain no edit affordances: everything is gated on
`import.meta.env.DEV` and the save middleware is `apply: 'serve'`. If you add
dev-only behavior, follow that pattern.

## Publishing an example to docs/

The GitHub Pages site (`https://enjalot.github.io/moonshine/`) serves the
`docs/` directory verbatim on every push to `main` (`.github/workflows/pages.yml`).
To publish a still article there:

```bash
scripts/publish-example.sh ~/.agent/moonshine/<project> <slug> ["Title"]
```

The script builds the project with `--base=/moonshine/<slug>/` (the template's
`BrowserRouter` reads the base from `import.meta.env.BASE_URL`), patches the
static `<title>` (derived from the article frontmatter for single-article
projects; pass it explicitly for series), syncs `dist/` into `docs/<slug>/`,
and (re)writes the root `docs/404.html` — GitHub Pages only honors a custom
404 at the site root, so deep links redirect through `?/` and the template's
`index.html` restores the path before the app boots.

A project whose large assets are hosted elsewhere (the moments map tiles live
in a storage bucket) records that in `<project>/moonshine.publish.json`:
`"env"` is exported for the build and `"exclude"` paths are left out of
`docs/<slug>/`. The script prints the published size and stops above 50 MB
(`MOONSHINE_PUBLISH_MAX_MB` overrides).

Two manual steps remain: add a card for the example to `docs/index.html`, and
commit `docs/` on `main`. Shine articles are single HTML files — copy them
into `docs/<slug>/` directly.

For an example that should also be reproducible, keep a clean still project
under `examples/<slug>/` and publish from that directory. Include the package
lock, markdown, figure source, and required public data; omit `node_modules/`,
`.velite/`, `dist/`, `.feedback/`, and project-local git history. Link both the
published article and its source from the example card.

## Releasing

The version lives in five files — keep them in lockstep:

- `package.json`
- `plugins/moonshine/.antigravity-plugin/plugin.json`
- `plugins/moonshine/.claude-plugin/plugin.json`
- `plugins/moonshine/.codex-plugin/plugin.json`
- `.claude-plugin/marketplace.json` (the plugin entry's `version`)

Bump all five in the release commit, validate with `agy plugin validate plugins/moonshine`, then tag it:

```bash
git tag v0.19.0 && git push origin v0.19.0
```

Marketplace installs pull from `main`, so the tag is for traceability, not
distribution.

## How template changes propagate

`/moonshine:still` copies `template/` into `~/.agent/moonshine/<project>/` at
bootstrap (excluding `node_modules/`, `.velite/`, `dist/`, `.feedback/`, and
the runtime-compiled config mirrors — see the rsync in `STILL.md`) and
records the plugin version in `.moonshine-template.json`. Existing projects
do **not** update when the template changes — they own their copy.

To bring one up to date, run the upgrade script. It reports first and
changes nothing until `--apply`:

```bash
node plugins/moonshine/scripts/upgrade-still.mjs ~/.agent/moonshine/<project>
node plugins/moonshine/scripts/upgrade-still.mjs ~/.agent/moonshine/<project> --apply
cd ~/.agent/moonshine/<project> && npm install && npm run build
```

It uses this repo's git history as the list of every template version a
project could have copied:

- **Template infrastructure** (`src/components`, `src/lib`, `src/styles`,
  the diagram code, configs, Vite plugins) that is byte-identical to some
  earlier template version is replaced. Customized files get a three-way
  merge against the closest earlier version; a conflicted merge is written
  as `<file>.upgrade-merge` and left for you. Files the template added are
  copied in; files it deleted are removed only if unchanged.
- **`.gitignore` and stylesheets** merge by line where git would conflict:
  lines you and the template both added at the same spot are both kept, and
  a palette you recoloured in `tokens.css` keeps your values and gains the
  template's new tokens.
- **`package.json`** dependencies and scripts are merged key by key. A
  dependency the template dropped stays if your own figures still import it.
- **The figure registry's types** (`ParamHint`, `FigureEntry.paramHints`)
  are added to an older `src/figures/registry.ts`; its entries are yours.
- **Author data that changed shape** is migrated: pre-0.9 diagram saves
  (`layout` + `viewport`) become `nodes` positions, and the viewport is
  dropped (its zoom is what shrank labels; sizes are measured from the
  labels). Even without the script, the reader accepts the old shape.
- **Figure code on an old API** is reported, not rewritten: a figure still
  calling `DiagramFigure` with `nodes`/`edges` props keeps rendering
  through a compatibility layer until someone converts it to a
  `DiagramSpec`.

Article content, figures, registry entries, `moonshine.config.json` and
`public/` are never touched. Commit your work first so the upgrade lands as
one reviewable diff: `--apply` refuses when tracked files have uncommitted
changes, or when it would overwrite an untracked file. Other untracked
files are fine. A project that is not a git repository gets a warning to
copy the folder first. Then check every diagram:

```bash
node plugins/moonshine/scripts/check-diagrams.mjs http://localhost:5173/ --strict  # labels ≥ 13px at 360–1440px, no overlaps or clipped text
```

The script needs `playwright-core` (set `PLAYWRIGHT_CORE` to an install if
it isn't resolvable) and a Chromium from `~/.cache/ms-playwright`.

## Repo map

```
plugins/moonshine/
  .antigravity-plugin/  Antigravity plugin manifest
  .claude-plugin/       Claude Code plugin manifest
  .codex-plugin/        Codex plugin manifest
  assets/               plugin logo (logo.svg)
  SKILL.md              editorial process, story discovery, anti-slop, pedagogy
  EDITORIAL.md          editorial tone, 9-step Editing Pass, banned shapes, slop repair
  ARTICLE.md            single-file HTML scaffold (the `shine` substrate)
  VISUALS.md            D3 patterns, interaction, rendering decisions
  STILL.md              the structured project: directives, registry, diagrams, editing
  FEEDBACK.md           authorship-feedback protocol (web ⇄ harness ABI)
  skills/               moonshine/ (symlinks to canonical docs & scripts) +
                        still/, shine/, diagram/, critique/, moonshine-listen/
  hooks.json            Antigravity root lifecycle hooks (Stop hook)
  hooks/hooks.json      Claude Code plugin hooks (Stop hook)
  adapters/             per-harness feedback adapters (antigravity/, claude-code/)
  template/             the runnable still project (see below)
  scripts/              suggest.mjs (leave in-page suggestions),
                        slop.mjs (lint prose against SlopSans phrases/templates, DualDet passage ranker, and EDITORIAL.md),
                        thumbnail.mjs (an article's thumbnail from its hero figure),
                        check-diagrams.mjs (label sizes, overlaps and crossings in every SVG figure, phone to desktop),
                        upgrade-still.mjs (bring a project up to the template)
.agents/plugins.json    Antigravity workspace plugin discovery for this repo
docs/                   published example articles (GitHub Pages)
examples/               source-backed example projects (moonshine-guide, os-taxonomy-map)
scripts/                publish-example.sh
```

Skill behavior lives in the markdown files; runtime behavior lives in the
template. Most improvements touch both: implement in the template, then
document the convention in `STILL.md` so the agent uses it when building
articles.

## Extending the template

**A new figure** — drop a component in `src/figures/`, register it in
`src/figures/registry.ts`, reference it from markdown with
`:::figure{id=your-id}`. This is the same path articles use; see "How a
Figure Gets Added" in `STILL.md`.

**A new directive** — `src/lib/directive-handler.ts` maps remark-directive
nodes to `mn-*` tag names; `src/components/Article.tsx` maps those tags to
React components. Add the mapping in both places and a component to handle it.
Keep the author-facing grammar small: three directive flavors is a feature,
not a limitation.

**The edit pipeline** — in-place prose editing spans
`src/lib/EditContext.tsx` (state + splice), `src/components/EditableBlock.tsx`
/ `EditableField.tsx` / `SourceEditor.tsx` (UI), and
`vite-plugin-moonshine-edit.ts` (the dev-only save endpoint). The invariant to
preserve: edits are pure offset splices into the markdown body — never
serialize rendered output back to markdown.

**The feedback subsystem** — the author↔agent comment loop (`FEEDBACK.md` is
the spec). Web side: `vite-plugin-moonshine-feedback.ts` (dev-only endpoints,
gated behind `moonshine.config.json → feedback.enabled` / `MOONSHINE_FEEDBACK`),
`src/lib/feedback.ts` + `src/lib/FeedbackContext.tsx` (typed client + React
state), and `src/components/AuthorshipHUD.tsx` / `CommentBox.tsx` (UI, mounted
from `EditChrome`). Suggestions (agent → author) share the plugin and the
directory: `scripts/suggest.mjs` writes `.feedback/suggestions/*.json`,
`src/lib/rehype-suggestions.ts` swaps each passage for an `<mn-suggestion>`
element that `src/components/SuggestionInline.tsx` draws in place
(`SuggestionCards.tsx` is the card fallback for figures and passages that
cross blocks; `src/lib/useSuggestion.ts` is the verdict logic both share), and
the HUD carries the on/off switch. Harness side: Claude Code
uses `hooks/hooks.json` + `adapters/claude-code/hooks/moonshine-stop.sh`,
Antigravity uses root `hooks.json` + `adapters/antigravity/hooks/moonshine-stop.sh`,
and both share `skills/moonshine-listen/` for the idle heartbeat/control loop.
The invariant:
**the two sides never call each other** — they share a directory of JSON files
under `<project>/.feedback/`. A new harness adapter implements the four verbs in
`FEEDBACK.md` and touches nothing in `src/`. Like the edit endpoint, the whole
subsystem is `apply: 'serve'` + `import.meta.env.DEV`-gated, so a production
`vite build` ships no feedback surface at all.

**Styles** — shared palette and type stack live in `src/styles/tokens.css`;
figures reference the CSS custom properties (`var(--accent)`, `var(--text-2)`)
rather than hardcoding colors.

## Working on the skill documents

`SKILL.md` is the canonical editorial process (with prose-craft details in
`EDITORIAL.md`). `STILL.md` is canonical for the structured project. The thin
entry wrappers in `skills/still/` and `skills/shine/` point at those canonical
files — when workflow details change, update the canonical doc, not the
wrappers. If a doc claims behavior, the template must actually behave that way;
doc/code drift is treated as a bug. Keep `SKILL.md` under 24 KB so Antigravity
loads it without truncation (checked by `agy plugin validate`).
