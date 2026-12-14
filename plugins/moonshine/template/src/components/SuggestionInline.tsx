import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { useEdit } from '../lib/EditContext'
import { useFeedback } from '../lib/FeedbackContext'
import type { SuggestionMark } from '../lib/rehype-suggestions'
import { wordDiff, type Suggestion } from '../lib/suggestions'
import { useSuggestion } from '../lib/useSuggestion'
import SuggestionCards from './SuggestionCards'

// Dev-only: an agent's suggestion drawn where its passage is (the element
// lib/rehype-suggestions.ts puts there). A proposed change stands in for the
// passage as a word diff; a remark marks the passage as it reads. The rest
// of the block carries on around it. The verdicts sit in the right margin
// with the agent's reason, the way the block editor's controls do; where the
// window has no margin to spare they follow the passage instead.

type Props = {
  node?: { data?: { mnSg?: SuggestionMark; mnSgCards?: string[] } }
  children?: ReactNode
}

// Room for the reason beside the column and past a wide figure's reach
// (article.css --breakout, up to 10rem a side), not just the buttons.
const MARGIN_QUERY = '(min-width: 1400px)'

export default function SuggestionInline({ node, children }: Props) {
  const { suggestions } = useFeedback()
  const mark = node?.data?.mnSg
  const s = mark && suggestions.find((x) => x.id === mark.id && x.status === 'open')
  const cards = node?.data?.mnSgCards
  return (
    <>
      {mark && s ? (
        <Inline s={s} mark={mark}>
          {children}
        </Inline>
      ) : (
        children
      )}
      {cards && <SuggestionCards ids={cards} />}
    </>
  )
}

function useInMargin(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(MARGIN_QUERY).matches)
  useEffect(() => {
    const mq = window.matchMedia(MARGIN_QUERY)
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return wide
}

// Margin rails hang from the line their suggestion starts on, so two
// suggestions close together would overlap: push each below the one before.
let stacking = 0
function restack() {
  cancelAnimationFrame(stacking)
  stacking = requestAnimationFrame(() => {
    const rails = Array.from(document.querySelectorAll<HTMLElement>('.mn-sg-rail'))
    for (const rail of rails) rail.style.marginTop = ''
    let floor = -Infinity
    for (const rail of rails) {
      if (rail.classList.contains('is-below')) continue
      const r = rail.getBoundingClientRect()
      const shift = Math.max(0, floor - r.top)
      if (shift > 0) rail.style.marginTop = `${shift}px`
      floor = r.top + shift + r.height + 10
    }
  })
}

function Inline({ s, mark, children }: { s: Suggestion; mark: SuggestionMark; children: ReactNode }) {
  const { body } = useEdit()
  const sg = useSuggestion(s, mark.range)
  const inMargin = useInMargin()

  useLayoutEffect(restack)
  useEffect(() => {
    window.addEventListener('resize', restack)
    return () => {
      window.removeEventListener('resize', restack)
      restack()
    }
  }, [])

  // The diff covers the range the element stands in for, which can be a
  // little wider than the suggestion (see SuggestionMark.shown).
  const was = body.slice(mark.shown[0], mark.shown[1])
  const now = body.slice(mark.shown[0], mark.range[0]) + (s.replace ?? '') + body.slice(mark.range[1], mark.shown[1])

  const onEditorKey = (commit: () => void, cancel: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      cancel()
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      commit()
    }
  }

  const rail = (
    <span
      className={`mn-sg-rail${inMargin ? '' : ' is-below'}`}
      contentEditable={false}
      // A Cmd/Ctrl+click here is not a request to edit the block around it.
      onClick={(e) => e.stopPropagation()}
    >
      <span className="mn-sg-rail-buttons">
        {sg.sending || sg.editing ? (
          <>
            <button
              type="button"
              className="mn-edit-done"
              aria-label={sg.sending ? 'Send to the agent' : 'Apply your version'}
              title={sg.sending ? 'Send to the agent (⌘/Ctrl+Enter)' : 'Apply your version (⌘/Ctrl+Enter)'}
              disabled={sg.busy || (sg.sending && !sg.message.trim())}
              onClick={() => void (sg.sending ? sg.send() : sg.applyDraft())}
            >
              <span aria-hidden>✓</span>
            </button>
            <button
              type="button"
              className="mn-edit-cancel"
              aria-label="Cancel"
              title="Cancel (esc)"
              disabled={sg.busy}
              onClick={sg.sending ? sg.cancelSend : sg.cancelEdit}
            >
              <span aria-hidden>×</span>
            </button>
          </>
        ) : (
          <>
            {sg.hasChange && (
              <button
                type="button"
                className="mn-edit-done"
                aria-label="Accept the suggestion"
                title="Accept"
                disabled={sg.busy}
                onClick={() => void sg.accept()}
              >
                <span aria-hidden>✓</span>
              </button>
            )}
            <button
              type="button"
              className="mn-edit-cancel"
              aria-label={sg.hasChange ? 'Edit the suggestion' : 'Edit the passage'}
              title={sg.hasChange ? 'Edit the suggestion, then apply' : 'Edit the passage'}
              disabled={sg.busy}
              onClick={sg.startEdit}
            >
              <span aria-hidden>✎</span>
            </button>
            {!sg.hasChange && (
              <button
                type="button"
                className="mn-edit-comment"
                aria-label="Send to the agent"
                title="Send to the agent as a comment"
                disabled={sg.busy}
                onClick={sg.startSend}
              >
                💬
              </button>
            )}
            <button
              type="button"
              className="mn-edit-cancel"
              aria-label={sg.hasChange ? 'Reject the suggestion' : 'Dismiss the remark'}
              title={sg.hasChange ? 'Reject' : 'Dismiss'}
              disabled={sg.busy}
              onClick={() => void sg.reject()}
            >
              <span aria-hidden>×</span>
            </button>
          </>
        )}
      </span>
      {sg.sending ? (
        <span className="mn-sg-rail-note">Sent as a comment. Press Address in the panel to deliver it.</span>
      ) : (
        s.note && <span className="mn-sg-rail-note">{s.note}</span>
      )}
    </span>
  )

  const rows = (text: string) => Math.min(14, Math.max(2, Math.ceil(text.length / 70) + text.split('\n').length))
  const Tag = mark.block ? 'div' : 'span'
  const cls = [
    'mn-sg-in',
    mark.block ? 'is-block' : mark.whole ? 'is-whole' : '',
    sg.hasChange ? '' : 'is-remark',
    sg.editing ? 'is-editing' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const passage = sg.hasChange ? (
    <span className={`mn-sg-in-diff${mark.block ? ' is-source' : ''}`}>
      {wordDiff(was, now).map((part, i) =>
        part.kind === 'same' ? (
          <span key={i}>{part.text}</span>
        ) : part.kind === 'del' ? (
          <del key={i}>{part.text}</del>
        ) : (
          <ins key={i}>{part.text}</ins>
        ),
      )}
    </span>
  ) : (
    children
  )

  return (
    <Tag className={cls} id={`mn-sg-${s.id}`}>
      {inMargin && rail}
      {sg.editing ? (
        <textarea
          className="mn-sg-edit"
          aria-label={sg.hasChange ? 'Your version of the suggestion' : 'The passage'}
          value={sg.draft}
          autoFocus
          rows={rows(sg.draft)}
          onChange={(e) => sg.setDraft(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={onEditorKey(() => void sg.applyDraft(), sg.cancelEdit)}
        />
      ) : mark.block ? (
        passage
      ) : (
        // The tint and outline go on the text alone, so an editor or the
        // row of verdicts inside the wrapper does not break them up.
        <span className="mn-sg-in-text">{passage}</span>
      )}
      {sg.sending && (
        <textarea
          className="mn-sg-edit mn-sg-message"
          aria-label="Message to the agent"
          value={sg.message}
          autoFocus
          rows={rows(sg.message)}
          onChange={(e) => sg.setMessage(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={onEditorKey(() => void sg.send(), sg.cancelSend)}
        />
      )}
      {!inMargin && rail}
    </Tag>
  )
}
