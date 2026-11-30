import type { ComponentType } from 'react'
import GridAndCube, { DEFAULTS as gridAndCubeDefaults, PARAM_HINTS as gridAndCubeHints } from './GridAndCube'
import MarkSize, { DEFAULTS as markSizeDefaults, PARAM_HINTS as markSizeHints } from './MarkSize'
import Tumble, { DEFAULTS as tumbleDefaults, PARAM_HINTS as tumbleHints } from './Tumble'
import Wiggle, { DEFAULTS as wiggleDefaults, PARAM_HINTS as wiggleHints } from './Wiggle'
import Cutaway, { DEFAULTS as cutawayDefaults, PARAM_HINTS as cutawayHints } from './Cutaway'
import Room, { DEFAULTS as roomDefaults, PARAM_HINTS as roomHints } from './Room'
import Fly, { DEFAULTS as flyDefaults, PARAM_HINTS as flyHints } from './Fly'
import Scaling, { DEFAULTS as scalingDefaults } from './Scaling'
import Tesseract, { DEFAULTS as tesseractDefaults, PARAM_HINTS as tesseractHints } from './Tesseract'
import FindCell, { DEFAULTS as findCellDefaults, PARAM_HINTS as findCellHints } from './FindCell'
import CompareCells, { DEFAULTS as compareCellsDefaults, PARAM_HINTS as compareCellsHints } from './CompareCells'
import ShapeVsPosition, { DEFAULTS as shapeVsPositionDefaults, PARAM_HINTS as shapeVsPositionHints } from './ShapeVsPosition'
import MeasureRule from './MeasureRule'
import Patch from './Patch'
import FourthAxis, { DEFAULTS as fourthAxisDefaults, PARAM_HINTS as fourthAxisHints } from './FourthAxis'

// The registry is the seam between writers and developers. Authors
// reference figures by id in markdown — never by import. To add a figure:
//   1. Drop a component file in src/figures/
//   2. Register it here under a stable id (ids must not contain ".")
//   3. Use that id in markdown: :::figure{id=your-new-figure}:::
//
// Block figures appear as their own section. Inline figures render
// mid-paragraph. Both kinds receive every directive attribute as a prop:
//   :::figure{id=loss-landscape lr=0.15}  →  props { figureId, lr: "0.15" }
// Attributes arrive as strings; parse them with the helpers in
// lib/params.ts against a DEFAULTS const exported at the top of the
// figure file. That const is the figure's tweakable surface — authors
// override per-instance in markdown, or edit the DEFAULTS in code.

// Props every block figure receives from <Figure>.
export type FigureProps = {
  // The registry id this figure was referenced under. Pass it to
  // useFigureHighlight(figureId) so term→part highlighting can't fall
  // out of sync with the registry key or the markdown id.
  figureId: string
} & Record<string, unknown>

// Explicit slider bounds for a numeric parameter in the knob panel.
// Without a hint, bounds come from the default's magnitude, and an
// integer default infers an integer step.
export type ParamHint = {
  min?: number
  max?: number
  step?: number
}

export type FigureEntry = {
  component: ComponentType<FigureProps>
  // Vertical space (px) reserved before the figure lazily mounts.
  // Prevents layout shift and makes term-pin auto-scroll land correctly
  // for below-fold figures. Estimate generously; exact is not required.
  height?: number
  // Break out of the article column (maps to the .figure-wide class).
  wide?: boolean
  // The figure's exported DEFAULTS. Registering them here powers the
  // dev-only knob panel (Cmd/Ctrl+click the figure): controls are
  // generated from these values' types, and tweaks write back into the
  // directive's attributes in the markdown.
  defaults?: Record<string, number | boolean | string>
  // Optional per-parameter slider bounds (the figure's exported
  // PARAM_HINTS). Use when the magnitude heuristic gets a range wrong —
  // e.g. a coordinate that should run [-1, 1].
  paramHints?: Record<string, ParamHint>
}

export const figures: Record<string, FigureEntry> = {
  'grid-and-cube': { component: GridAndCube, height: 420, defaults: gridAndCubeDefaults, paramHints: gridAndCubeHints },
  'measure-rule': { component: MeasureRule, height: 240 },
  'mark-size': { component: MarkSize, height: 480, defaults: markSizeDefaults, paramHints: markSizeHints },
  tumble: { component: Tumble, height: 480, defaults: tumbleDefaults, paramHints: tumbleHints },
  wiggle: { component: Wiggle, height: 480, defaults: wiggleDefaults, paramHints: wiggleHints },
  cutaway: { component: Cutaway, height: 480, defaults: cutawayDefaults, paramHints: cutawayHints },
  room: { component: Room, height: 560, defaults: roomDefaults, paramHints: roomHints },
  fly: { component: Fly, height: 480, defaults: flyDefaults, paramHints: flyHints },
  scaling: { component: Scaling, height: 520, defaults: scalingDefaults },
  tesseract: { component: Tesseract, height: 640, defaults: tesseractDefaults, paramHints: tesseractHints },
  'find-cell': { component: FindCell, height: 640, defaults: findCellDefaults, paramHints: findCellHints },
  'compare-cells': { component: CompareCells, height: 560, defaults: compareCellsDefaults, paramHints: compareCellsHints },
  'shape-vs-position': { component: ShapeVsPosition, height: 620, defaults: shapeVsPositionDefaults, paramHints: shapeVsPositionHints },
  'fourth-axis': { component: FourthAxis, height: 600, defaults: fourthAxisDefaults, paramHints: fourthAxisHints },
}

export const inlineFigures: Record<string, ComponentType<Record<string, unknown>>> = {
  patch: Patch,
}
