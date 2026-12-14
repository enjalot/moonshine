import { createContext, useContext, type ReactNode } from 'react'

// Dev-only: what a figure component can do to its own block in the
// markdown. Provided by Figure.tsx in dev, null in production, so a
// figure (DiagramFigure's bar, its editor) can offer these in place.
export type FigureEdit = {
  id: string
  // Breaks out of the text column (.figure-wide): the `wide` attribute
  // on the directive, else the registry entry's default.
  wide: boolean
  setWide: (on: boolean) => Promise<void>
  // Remove the figure's block from the markdown (after a confirm).
  remove: () => Promise<void>
  // A figure with its own editor (a diagram) says what the figure's edit
  // button opens, and anything the author should know about its state.
  // Without one the button opens the parameter panel. Stable across
  // renders, so it is safe in an effect's dependencies.
  setEditor: (editor: FigureEditor | null) => void
}

export type FigureEditor = { edit: () => void; note?: ReactNode }

export const FigureEditContext = createContext<FigureEdit | null>(null)

export const useFigureEdit = () => useContext(FigureEditContext)
