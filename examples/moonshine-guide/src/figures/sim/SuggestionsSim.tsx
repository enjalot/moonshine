import { useState } from 'react'
import { wordDiff } from '../../lib/suggestions'
import type { FigureProps } from '../registry'
import './sims.css'

// A local-state simulation of agent suggestions (FEEDBACK.md § Suggestions).
// The real thing: after an editing pass or critique, an agent writes records
// under .feedback/suggestions/<id>.json via scripts/suggest.mjs. In dev, each
// open suggestion is drawn in place of its passage as a word diff (accept,
// edit, reject), or marks the passage when it is a remark with no replacement
// (edit the passage, send to the agent, dismiss). The verdicts sit in the
// page's right margin; this pane has none, so they follow the passage, as
// they do in a narrow window. It borrows the real view's classes
// (SuggestionInline, article.css). Applying writes into the markdown through the same conflict-checked,
// auto-committing save path as manual edits, and records the verdict (plus any
// edited appliedText) so the agent can read the author's taste with --list.
//
// Deterministic, no network, no files.

type Verdict = 'open' | 'accepted' | 'rejected' | 'sent'

type SimSuggestion = {
  id: string
  ts: string
  path: string
  find: string
  replace?: string
  note: string
  source: string
}

const INITIAL_PASSAGE =
  'The renderer produces a crisp, fast, and compelling view of the loss surface — every frame stays under 16 ms.'

const SUGGESTIONS: SimSuggestion[] = [
  {
    id: 'sg_mwdua1wf_001',
    ts: '2026-11-12T17:46:02Z',
    path: 'guide.md',
    find: 'a crisp, fast, and compelling view of the loss surface —',
    replace: 'a view of the loss surface, and',
    note: 'Triadic adjective stack and an em dash.',
    source: 'editing pass',
  },
  {
    id: 'sg_mwdua1wf_002',
    ts: '2026-11-12T17:46:03Z',
    path: 'guide.md',
    find: 'every frame stays under 16 ms',
    note: 'No timing measurement in the figure code. Measure it, or drop the number.',
    source: 'critique',
  },
]

const T_RESOLVED = '2026-11-12T17:48:19Z'

type ItemState = {
  status: Verdict
  appliedText?: string
  sentMessage?: string
}

const initialItems = (): Record<string, ItemState> => ({
  [SUGGESTIONS[0].id]: { status: 'open' },
  [SUGGESTIONS[1].id]: { status: 'open' },
})

function formatRecord(s: SimSuggestion, st: ItemState): { text: string; changed: boolean }[] {
  const lines: { text: string; changed: boolean }[] = [
    { text: '{', changed: false },
    { text: `  "id": "${s.id}",`, changed: false },
    { text: `  "ts": "${s.ts}",`, changed: false },
    { text: `  "status": "${st.status}",`, changed: st.status !== 'open' },
    { text: `  "path": "${s.path}",`, changed: false },
    { text: `  "find": ${JSON.stringify(s.find)},`, changed: false },
  ]
  if (typeof s.replace === 'string') {
    lines.push({ text: `  "replace": ${JSON.stringify(s.replace)},`, changed: false })
  }
  lines.push({ text: `  "note": ${JSON.stringify(s.note)},`, changed: false })
  lines.push({ text: `  "source": ${JSON.stringify(s.source)},`, changed: false })
  if (st.appliedText !== undefined) {
    lines.push({ text: `  "appliedText": ${JSON.stringify(st.appliedText)},`, changed: true })
  }
  lines.push({
    text: `  "resolvedAt": ${st.status === 'open' ? 'null' : `"${T_RESOLVED}"`}`,
    changed: st.status !== 'open',
  })
  lines.push({ text: '}', changed: false })
  return lines
}

export default function SuggestionsSim(_props: FigureProps) {
  const [passage, setPassage] = useState(INITIAL_PASSAGE)
  const [changedSpan, setChangedSpan] = useState<string | null>(null)
  const [items, setItems] = useState<Record<string, ItemState>>(initialItems)
  const [showCards, setShowCards] = useState(true)
  const [activeId, setActiveId] = useState(SUGGESTIONS[0].id)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [sendingId, setSendingId] = useState<string | null>(null)
  const [message, setMessage] = useState('')

  const openCount = SUGGESTIONS.filter((s) => items[s.id].status === 'open').length
  const anyResolved = openCount < SUGGESTIONS.length

  function applyReplacement(s: SimSuggestion, nextText: string, edited: boolean) {
    setPassage((cur) => (cur.includes(s.find) ? cur.replace(s.find, nextText) : cur))
    setChangedSpan(nextText)
    setItems((cur) => ({
      ...cur,
      [s.id]: { status: 'accepted', appliedText: edited ? nextText : undefined },
    }))
    setActiveId(s.id)
    setEditingId(null)
  }

  function rejectItem(s: SimSuggestion) {
    setItems((cur) => ({ ...cur, [s.id]: { status: 'rejected' } }))
    setActiveId(s.id)
    setEditingId(null)
    setSendingId(null)
  }

  function sendRemark(s: SimSuggestion, text: string) {
    const trimmed = text.trim()
    if (!trimmed) return
    setItems((cur) => ({ ...cur, [s.id]: { status: 'sent', sentMessage: trimmed } }))
    setActiveId(s.id)
    setSendingId(null)
  }

  function reset() {
    setPassage(INITIAL_PASSAGE)
    setChangedSpan(null)
    setItems(initialItems())
    setShowCards(true)
    setActiveId(SUGGESTIONS[0].id)
    setEditingId(null)
    setSendingId(null)
  }

  const activeSuggestion = SUGGESTIONS.find((s) => s.id === activeId) ?? SUGGESTIONS[0]
  const activeState = items[activeSuggestion.id]

  // Split passage so the just-applied text highlights in the markdown pane.
  const highlightIdx = changedSpan ? passage.indexOf(changedSpan) : -1

  // The passage, cut at each open suggestion that still finds its text.
  const segments: (string | SimSuggestion)[] = []
  if (showCards) {
    const placed = SUGGESTIONS.filter((s) => items[s.id].status === 'open' && passage.includes(s.find)).sort(
      (x, y) => passage.indexOf(x.find) - passage.indexOf(y.find),
    )
    let from = 0
    for (const s of placed) {
      const at = passage.indexOf(s.find, from)
      if (at < 0) continue
      if (at > from) segments.push(passage.slice(from, at))
      segments.push(s)
      from = at + s.find.length
    }
    if (from < passage.length) segments.push(passage.slice(from))
  } else {
    segments.push(passage)
  }

  // One suggestion where its passage is, as SuggestionInline draws it.
  function inline(s: SimSuggestion) {
    const hasChange = typeof s.replace === 'string'
    const isEditing = editingId === s.id
    const isSending = sendingId === s.id
    return (
      <span key={s.id} className={`mn-sg-in${hasChange ? '' : ' is-remark'}`} onClick={() => setActiveId(s.id)}>
        {isEditing ? (
          <textarea
            className="mn-sg-edit"
            aria-label={hasChange ? 'Your version of the suggestion' : 'The passage'}
            value={draft}
            rows={3}
            onChange={(e) => setDraft(e.target.value)}
          />
        ) : (
          <span className="mn-sg-in-text">
            {hasChange ? (
              <span className="mn-sg-in-diff">
                {wordDiff(s.find, s.replace as string).map((part, i) =>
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
              s.find
            )}
          </span>
        )}
        {isSending && (
          <textarea
            className="mn-sg-edit mn-sg-message"
            aria-label="Message to the agent"
            value={message}
            rows={3}
            onChange={(e) => setMessage(e.target.value)}
          />
        )}
        <span className="mn-sg-rail is-below">
          <span className="mn-sg-rail-buttons">
            {isSending || isEditing ? (
              <>
                <button
                  type="button"
                  className="mn-edit-done"
                  aria-label={isSending ? 'Send to the agent' : 'Apply your version'}
                  title={isSending ? 'Send to the agent' : 'Apply your version'}
                  disabled={isSending && !message.trim()}
                  onClick={() => (isSending ? sendRemark(s, message) : applyReplacement(s, draft, draft !== s.replace))}
                >
                  <span aria-hidden>✓</span>
                </button>
                <button
                  type="button"
                  className="mn-edit-cancel"
                  aria-label="Cancel"
                  title="Cancel"
                  onClick={() => (isSending ? setSendingId(null) : setEditingId(null))}
                >
                  <span aria-hidden>×</span>
                </button>
              </>
            ) : (
              <>
                {hasChange && (
                  <button
                    type="button"
                    className="mn-edit-done"
                    aria-label="Accept the suggestion"
                    title="Accept"
                    onClick={() => applyReplacement(s, s.replace as string, false)}
                  >
                    <span aria-hidden>✓</span>
                  </button>
                )}
                <button
                  type="button"
                  className="mn-edit-cancel"
                  aria-label={hasChange ? 'Edit the suggestion' : 'Edit the passage'}
                  title={hasChange ? 'Edit the suggestion, then apply' : 'Edit the passage'}
                  onClick={() => {
                    setEditingId(s.id)
                    setSendingId(null)
                    setDraft(s.replace ?? s.find)
                    setActiveId(s.id)
                  }}
                >
                  <span aria-hidden>✎</span>
                </button>
                {!hasChange && (
                  <button
                    type="button"
                    className="mn-edit-comment"
                    aria-label="Send to the agent"
                    title="Send to the agent as a comment"
                    onClick={() => {
                      setSendingId(s.id)
                      setEditingId(null)
                      setMessage(s.note)
                      setActiveId(s.id)
                    }}
                  >
                    💬
                  </button>
                )}
                <button
                  type="button"
                  className="mn-edit-cancel"
                  aria-label={hasChange ? 'Reject the suggestion' : 'Dismiss the remark'}
                  title={hasChange ? 'Reject' : 'Dismiss'}
                  onClick={() => rejectItem(s)}
                >
                  <span aria-hidden>×</span>
                </button>
              </>
            )}
          </span>
          <span className="mn-sg-rail-note">{isSending ? 'Sent as a comment for the agent to pick up.' : s.note}</span>
        </span>
      </span>
    )
  }

  return (
    <div className="mn-sim mn-sg-sim">
      <p className="figure-hint">
        {openCount > 0
          ? 'accept ✓, edit ✎, or reject × the proposed rewrite, or send the remark back to the agent with 💬'
          : 'every suggestion is resolved; the agent reads your decisions before its next pass'}
      </p>

      <div className="mn-sim-split">
        {/* Author's view: the HUD switch, and the passage with each open
            suggestion drawn in place. */}
        <div>
          <div className="mn-sg-sim-bar">
            <span className="mn-sim-pane-name">Author · browser</span>
            <button
              type="button"
              className="mn-sg-sim-toggle"
              role="switch"
              aria-checked={showCards}
              onClick={() => setShowCards((v) => !v)}
            >
              {showCards ? 'Hide' : 'Show'} {openCount} open suggestion{openCount === 1 ? '' : 's'}
            </button>
          </div>

          <div className="mn-sg-sim-passage" aria-live="polite">
            {segments.map((seg, i) => (typeof seg === 'string' ? <span key={i}>{seg}</span> : inline(seg)))}
          </div>

          {anyResolved && (
            <div className="mn-sg-sim-resolved">
              {SUGGESTIONS.filter((s) => items[s.id].status !== 'open').map((s) => {
                const st = items[s.id]
                return (
                  <button
                    key={s.id}
                    type="button"
                    className="mn-sg-sim-chip"
                    data-on={activeId === s.id ? 'active' : undefined}
                    onClick={() => setActiveId(s.id)}
                  >
                    {s.source}: {st.status}
                    {st.appliedText ? ' (edited)' : ''}
                  </button>
                )
              })}
              <button type="button" className="mn-sg-sim-reset" onClick={reset}>
                Start over
              </button>
            </div>
          )}
        </div>

        {/* Disk view: updated markdown + suggestion JSON record. */}
        <div>
          <div className="mn-sim-pane-name">content/guide.md</div>
          <pre className="mn-sim-code" aria-live="polite">
            {highlightIdx >= 0 && changedSpan ? (
              <>
                {passage.slice(0, highlightIdx)}
                <span data-on="changed">{changedSpan}</span>
                {passage.slice(highlightIdx + changedSpan.length)}
              </>
            ) : (
              passage
            )}
          </pre>

          <div className="mn-sim-pane-name mn-sg-sim-file-label">
            .feedback/suggestions/{activeSuggestion.id}.json
          </div>
          <pre className="mn-sim-code" aria-live="polite">
            {formatRecord(activeSuggestion, activeState).map((l, i) => (
              <span key={i} data-on={l.changed ? 'changed' : undefined}>
                {l.text + '\n'}
              </span>
            ))}
          </pre>

          {activeState.status === 'sent' && activeState.sentMessage && (
            <>
              <div className="mn-sim-pane-name mn-sg-sim-file-label">
                .feedback/fb_from_remark.json
              </div>
              <pre className="mn-sim-code">
                <span data-on="changed">
                  {`{ "status": "pending",\n  "comment": ${JSON.stringify(activeState.sentMessage)} }`}
                </span>
              </pre>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
