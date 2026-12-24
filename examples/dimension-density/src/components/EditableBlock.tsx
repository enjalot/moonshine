import { createElement, useState, type ReactNode } from 'react'
import { fnv1a, useEdit } from '../lib/EditContext'
import { useFeedback } from '../lib/FeedbackContext'
import { anchorOffset, type Comment } from '../lib/feedback'
import type { SlopBlockSummary, SlopFlaggedBlock } from '../lib/slop'
import SourceEditor from './SourceEditor'
import SuggestionCards from './SuggestionCards'

// react-markdown hands every component a hast `node`. For block elements
// that node carries `position` offsets pointing back into the source body
// string — the anchor the whole editor hangs on. We type only what we read.
type HastNode = {
  tagName?: string
  // Suggestions this block shows as cards (set by lib/rehype-suggestions.ts).
  data?: { mnSgCards?: string[] }
  position?: {
    start?: { offset?: number }
    end?: { offset?: number }
  }
}

type Props = {
  node?: HastNode
  children?: ReactNode
  className?: string
  [key: string]: unknown
}

// One renderer reused for every block-level tag (p, h2, h3, ul, ol,
// blockquote, …). react-markdown looks each tag up in the `components` map;
// we read the real tag from `node.tagName` and reproduce it, adding the
// edit affordance. In a static build `enabled` is false and this collapses
// to a plain element with zero overhead.
export default function EditableBlock({ node, children, className, ...rest }: Props) {
  const {
    enabled,
    body,
    armed,
    activeRange,
    beginEdit,
    cancelEdit,
    commitBody,
    updateDraft,
    getDraft,
    path,
    blocks,
    moveActiveBlock,
  } = useEdit()
  const { caps, startComment, comments, setHudOpen, slop, showSlop, queueSlopRewrite } = useFeedback()
  const tag = node?.tagName || 'p'
  const start = node?.position?.start?.offset
  const end = node?.position?.end?.offset
  const haveRange = enabled && typeof start === 'number' && typeof end === 'number'

  // This block is the one currently open for editing → render the raw
  // source slice in a textarea instead of the formatted block. Seed with
  // the in-progress draft (not the slice) so the editor survives a
  // remount when the body shifts and the range gets re-anchored.
  if (haveRange && activeRange && activeRange[0] === start && activeRange[1] === end) {
    // Reorder is by top-level block: find the section this (possibly
    // nested) block belongs to, and enable up/down at the ends.
    const ti = blocks.findIndex(
      (b) => b.start <= (start as number) && (end as number) <= b.end,
    )
    return (
      <SourceEditor
        variant="block"
        // <span> is invalid as a direct child of a list; keep the slot an li.
        wrapperTag={tag === 'li' ? 'li' : 'span'}
        initialValue={getDraft() ?? body.slice(start as number, end as number)}
        onChangeValue={updateDraft}
        onCommit={(text) => commitBody(start as number, end as number, text)}
        onCancel={cancelEdit}
        onMoveUp={() => void moveActiveBlock('up')}
        onMoveDown={() => void moveActiveBlock('down')}
        canMoveUp={ti > 0}
        canMoveDown={ti >= 0 && ti < blocks.length - 1}
        onComment={
          caps.enabled
            ? () =>
                startComment({
                  kind: 'block',
                  path,
                  range: [start as number, end as number],
                  excerpt: body.slice(start as number, end as number),
                  anchorHash: fnv1a(body),
                })
            : undefined
        }
      />
    )
  }

  if (!haveRange) {
    return createElement(tag, { className, ...rest }, children)
  }

  // Unaddressed comments anchored inside this block surface as a badge in the
  // right margin. Only top-level blocks carry the badge, so a comment on a
  // paragraph inside a blockquote doesn't render twice (once on each level).
  // (A block whose range starts with a hidden node, such as an HTML comment,
  // begins after its block's start; the prefix test covers that.)
  const isTopLevel = blocks.some(
    (b) =>
      b.end === end &&
      (b.start === start ||
        (b.start < (start as number) && /^\s*[<[]/.test(body.slice(b.start, start as number)))),
  )
  const open =
    isTopLevel && caps.enabled
      ? comments.filter((c) => {
          if (c.status !== 'pending' && c.status !== 'delivered') return false
          if (c.target.path !== path) return false
          const pos = anchorOffset(c, body)
          return pos !== null && (start as number) <= pos && pos < (end as number)
        })
      : []

  const slopBlock: SlopBlockSummary | null =
    isTopLevel && showSlop && slop
      ? (slop.blocks.find(
          (b) => b.start < (end as number) && b.end > (start as number),
        ) ?? null)
      : null
  const flaggedBlock: SlopFlaggedBlock | null =
    isTopLevel && showSlop && slop
      ? (slop.flaggedBlocks.find(
          (b) => b.start < (end as number) && b.end > (start as number),
        ) ?? null)
      : null

  const heatLevel = slopBlock?.passage?.level
  const heatCls =
    heatLevel === 'high'
      ? 'mn-slop-heat-high'
      : heatLevel === 'warm'
        ? 'mn-slop-heat-warm'
        : ''
  const cls = ['mn-block', armed ? 'mn-block-armed' : '', heatCls, className]
    .filter(Boolean)
    .join(' ')

  const blockId =
    flaggedBlock && typeof rest.id !== 'string'
      ? `mn-slop-blk-${flaggedBlock.start}`
      : (rest.id as string | undefined)

  const element = createElement(
    tag,
    {
      ...rest,
      ...(blockId ? { id: blockId } : null),
      className: cls,
      // Cmd/Ctrl+click opens this block for editing. stopPropagation makes
      // the innermost editable block win when blocks nest (e.g. a paragraph
      // inside a blockquote or list item), rather than the outer container.
      onClick: (e: React.MouseEvent) => {
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault()
          e.stopPropagation()
          beginEdit(start as number, end as number)
        }
      },
    },
    children,
    open.length > 0 && <CommentBadge key="mn-comments" open={open} onOpen={() => setHudOpen(true)} />,
    open.length === 0 && flaggedBlock && caps.enabled && (
      <SlopRewriteChip
        key="mn-slop-chip"
        block={flaggedBlock}
        onRewrite={() => queueSlopRewrite([flaggedBlock])}
      />
    ),
  )
  // Suggestions are drawn where their passage is (SuggestionInline). The few
  // that cannot be come here as cards, after the block as a chrome sibling
  // (the reorder and insert layers skip `.mn-chrome` children when mapping
  // DOM to blocks).
  const cards = node?.data?.mnSgCards
  if (!cards) return element
  return (
    <>
      {element}
      <SuggestionCards ids={cards} />
    </>
  )
}

// 💬 badge for a block with unaddressed comments; clicking opens the HUD
// where the full comment (and Address button) lives.
function CommentBadge({ open, onOpen }: { open: Comment[]; onOpen: () => void }) {
  return (
    <span
      className="mn-block-comments"
      role="button"
      tabIndex={0}
      title={open.map((c) => c.comment).join('\n\n')}
      aria-label={`${open.length} unaddressed comment${open.length === 1 ? '' : 's'} on this block`}
      onClick={(e) => {
        e.stopPropagation()
        onOpen()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
    >
      💬{open.length > 1 ? <span className="mn-block-comments-count">{open.length}</span> : null}
    </span>
  )
}

// Right-margin chip on a flagged slop block: queues a .feedback comment quoting
// the exact SlopSans / EDITORIAL.md violations and requests agent addressing.
function SlopRewriteChip({
  block,
  onRewrite,
}: {
  block: SlopFlaggedBlock
  onRewrite: () => Promise<number>
}) {
  const [sending, setSending] = useState(false)
  const flagCount = block.spans.length + (block.passage?.flagged ? 1 : 0)
  const scorePart = block.passage?.flagged ? ` · score ${block.passage.score}` : ''
  const trigger = (e: React.SyntheticEvent) => {
    e.stopPropagation()
    e.preventDefault()
    if (sending) return
    setSending(true)
    void onRewrite().finally(() => setSending(false))
  }
  return (
    <span
      className="mn-block-slop"
      role="button"
      tabIndex={0}
      title={`${block.comment}\n\nClick to queue as a rewrite comment for the agent.`}
      aria-label={`Queue rewrite comment for ${flagCount} slop flag${flagCount === 1 ? '' : 's'} in this passage`}
      onClick={trigger}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') trigger(e)
      }}
    >
      <span className="mn-block-slop-wave">~{flagCount}</span>
      <span className="mn-block-slop-action">{sending ? '…' : `Rewrite${scorePart}`}</span>
    </span>
  )
}
