import { useState } from 'react'
import { fnv1a, useEdit } from './EditContext'
import { postComment } from './feedback'
import { useFeedback } from './FeedbackContext'
import type { Suggestion } from './suggestions'

// The author's side of one suggestion: the three verdicts and the state of
// the two small editors (rewriting the proposal, wording a message to the
// agent). Shared by the in-place view (SuggestionInline) and the card
// (SuggestionCards). Applying goes through the same conflict-checked,
// undoable, auto-committed save as every other in-page edit.
export function useSuggestion(s: Suggestion, range: [number, number]) {
  const { replaceRanges, body, path } = useEdit()
  const { decideSuggestion, refresh, setHudOpen } = useFeedback()
  const [editing, setEditing] = useState(false)
  // Handing a remark to the agent: the note becomes a comment on the passage
  // (editable first), delivered like any other comment via Address.
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState(s.note ?? '')
  const [draft, setDraft] = useState(s.replace ?? s.find)
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      // eslint-disable-next-line no-alert
      window.alert(String(err instanceof Error ? err.message : err))
    } finally {
      setBusy(false)
    }
  }

  const apply = (text: string, edited: boolean) =>
    run(async () => {
      if (text !== s.find) {
        await replaceRanges(
          [{ start: range[0], end: range[1], text }],
          `suggestion ${s.id} ${edited ? 'edited' : 'accepted'}`,
        )
      }
      await decideSuggestion(s.id, 'accepted', edited ? text : undefined)
    })

  return {
    hasChange: typeof s.replace === 'string',
    busy,
    editing,
    sending,
    draft,
    message,
    setDraft,
    setMessage,
    startEdit: () => setEditing(true),
    cancelEdit: () => {
      setEditing(false)
      setDraft(s.replace ?? s.find)
    },
    startSend: () => setSending(true),
    cancelSend: () => setSending(false),
    accept: () => apply(s.replace as string, false),
    applyDraft: () => apply(draft, draft !== s.replace),
    reject: () => run(() => decideSuggestion(s.id, 'rejected')),
    send: () =>
      run(async () => {
        if (!message.trim()) return
        await postComment(
          { kind: 'block', path, range, excerpt: s.find, anchorHash: fnv1a(body) },
          message.trim(),
        )
        await decideSuggestion(s.id, 'sent')
        await refresh()
        setHudOpen(true)
      }),
  }
}
