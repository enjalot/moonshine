import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { EDIT_ENABLED, fnv1a, useEdit } from './EditContext'
import {
  anchorOffset,
  DISABLED_CAPABILITIES,
  dismissComment,
  fetchCapabilities,
  fetchComments,
  postComment,
  postControl,
  requestAddress as postAddress,
  type Capabilities,
  type Comment,
  type CommentTarget,
  type ListenMode,
} from './feedback'
import {
  fetchSuggestions,
  resolveSuggestion,
  type Suggestion,
  type SuggestionStatus,
} from './suggestions'
import {
  analyzeSlop,
  ensureSlopFontLoaded,
  type SlopFlaggedBlock,
  type SlopReport,
} from './slop'

// React state layer over feedback.ts and slop.ts: polls capabilities + comments,
// evaluates dev-only SlopSans + EDITORIAL.md prose flags on the live body, holds
// the in-progress comment draft, and exposes the mutations the HUD and blocks
// call. All gated on EDIT_ENABLED so production builds never poll or render any
// of it.

const POLL_MS = 4000
const SHOW_SUGGESTIONS_KEY = 'moonshine-show-suggestions'
const SHOW_SLOP_KEY = 'moonshine-show-slop'
const SLOP_FONT_KEY = 'moonshine-slop-font'
const SLOP_EMDASH_KEY = 'moonshine-slop-emdash'

function readBoolPref(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    return raw !== '0'
  } catch {
    return fallback
  }
}

function writeBoolPref(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? '1' : '0')
  } catch {
    // storage unavailable: toggle still works for this page load
  }
}

type FeedbackContextValue = {
  caps: Capabilities
  comments: Comment[]
  refresh: () => Promise<void>
  // The comment box is open against this target, or null when closed.
  draftTarget: CommentTarget | null
  startComment: (target: CommentTarget) => void
  cancelComment: () => void
  submitComment: (text: string) => Promise<void>
  setMode: (mode: ListenMode) => Promise<void>
  dismiss: (id: string) => Promise<void>
  requestAddress: () => Promise<void>
  // HUD panel open state lives here so per-block comment badges can open it.
  hudOpen: boolean
  setHudOpen: (open: boolean) => void
  // Suggestions an agent left for the author (every status, every article;
  // consumers filter). `showSuggestions` is the HUD toggle that reveals the
  // in-page cards; it is remembered per browser and defaults to on.
  suggestions: Suggestion[]
  showSuggestions: boolean
  setShowSuggestions: (show: boolean) => void
  decideSuggestion: (id: string, status: SuggestionStatus, appliedText?: string) => Promise<void>
  // Dev-only Slop Lens state (SlopSans + EDITORIAL.md detector) and comment action.
  slop: SlopReport | null
  showSlop: boolean
  setShowSlop: (show: boolean) => void
  useSlopFont: boolean
  setUseSlopFont: (use: boolean) => void
  slopEmDash: boolean
  setSlopEmDash: (on: boolean) => void
  isBlockQueuedForRewrite: (block: { start: number; end: number }) => boolean
  queueSlopRewrite: (blocks: SlopFlaggedBlock[]) => Promise<number>
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null)

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { body, path } = useEdit()
  const [caps, setCaps] = useState<Capabilities>(DISABLED_CAPABILITIES)
  const [comments, setComments] = useState<Comment[]>([])
  const [draftTarget, setDraftTarget] = useState<CommentTarget | null>(null)
  const [hudOpen, setHudOpen] = useState(false)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [showSuggestions, setShow] = useState(() => readBoolPref(SHOW_SUGGESTIONS_KEY, true))

  const [slop, setSlop] = useState<SlopReport | null>(null)
  const [showSlop, setShowSlopState] = useState(() => readBoolPref(SHOW_SLOP_KEY, true))
  const [useSlopFont, setUseSlopFontState] = useState(() => readBoolPref(SLOP_FONT_KEY, false))
  const [slopEmDash, setSlopEmDashState] = useState(() => readBoolPref(SLOP_EMDASH_KEY, true))

  // Hold the latest "is the subsystem enabled?" answer in a ref so the poll
  // loop can keep running at a steady cadence without re-subscribing.
  const enabledRef = useRef(false)

  const refresh = useCallback(async () => {
    if (!EDIT_ENABLED) return
    const next = await fetchCapabilities()
    enabledRef.current = next.enabled
    setCaps(next)
    setComments(next.enabled ? await fetchComments() : [])
    setSuggestions(next.enabled ? await fetchSuggestions() : [])
  }, [])

  useEffect(() => {
    if (!EDIT_ENABLED) return
    void refresh()
    const t = setInterval(() => void refresh(), POLL_MS)
    return () => clearInterval(t)
  }, [refresh])

  useEffect(() => {
    if (!EDIT_ENABLED) return
    const ctrl = new AbortController()
    void analyzeSlop(body, { emDash: slopEmDash, signal: ctrl.signal }).then((res) => {
      if (!ctrl.signal.aborted) setSlop(res)
    })
    return () => ctrl.abort()
  }, [body, slopEmDash])

  useEffect(() => {
    if (!EDIT_ENABLED) return
    if (useSlopFont) ensureSlopFontLoaded()
    document.documentElement.toggleAttribute('data-slop-font', useSlopFont)
    return () => document.documentElement.removeAttribute('data-slop-font')
  }, [useSlopFont])

  const isBlockQueuedForRewrite = useCallback(
    (block: { start: number; end: number }) => {
      return comments.some((c) => {
        if (c.status !== 'pending' && c.status !== 'delivered') return false
        if (c.target.path !== path) return false
        const pos = anchorOffset(c, body)
        return pos !== null && block.start <= pos && pos < block.end
      })
    },
    [comments, path, body],
  )

  const queueSlopRewrite = useCallback(
    async (blocksToQueue: SlopFlaggedBlock[]) => {
      if (!EDIT_ENABLED || !caps.enabled) return 0
      const hash = fnv1a(body)
      let queued = 0
      for (const blk of blocksToQueue) {
        if (isBlockQueuedForRewrite(blk)) continue
        await postComment(
          {
            kind: 'block',
            path,
            range: [blk.start, blk.end],
            excerpt: blk.excerpt,
            anchorHash: hash,
          },
          blk.comment,
        )
        queued++
      }
      if (queued > 0) {
        await postAddress()
        await refresh()
      }
      return queued
    },
    [caps.enabled, body, path, isBlockQueuedForRewrite, refresh],
  )

  const value: FeedbackContextValue = {
    caps,
    comments,
    refresh,
    draftTarget,
    startComment: (target) => setDraftTarget(target),
    cancelComment: () => setDraftTarget(null),
    submitComment: async (text) => {
      if (!draftTarget) return
      await postComment(draftTarget, text)
      setDraftTarget(null)
      await refresh()
    },
    setMode: async (mode) => {
      await postControl(mode)
      await refresh()
    },
    dismiss: async (id) => {
      await dismissComment(id)
      await refresh()
    },
    requestAddress: async () => {
      await postAddress()
      await refresh()
    },
    hudOpen,
    setHudOpen,
    suggestions,
    showSuggestions,
    setShowSuggestions: (show) => {
      setShow(show)
      writeBoolPref(SHOW_SUGGESTIONS_KEY, show)
    },
    decideSuggestion: async (id, status, appliedText) => {
      await resolveSuggestion(id, status, appliedText)
      setSuggestions((all) => all.map((x) => (x.id === id ? { ...x, status } : x)))
    },
    slop,
    showSlop,
    setShowSlop: (show) => {
      setShowSlopState(show)
      writeBoolPref(SHOW_SLOP_KEY, show)
    },
    useSlopFont,
    setUseSlopFont: (use) => {
      setUseSlopFontState(use)
      writeBoolPref(SLOP_FONT_KEY, use)
    },
    slopEmDash,
    setSlopEmDash: (on) => {
      setSlopEmDashState(on)
      writeBoolPref(SLOP_EMDASH_KEY, on)
    },
    isBlockQueuedForRewrite,
    queueSlopRewrite,
  }

  return <FeedbackContext.Provider value={value}>{children}</FeedbackContext.Provider>
}

export function useFeedback(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext)
  if (!ctx) {
    throw new Error('useFeedback must be used within a FeedbackProvider')
  }
  return ctx
}
