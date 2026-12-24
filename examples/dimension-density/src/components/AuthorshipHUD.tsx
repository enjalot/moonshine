import { useEffect, useState } from 'react'
import { useFeedback } from '../lib/FeedbackContext'
import type { Comment } from '../lib/feedback'
import { useEdit } from '../lib/EditContext'
import { locate, type Suggestion } from '../lib/suggestions'
import type { SlopFlaggedBlock } from '../lib/slop'
import EditHelp from './EditHelp'

// Bottom-right "authorship HUD": the author's view of the feedback loop and
// the dev-only Slop Lens (SlopSans + EDITORIAL.md prose detector).
// Comments accumulate by default — nothing is delivered to an agent until the
// author presses "Address" (or "Rewrite flagged passages", which queues block
// comments quoting the exact violations and writes address.json).
//
// Mounted only from EditChrome (dev-only). It is the one pill in the corner:
// with the feedback subsystem disabled (flag off / routes absent) it holds
// only the slop toggle (when flags exist) and editing help.

type Status = { dot: string; label: string }

function statusOf(caps: {
  harness: string | null
  alive: boolean
  mode: string | null
  addressRequestedAt: string | null
}): Status {
  if (!caps.harness) return { dot: 'mn-dot-off', label: 'no agent connected' }
  if (caps.alive && caps.mode === 'listen')
    return { dot: 'mn-dot-live', label: 'agent · listening' }
  if (caps.addressRequestedAt)
    return { dot: 'mn-dot-paused', label: 'agent · address queued' }
  if (caps.alive && caps.mode === 'paused')
    return { dot: 'mn-dot-paused', label: 'agent · paused' }
  return { dot: 'mn-dot-armed', label: 'agent · ready' }
}

function summarizeSlopBlock(b: SlopFlaggedBlock): string {
  const parts: string[] = []
  const phrases = b.spans.filter((s) => s.kind === 'phrase').length
  const templates = b.spans.filter((s) => s.kind === 'template').length
  const editorial = b.spans.filter((s) => s.kind === 'editorial').length
  if (templates > 0) parts.push(`${templates} pivot${templates === 1 ? '' : 's'}`)
  if (phrases > 0) parts.push(`${phrases} phrase${phrases === 1 ? '' : 's'}`)
  if (editorial > 0) parts.push(`${editorial} editorial`)
  if (b.passage?.flagged) parts.push(`score ${b.passage.score}`)
  return parts.join(' · ') || 'flagged'
}

export default function AuthorshipHUD() {
  const {
    caps,
    comments,
    setMode,
    dismiss,
    requestAddress,
    hudOpen,
    setHudOpen,
    suggestions,
    showSuggestions,
    setShowSuggestions,
    decideSuggestion,
    slop,
    showSlop,
    setShowSlop,
    useSlopFont,
    setUseSlopFont,
    slopEmDash,
    setSlopEmDash,
    isBlockQueuedForRewrite,
    queueSlopRewrite,
  } = useFeedback()
  const { body, path, replaceRanges } = useEdit()
  const [busy, setBusy] = useState(false)

  const totalSlopFlags = slop?.summary.totalFlags ?? 0
  const flaggedBlocks = slop?.flaggedBlocks ?? []

  // Feedback off: the pill holds the slop toggle (if flags exist) and editing help.
  if (!caps.enabled) {
    return (
      <div className="mn-chrome mn-hud">
        <div className="mn-hud-pill">
          {(totalSlopFlags > 0 || useSlopFont) && (
            <button
              type="button"
              className={`mn-hud-seg mn-hud-slop-toggle${showSlop ? ' is-on' : ''}`}
              role="switch"
              aria-checked={showSlop}
              title={showSlop ? 'Hide slop highlights in the page' : 'Show slop highlights in the page'}
              onClick={() => setShowSlop(!showSlop)}
            >
              <span className="mn-hud-switch" aria-hidden />
              <span className="mn-hud-label mn-hud-slop-word">
                {totalSlopFlags > 0 ? `${totalSlopFlags} slop` : 'slop font'}
              </span>
            </button>
          )}
          <EditHelp />
        </div>
      </div>
    )
  }

  const visible = comments.filter((c) => c.status !== 'dismissed')
  const active = visible.filter((c) => c.status === 'pending' || c.status === 'delivered')
  const resolved = visible.filter((c) => c.status === 'addressed')
  const status = statusOf(caps)
  const addressQueued = caps.addressRequestedAt !== null
  const autoOn = caps.control === 'listen'
  const unqueuedSlopBlocks = flaggedBlocks.filter((b) => !isBlockQueuedForRewrite(b))

  // Open suggestions for this article, each with where it sits in the current
  // body (null → the passage changed since the agent wrote it).
  const openSuggestions = suggestions
    .filter((s) => s.status === 'open' && s.path === path)
    .map((s) => ({ s, range: locate(s, body) }))
  // What "Accept all" can apply in one save: located proposals that do not
  // overlap an earlier one.
  const acceptable: { s: Suggestion; range: [number, number] }[] = []
  for (const item of [...openSuggestions].sort(
    (a, b) => (a.range?.[0] ?? 0) - (b.range?.[0] ?? 0),
  )) {
    if (!item.range || typeof item.s.replace !== 'string') continue
    const last = acceptable[acceptable.length - 1]
    if (last && item.range[0] < last.range[1]) continue
    acceptable.push({ s: item.s, range: item.range })
  }
  const acceptAll = async () => {
    await replaceRanges(
      acceptable.map(({ s, range }) => ({ start: range[0], end: range[1], text: s.replace as string })),
      `${acceptable.length} suggestions accepted`,
    )
    for (const { s } of acceptable) await decideSuggestion(s.id, 'accepted')
  }
  const rejectAll = async () => {
    for (const { s } of openSuggestions) await decideSuggestion(s.id, 'rejected')
  }
  const showCard = (id: string) => {
    setShowSuggestions(true)
    // The card mounts on the next render when the toggle was off.
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document.getElementById(`mn-sg-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
      ),
    )
  }
  const jumpToSlopBlock = (startOffset: number) => {
    if (!showSlop) setShowSlop(true)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = document.getElementById(`mn-slop-blk-${startOffset}`)
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }),
    )
  }

  const run = async (fn: () => Promise<void>, what: string) => {
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      // eslint-disable-next-line no-alert
      window.alert(`Could not ${what}: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mn-chrome mn-hud" role="region" aria-label="Authorship feedback">
      {/* One pill: slop lens (when flagged or font preview active), suggestions
          (when there are any), the agent's status, and the editing help. */}
      <div className="mn-hud-pill">
        {(totalSlopFlags > 0 || useSlopFont) && (
          <button
            type="button"
            className={`mn-hud-seg mn-hud-slop-toggle${showSlop ? ' is-on' : ''}`}
            role="switch"
            aria-checked={showSlop}
            title={showSlop ? 'Hide slop highlights in the page' : 'Show slop highlights in the page'}
            onClick={() => setShowSlop(!showSlop)}
          >
            <span className="mn-hud-switch" aria-hidden />
            <span className="mn-hud-label mn-hud-slop-word">
              {totalSlopFlags > 0 ? `${totalSlopFlags} slop` : 'slop font'}
            </span>
          </button>
        )}
        {openSuggestions.length > 0 && (
          <button
            type="button"
            className={`mn-hud-seg mn-hud-sg-toggle${showSuggestions ? ' is-on' : ''}`}
            role="switch"
            aria-checked={showSuggestions}
            title={showSuggestions ? 'Hide suggestions in the page' : 'Show suggestions in the page'}
            onClick={() => setShowSuggestions(!showSuggestions)}
          >
            <span className="mn-hud-switch" aria-hidden />
            <span className="mn-hud-label">
              {openSuggestions.length} suggestion{openSuggestions.length === 1 ? '' : 's'}
            </span>
          </button>
        )}
        <button type="button" className="mn-hud-seg mn-hud-bar" aria-expanded={hudOpen} onClick={() => setHudOpen(!hudOpen)}>
          <span className={`mn-dot ${status.dot}`} aria-hidden />
          <span className="mn-hud-label">{status.label}</span>
          {active.length > 0 && <span className="mn-hud-badge">{active.length}</span>}
          <span className="mn-hud-caret">{hudOpen ? '▾' : '▸'}</span>
        </button>
        <EditHelp />
      </div>

      {hudOpen && (
        <div className="mn-hud-body">
          {active.length > 0 && (
            <AddressPanel
              count={active.length}
              queued={addressQueued}
              busy={busy}
              caps={caps}
              onAddress={() => void run(requestAddress, 'request addressing')}
            />
          )}

          <div className="mn-hud-controls">
            <label className="mn-hud-auto" title="When on, the agent picks up new comments on its own (turn boundaries + idle listener). When off, comments accumulate until you press Address.">
              <input
                type="checkbox"
                checked={autoOn}
                disabled={busy || !caps.harness}
                onChange={(e) =>
                  void run(() => setMode(e.target.checked ? 'listen' : 'accumulate'), 'update mode')
                }
              />{' '}
              auto-address new comments
            </label>
            {caps.alive && caps.mode === 'listen' && (
              <button type="button" disabled={busy} onClick={() => void run(() => setMode('paused'), 'pause')}>
                Pause
              </button>
            )}
            {caps.alive && caps.mode === 'paused' && (
              <button type="button" disabled={busy} onClick={() => void run(() => setMode('listen'), 'resume')}>
                Resume
              </button>
            )}
            {caps.alive && (
              <button type="button" disabled={busy} onClick={() => void run(() => setMode('stopped'), 'stop')}>
                Stop listener
              </button>
            )}
          </div>

          {autoOn && !caps.alive && caps.harness && (
            <p className="mn-hud-note">
              Auto is on, but no idle listener is running. Comments are picked up when the
              session is next active; start the adapter's listener for idle coverage.
            </p>
          )}

          {!caps.harness && (
            <p className="mn-hud-note">
              No agent connected yet. Comments are saved and delivered once an agent with the
              moonshine adapter takes a turn.
            </p>
          )}

          {slop && (
            <div className="mn-hud-slop-section">
              <h4 className="mn-hud-section">
                Slop lens (
                {totalSlopFlags > 0
                  ? `${totalSlopFlags} flag${totalSlopFlags === 1 ? '' : 's'} · ${flaggedBlocks.length} passage${flaggedBlocks.length === 1 ? '' : 's'}`
                  : 'clean'}
                )
              </h4>

              {flaggedBlocks.length > 0 && (
                <div className="mn-hud-slop-cta">
                  {unqueuedSlopBlocks.length > 0 ? (
                    <button
                      type="button"
                      className="mn-hud-slop-rewrite"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await queueSlopRewrite(unqueuedSlopBlocks)
                        }, 'queue slop rewrite comments')
                      }
                    >
                      Rewrite {unqueuedSlopBlocks.length} flagged passage
                      {unqueuedSlopBlocks.length === 1 ? '' : 's'}
                    </button>
                  ) : (
                    <p className="mn-hud-note">
                      All {flaggedBlocks.length} flagged passage{flaggedBlocks.length === 1 ? '' : 's'} queued as open comments.
                    </p>
                  )}
                </div>
              )}

              <div className="mn-hud-slop-opts">
                <label className="mn-hud-auto">
                  <input
                    type="checkbox"
                    checked={showSlop}
                    onChange={(e) => setShowSlop(e.target.checked)}
                  />{' '}
                  highlights
                </label>
                <label className="mn-hud-auto" title="Swap body prose to SlopSans.woff2 to preview OpenType ligature squiggles directly">
                  <input
                    type="checkbox"
                    checked={useSlopFont}
                    onChange={(e) => setUseSlopFont(e.target.checked)}
                  />{' '}
                  Slop Sans font
                </label>
                <label className="mn-hud-auto" title="Include prose em-dash checks from EDITORIAL.md">
                  <input
                    type="checkbox"
                    checked={slopEmDash}
                    onChange={(e) => setSlopEmDash(e.target.checked)}
                  />{' '}
                  em dashes
                </label>
              </div>

              {flaggedBlocks.length > 0 && (
                <ul className="mn-hud-list">
                  {flaggedBlocks.slice(0, 12).map((b) => {
                    const queued = isBlockQueuedForRewrite(b)
                    const preview =
                      b.spans[0]?.text.replace(/\s+/g, ' ').trim() ||
                      b.excerpt.replace(/\s+/g, ' ').trim().slice(0, 96)
                    return (
                      <li key={b.start} className="mn-hud-item">
                        <div className="mn-hud-item-head">
                          <span className="mn-hud-item-where mn-hud-slop-where">
                            {summarizeSlopBlock(b)}
                          </span>
                          <button
                            type="button"
                            className="mn-hud-slop-row-btn"
                            disabled={busy || queued}
                            onClick={() =>
                              void run(async () => {
                                await queueSlopRewrite([b])
                              }, 'queue rewrite comment')
                            }
                          >
                            {queued ? 'queued' : 'Rewrite'}
                          </button>
                        </div>
                        <button
                          type="button"
                          className="mn-hud-sg-jump"
                          onClick={() => jumpToSlopBlock(b.start)}
                        >
                          “{preview.slice(0, 110)}”
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}

              <p className="mn-hud-slop-credit">
                <a href="https://github.com/context-dot-dev/slopsans" target="_blank" rel="noreferrer">
                  Slop Sans
                </a>{' '}
                · DualDet-v3-9B ranker by{' '}
                <a href="https://ecogpt.com" target="_blank" rel="noreferrer">
                  EcoGPT
                </a>
              </p>
            </div>
          )}

          {active.length > 0 && (
            <>
              <h4 className="mn-hud-section">Open ({active.length})</h4>
              <ul className="mn-hud-list">
                {active.map((c) => (
                  <CommentRow key={c.id} c={c} onDismiss={() => void dismiss(c.id)} />
                ))}
              </ul>
            </>
          )}

          {resolved.length > 0 && (
            <>
              <h4 className="mn-hud-section">Addressed ({resolved.length})</h4>
              <ul className="mn-hud-list">
                {resolved.slice(0, 8).map((c) => (
                  <CommentRow key={c.id} c={c} onDismiss={() => void dismiss(c.id)} />
                ))}
              </ul>
            </>
          )}

          {openSuggestions.length > 0 && (
            <>
              <h4 className="mn-hud-section">Suggestions ({openSuggestions.length})</h4>
              <div className="mn-hud-controls">
                {acceptable.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      // eslint-disable-next-line no-alert
                      if (window.confirm(`Apply ${acceptable.length} suggested change${acceptable.length === 1 ? '' : 's'} as proposed?`)) {
                        void run(acceptAll, 'accept the suggestions')
                      }
                    }}
                  >
                    Accept all ({acceptable.length})
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    // eslint-disable-next-line no-alert
                    if (window.confirm(`Reject all ${openSuggestions.length} open suggestions?`)) {
                      void run(rejectAll, 'reject the suggestions')
                    }
                  }}
                >
                  Reject all
                </button>
              </div>
              <ul className="mn-hud-list">
                {openSuggestions.map(({ s, range }) => (
                  <li key={s.id} className="mn-hud-item">
                    <div className="mn-hud-item-head">
                      <span className="mn-hud-item-where">
                        {typeof s.replace === 'string' ? 'change' : 'remark'}
                        {s.source ? ` · ${s.source}` : ''}
                        {!range ? ' · passage changed' : ''}
                      </span>
                      <button
                        type="button"
                        aria-label="Reject suggestion"
                        onClick={() => void run(() => decideSuggestion(s.id, 'rejected'), 'reject')}
                      >
                        ×
                      </button>
                    </div>
                    {range ? (
                      <button type="button" className="mn-hud-sg-jump" onClick={() => showCard(s.id)}>
                        {s.note ?? s.find.slice(0, 120)}
                      </button>
                    ) : (
                      <p className="mn-hud-item-text">
                        {s.note ? `${s.note} ` : ''}(was: “{s.find.slice(0, 100)}”)
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}

          {visible.length === 0 && (
            <p className="mn-hud-note">
              No comments yet. Hold ⌘/Ctrl, open a passage or figure, and use 💬 to send one.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

// The Address button and its post-click status. The button writes an address
// request (address.json); what happens next depends on what's connected, and
// we say so honestly instead of promising a pickup we can't guarantee (see
// FEEDBACK.md cold-start caveat). The example prompt both wakes an idle
// session and tells it exactly what to do.
function AddressPanel({
  count,
  queued,
  busy,
  caps,
  onAddress,
}: {
  count: number
  queued: boolean
  busy: boolean
  caps: { harness: string | null; alive: boolean; project: string | null }
  onAddress: () => void
}) {
  const prompt = `address my moonshine comments on ${caps.project ?? 'this article'}`
  return (
    <div className="mn-hud-address-panel">
      {!queued ? (
        <button type="button" className="mn-hud-address" disabled={busy} onClick={onAddress}>
          Address {count} comment{count === 1 ? '' : 's'}
        </button>
      ) : (
        <p className="mn-hud-note">
          {caps.alive
            ? 'Address requested — the listener picks these up on its next tick (~90s).'
            : caps.harness
              ? 'Address queued — the agent adapter delivers these when the authoring session next takes a turn. To have them handled right away, send that session a message:'
              : 'Address queued — delivered once an agent connects.'}
        </p>
      )}
      {caps.harness && !caps.alive && (
        <PromptHint prompt={prompt} label={queued ? undefined : 'or ask the chat directly:'} />
      )}
    </div>
  )
}

function PromptHint({ prompt, label }: { prompt: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])
  return (
    <div className="mn-hud-prompt">
      {label && <span className="mn-hud-prompt-label">{label}</span>}
      <code>{prompt}</code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(prompt)
          setCopied(true)
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

function CommentRow({ c, onDismiss }: { c: Comment; onDismiss: () => void }) {
  const where = c.target.figureId ?? c.target.path
  return (
    <li className={`mn-hud-item mn-hud-item-${c.status}`}>
      <div className="mn-hud-item-head">
        <span className="mn-hud-item-where" title={where}>
          {c.target.kind}
          {c.target.figureId ? ` · ${c.target.figureId}` : ''}
        </span>
        <button type="button" aria-label="Dismiss comment" onClick={onDismiss}>
          ×
        </button>
      </div>
      <p className="mn-hud-item-text">{c.comment}</p>
      {c.reply && <p className="mn-hud-item-reply">↳ {c.reply}</p>}
      {c.status === 'delivered' && <span className="mn-hud-item-tag">picked up…</span>}
    </li>
  )
}
