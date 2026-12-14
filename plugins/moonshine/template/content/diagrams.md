---
title: Diagrams
description: What the built-in diagram can draw, plus layout and routing test cases.
tags:
  - diagrams
---

A diagram in a still article is a short spec in a figure file: the nodes,
the links between them, and the groups they sit in. The author arranges
it in the browser. During `npm run dev`, hover any figure here and the edit button at its
bottom right opens the editor; everything on this page can be changed there and
saved, including switching between **Column** and **Wide** widths with live
boundary guides on the canvas.

## The pieces on their own

A diagram does not need links. Before a system is drawn, a figure can
introduce its vocabulary: each kind of thing, with the icon that will
stand for it everywhere after. On a phone it collapses into a compact
grid instead of a single-column stack.

:::figure{id=dg-vocabulary}
Eight kinds of thing. The colour is the kind's family: blue for what
runs, green for what holds data, orange for what controls, purple for
access.
:::

## A system

Each node is a tile: an icon for the kind of thing it is, with its name
outside. The name belongs to the tile and moves with it. Links are
coloured by what they carry, and each label carries a mark for the
direction, so a label read alone still says who acts on whom. Wide
figures break out of the prose column on desktop so horizontal systems
stay horizontal instead of collapsing into narrow phone stacks.

:::figure{id=dg-system}
### An order, from the shop to the print partner
Blue links carry requests and green ones carry data. The two-headed link
is read and written. The dashed tile and link are a proofing step that
does not exist yet, and the badge counts four renderer workers. Hover the
renderer for a note.
:::

## Long processes in short rows

A process with six to twelve steps reads left to right in short rows, one
per phase, instead of one tall vertical column. Setting `row` on each phase
group stacks the phases while keeping each phase horizontal.

:::figure{id=dg-phases}
### Offline indexing feeds query-time retrieval in two four-step phases
Green marks data and blue marks runtime steps. The badge on Group rooms
shows 64 partitions built once offline; at query time the shortlist loads
that tile index and fetches only the top 50 candidates.
:::

Even without explicit `row` hints, a long horizontal chain automatically
wraps into balanced left-to-right rows once a single strip would exceed
desktop reading width.

:::figure{id=dg-autowrap}
### Eight ungrouped steps wrap automatically into two short rows
No `row` fields or saved positions are set on this spec. Automatic layout
splits the eight-step chain into two horizontal rows with a clear channel
for the return link between step 4 and step 5.
:::

## Comparing before and after

When comparing today's state with a proposal, show both at once in aligned
rows rather than hiding one behind a toggle. Independent rows with matching
step counts align their columns and container widths automatically.

:::figure{id=dg-compare}
### Checking schemas before queueing removes manual retries
Top row is today's flow (three retries per bad upload, ending in manual
triage); bottom row is the proposal, where invalid files stop before the
queue and workers run once.
:::

## Branches at different rates

Two things that happen on different schedules are separate branches from a
shared start, not one chain with a dashed link. Compact branching diagrams
fit inside the normal prose column without breaking out wide.

:::figure{id=dg-branches}
### Hourly map updates and monthly basis refits branch from the same rows
Blue shows the hourly append path into the live map; orange shows the
monthly refit path that rebuilds the store from scratch.
:::

## Fan-in and fan-out routing

When several links meet the same tile side, the router spreads their ports
in order so lines do not cross, and keeps labels clear of tiles and group
names.

:::figure{id=dg-dense-routing}
### Three event sources fan into one router and out to three sinks
Solid lines exist today; the dashed purple link and tile show a planned
audit archive. Two router instances carry the live traffic.
:::

## What a link can say

:::figure{id=dg-links}
One way, both ways, and no direction at all, which is right for a
relation such as "same region". A dashed link is permitted or planned,
and here it is purple because it is about access.
:::

## Boundaries

A group draws a boundary around its nodes: an account, a team, a
machine. In the editor the **Group** tool adds one, dragging a node across
the boundary moves it in or out, and the toolbar sets how the boundary
is drawn.

:::figure{id=dg-zones}
The four boundary styles, each in one colour family: an outline, corner
marks, a tinted area, and a dashed outline for something planned.
:::

## Any icon

A tile's icon can be one of the built-in glyphs, any emoji, or any of
the 5,000 Tabler icons, written `tabler:flame`. In the editor, type an
emoji into the icon field or type a word to search the Tabler set. Only
the icons an article uses are shipped to readers.

:::figure{id=dg-any-icon}
Emoji for grain, barrel and taster, and Tabler icons for the mash, the
still and the bottle. The taster's name sits to the right of its tile.
:::

## Labelled boxes

When a node is a sentence, a decision or a formula, an icon would only
get in the way. Leave `icon` off and the node is a box, in one of seven
kinds.

:::figure{id=dg-boxes}
A decision with a double border, the highlighted outcome, a store, an
external party with a dotted outline, and a note. The animated link is
the one the prose would be about.
:::
