import { useEdit } from '../lib/EditContext'
import { useFeedback } from '../lib/FeedbackContext'
import { locate, wordDiff, type Suggestion } from '../lib/suggestions'
import { useSuggestion } from '../lib/useSuggestion'

// Dev-only cards for the suggestions that cannot be drawn where their passage
// is (see lib/rehype-suggestions.ts; SuggestionInline draws the rest): those
// on a figure, and those a block is handed by id. Each card shows the
// proposed change as a word diff with the agent's reason, and three verdicts:
// accept (apply as proposed), edit (change the proposal, then apply), reject.

// A figure asks for the suggestions that start inside its source range; a
// block is told which ones are its to show.
type Props = { start: number; end: number } | { ids: string[] }

export default function SuggestionCards(props: Props) {
  const { body, path } = useEdit()
  const { caps, suggestions, showSuggestions } = useFeedback()
  if (!caps.enabled || !showSuggestions) return null
  const here = suggestions.flatMap((s) => {
    if (s.status !== 'open' || s.path !== path) return []
    const range = locate(s, body)
    if (!range) return []
    if ('ids' in props ? !props.ids.includes(s.id) : range[0] < props.start || range[0] >= props.end) return []
    return [{ s, range }]
  })
  if (here.length === 0) return null
  return (
    <div className="mn-chrome mn-sg-stack">
      {here.map(({ s, range }) => (
        <SuggestionCard key={s.id} s={s} range={range} />
      ))}
    </div>
  )
}

function SuggestionCard({ s, range }: { s: Suggestion; range: [number, number] }) {
  const {
    hasChange, busy, editing, sending, draft, message, setDraft, setMessage,
    startEdit, cancelEdit, startSend, cancelSend, accept, applyDraft, reject, send,
  } = useSuggestion(s, range)

  return (
    <div className="mn-sg" id={`mn-sg-${s.id}`}>
      <div className="mn-sg-head">
        <span>{hasChange ? 'suggested change' : 'remark'}</span>
        {s.source && <span className="mn-sg-source">{s.source}</span>}
      </div>

      {editing ? (
        <textarea
          className="mn-sg-edit"
          value={draft}
          autoFocus
          rows={Math.min(14, Math.max(3, Math.ceil(draft.length / 70) + draft.split('\n').length))}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              cancelEdit()
            }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              void applyDraft()
            }
          }}
        />
      ) : hasChange ? (
        <p className="mn-sg-diff">
          {s.replace === '' ? (
            <del>{s.find}</del>
          ) : (
            wordDiff(s.find, s.replace as string).map((part, i) =>
              part.kind === 'same' ? (
                <span key={i}>{part.text}</span>
              ) : part.kind === 'del' ? (
                <del key={i}>{part.text}</del>
              ) : (
                <ins key={i}>{part.text}</ins>
              ),
            )
          )}
        </p>
      ) : (
        <p className="mn-sg-diff mn-sg-quote">{s.find}</p>
      )}

      {s.note && !sending && <p className="mn-sg-note">{s.note}</p>}
      {sending && (
        <textarea
          className="mn-sg-edit mn-sg-message"
          aria-label="Message to the agent"
          value={message}
          autoFocus
          rows={Math.min(10, Math.max(3, Math.ceil(message.length / 70) + 1))}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              cancelSend()
            }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              void send()
            }
          }}
        />
      )}

      <div className="mn-sg-actions">
        {sending ? (
          <>
            <button type="button" className="mn-sg-primary" disabled={busy || !message.trim()} onClick={() => void send()}>
              Send
            </button>
            <button type="button" disabled={busy} onClick={cancelSend}>
              Cancel
            </button>
            <span className="mn-sg-keys">sent as a comment; press Address in the panel to deliver</span>
          </>
        ) : editing ? (
          <>
            <button
              type="button"
              className="mn-sg-primary"
              disabled={busy}
              onClick={() => void applyDraft()}
            >
              Apply
            </button>
            <button type="button" disabled={busy} onClick={cancelEdit}>
              Cancel
            </button>
            <span className="mn-sg-keys">⌘/Ctrl+Enter applies · Esc cancels</span>
          </>
        ) : (
          <>
            {hasChange && (
              <button
                type="button"
                className="mn-sg-primary"
                disabled={busy}
                onClick={() => void accept()}
              >
                Accept
              </button>
            )}
            <button type="button" disabled={busy} onClick={startEdit}>
              {hasChange ? 'Edit' : 'Edit passage'}
            </button>
            {!hasChange && (
              <button type="button" disabled={busy} onClick={startSend}>
                Send to agent
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void reject()}
            >
              {hasChange ? 'Reject' : 'Dismiss'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
