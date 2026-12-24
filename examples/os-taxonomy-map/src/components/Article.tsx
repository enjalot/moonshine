import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import remarkDirective from 'remark-directive'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import rehypeTables from '../lib/rehype-tables'
import rehypeSuggestions from '../lib/rehype-suggestions'
import rehypeSlop from '../lib/rehype-slop'
import { locate } from '../lib/suggestions'
import { Link } from 'react-router-dom'
import directiveHandler from '../lib/directive-handler'
import { useArticleStore } from '../store'
import Figure from './Figure'
import Term from './Term'
import InlineViz from './InlineViz'
import ScrollyTour from './ScrollyTour'
import Step from './Step'
import EditableBlock from './EditableBlock'
import EditableField from './EditableField'
import SuggestionInline from './SuggestionInline'
import SlopMark from './SlopMark'
import SeriesNav from './SeriesNav'
import Cite from './Cite'
import References from './References'
import NotePopover from './NotePopover'
import EditChrome from './EditChrome'
import BlockReorderLayer, { reorderInFlight } from './BlockReorderLayer'
import InsertLayer from './InsertLayer'
import MoonshineFooter from './MoonshineFooter'
import { EDIT_ENABLED, EditProvider, fnv1a } from '../lib/EditContext'
import { FeedbackProvider, useFeedback } from '../lib/FeedbackContext'
import { topLevelBlocks } from '../lib/blocks'
import { seriesPlace } from '../lib/series'
import { citeOrder, CiteOrderContext } from '../lib/citations'
import { animateVerticalReorder } from '../lib/reorderTransition'
import type { ArticleData } from '../lib/types'

type Props = {
  article: ArticleData
  all: ArticleData[]
}

// Block-level tags that get the editable wrapper so a Cmd/Ctrl+click opens
// the raw markdown for that block. Inline tags and our directive components
// are left alone — editing is always block-granular. Every tag points at
// the same EditableBlock, which reads the real tag from the hast node.
const editableComponents = Object.fromEntries(
  ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'table'].map(
    (tag) => [tag, EditableBlock],
  ),
)

// Images added in the browser live in public/media/ and are written as
// `media/name.png` in markdown; resolve them against the site base so they
// work at any route depth and under a Pages subpath.
function mediaUrl(url: string): string {
  if (url.startsWith('media/')) return `${import.meta.env.BASE_URL}${url}`
  return defaultUrlTransform(url)
}

// Keep the DOM/block correspondence in sync with BlockReorderLayer. These
// are the article children that represent markdown top-level blocks.
function bodyBlockElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.children).filter((el) => {
    const tag = el.tagName.toLowerCase()
    if (tag === 'header' || tag === 'footer') return false
    if (el.hasAttribute('data-footnotes')) return false
    return !(
      el.classList.contains('mn-chrome') ||
      el.classList.contains('mn-drop-indicator')
    )
  }) as HTMLElement[]
}

// Hash source slices rather than DOM text so the same block keeps its key
// after moving. The occurrence suffix makes duplicate blocks unambiguous.
function blockKeys(body: string): string[] {
  const seen = new Map<string, number>()
  return topLevelBlocks(body).map((block) => {
    const hash = fnv1a(body.slice(block.start, block.end))
    const occurrence = seen.get(hash) ?? 0
    seen.set(hash, occurrence + 1)
    return `${hash}:${occurrence}`
  })
}

function useArticleReorderTransition(
  containerRef: RefObject<HTMLElement | null>,
  body: string,
) {
  const previous = useRef<{
    keys: string[]
    tops: Map<string, number>
  } | null>(null)
  const stopAnimation = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const keys = blockKeys(body)
    const els = bodyBlockElements(container)
    if (keys.length !== els.length) {
      previous.current = null
      return
    }

    const elements = new Map(keys.map((key, i) => [key, els[i]]))
    const tops = new Map(
      Array.from(elements, ([key, el]) => [key, el.getBoundingClientRect().top]),
    )
    const old = previous.current
    // A prose edit changes one key in place. A reorder changes the index of
    // at least one surviving key, so only the latter gets movement chrome.
    const oldIndex = new Map(old?.keys.map((key, i) => [key, i]) ?? [])
    const reordered = Boolean(
      old && keys.some((key, i) => oldIndex.has(key) && oldIndex.get(key) !== i),
    )
    // A drag reorder already showed the move (BlockReorderLayer's overlay).
    if (old && reordered && !reorderInFlight.current) {
      stopAnimation.current?.()
      stopAnimation.current = animateVerticalReorder(elements, old.tops)
    }
    previous.current = { keys, tops }
  }, [body, containerRef])

  useEffect(
    () => () => {
      stopAnimation.current?.()
    },
    [],
  )
}

// The markdown body. In dev, open suggestions for this article are drawn
// where their passages are: rehypeSuggestions swaps each passage for an
// <mn-suggestion> element and SuggestionInline renders it. A static build
// folds EDIT_ENABLED to false and carries neither.
function ArticleBody({ body, path }: { body: string; path: string }) {
  const { caps, suggestions, showSuggestions, slop, showSlop, useSlopFont } = useFeedback()
  const items = useMemo(() => {
    if (!EDIT_ENABLED || !caps.enabled || !showSuggestions) return []
    return suggestions.flatMap((s) => {
      if (s.status !== 'open' || s.path !== path) return []
      const range = locate(s, body)
      return range ? [{ id: s.id, range, hasChange: typeof s.replace === 'string' }] : []
    })
  }, [caps.enabled, showSuggestions, suggestions, path, body])

  // When `useSlopFont` is active, leave prose text nodes unbroken so the
  // browser's OpenType GSUB/COLR shaper draws SlopSans.woff2's native glyph
  // squiggles directly without double-underlining.
  const slopSpans = useMemo(() => {
    if (!EDIT_ENABLED || !showSlop || useSlopFont || !slop) return []
    return slop.spans
  }, [showSlop, useSlopFont, slop])

  const rehypeList = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list: any[] = []
    if (EDIT_ENABLED && items.length > 0) list.push([rehypeSuggestions, { body, items }])
    if (EDIT_ENABLED && slopSpans.length > 0) list.push([rehypeSlop, { body, spans: slopSpans }])
    list.push(rehypeKatex, rehypeTables)
    return list
  }, [body, items, slopSpans])

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath, remarkDirective, directiveHandler]}
      rehypePlugins={rehypeList}
      urlTransform={mediaUrl}
      // react-markdown's Components type only enumerates known HTML
      // tag names; our directive handler emits dashed custom tag
      // names (mn-figure, mn-term, mn-inline-viz) that react-markdown
      // happily looks up at runtime, so we widen the type here. The
      // block tags map to EditableBlock for in-place editing in dev.
      components={
        {
          ...editableComponents,
          'mn-figure': Figure,
          'mn-term': Term,
          'mn-inline-viz': InlineViz,
          'mn-scrolly-tour': ScrollyTour,
          'mn-step': Step,
          'mn-cite': Cite,
          ...(EDIT_ENABLED ? { 'mn-suggestion': SuggestionInline, 'mn-slop': SlopMark } : null),
        } as Record<string, unknown>
      }
    >
      {body}
    </ReactMarkdown>
  )
}

export default function Article({ article, all }: Props) {
  const clearPinned = useArticleStore((s) => s.clearPinned)
  const articleRef = useRef<HTMLElement>(null)
  // Reference numbers, by first appearance in the body.
  const cited = useMemo(() => citeOrder(article.body), [article.body])
  useArticleReorderTransition(articleRef, article.body)

  useEffect(() => {
    document.title = article.title
  }, [article.title])

  // Escape releases a pinned term highlight, matching the
  // "click again to unpin" affordance with a keyboard path.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearPinned()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [clearPinned])

  // Series navigation (the line above the title and the footer links),
  // computed from the typed Velite index, so renames or reorders propagate
  // automatically.
  const place = seriesPlace(article, all)
  const prev = place?.prev ?? null
  const next = place?.next ?? null

  return (
    <EditProvider body={article.body} path={article.path}>
      <FeedbackProvider>
      <article className="article" ref={articleRef}>
        <header>
          {place && <SeriesNav place={place} />}
          <EditableField as="h1" fieldKey="title" value={article.title} />
          {article.description && (
            <EditableField
              as="p"
              fieldKey="description"
              value={article.description}
              className="lede"
            />
          )}
        </header>

        <CiteOrderContext.Provider value={cited}>
          <ArticleBody body={article.body} path={article.path} />
          <References />
        </CiteOrderContext.Provider>

        {(prev || next || place) && (
          <footer className="article-footer">
            {place && (
              <p>
                Part of <Link to="/">{place.title}</Link>.
              </p>
            )}
            <p>
              {prev && (
                <>
                  ← <Link to={`/${prev.slug}`}>{prev.title}</Link>
                </>
              )}
              {prev && next && <span style={{ margin: '0 1rem' }}>·</span>}
              {next && (
                <>
                  <Link to={`/${next.slug}`}>{next.title}</Link> →
                </>
              )}
            </p>
          </footer>
        )}

        <MoonshineFooter />
        <NotePopover containerRef={articleRef} />
        <EditChrome />
        <BlockReorderLayer containerRef={articleRef} />
        <InsertLayer containerRef={articleRef} />
      </article>
      </FeedbackProvider>
    </EditProvider>
  )
}
