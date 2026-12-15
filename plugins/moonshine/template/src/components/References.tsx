import { useContext } from 'react'
import { CiteOrderContext, refId, references } from '../lib/citations'

// The reference list, written from what the article cites: only cited
// works, in the order their numbers first appear. A <footer> so the
// article's children stay one-to-one with markdown blocks (the reorder
// and insert layers skip footers).
export default function References() {
  const order = useContext(CiteOrderContext).filter((k) => references[k])
  if (order.length === 0) return null
  return (
    <footer className="mn-references" aria-labelledby="mn-references-label">
      <h2 id="mn-references-label">References</h2>
      <ol>
        {order.map((key) => {
          const r = references[key]
          const tail = [r.venue, r.year].filter(Boolean).join(', ')
          return (
            <li key={key} id={refId(key)}>
              {r.authors && <>{r.authors}. </>}
              {r.url ? (
                <a href={r.url} target="_blank" rel="noreferrer">
                  {r.title}
                </a>
              ) : (
                <span className="mn-references-title">{r.title}</span>
              )}
              .{tail && <> {tail}.</>}
              {r.note && <span className="mn-references-note"> {r.note}</span>}
            </li>
          )
        })}
      </ol>
    </footer>
  )
}
