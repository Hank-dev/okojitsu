import { useEffect, useRef, useState, type RefObject } from 'react'
import { MAX_REVIEW_NOTE, VERDICT_LABELS, type ClassReview, type SaveReview, type Verdict } from './classReviews'
import { ApiError, errorMessage } from './api'

/** “How did it go?” after a class. Everything in it is optional. */
export default function ClassReviewForm({ games, saved, skipLabel, onSkip, onSave, onSaved, onBack, dirtyRef }: {
  games: readonly { id: string; title: string }[]
  saved?: ClassReview
  skipLabel: string
  onSkip: () => void
  onSave: SaveReview
  onSaved: () => void
  onBack?: () => void
  /** True while something here has not been saved. */
  dirtyRef?: RefObject<boolean>
}) {
  const [opened] = useState(saved) // the review as it was when the form opened: another phone may change it
  const [note, setNote] = useState(saved?.note ?? '')
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>(saved?.games ?? {})
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [error, setError] = useState('')
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => { headingRef.current?.focus() }, [])

  const changed = () => {
    setDirty(true)
    if (dirtyRef) dirtyRef.current = true
  }
  const pick = (id: string, verdict: Verdict) => {
    changed()
    setVerdicts(({ [id]: current, ...rest }) => current === verdict ? rest : { ...rest, [id]: verdict })
  }
  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const answered = Object.fromEntries(games.flatMap(({ id }) => verdicts[id] ? [[id, verdicts[id]]] : []))
      await onSave({ note, games: answered }, (conflict ? saved : opened)?.updatedAt ?? null)
      onSaved()
    } catch (cause) {
      setConflict(cause instanceof ApiError && cause.status === 409)
      setError(errorMessage(cause, 'Not saved. Check your connection and try again.'))
      setSaving(false)
    }
  }

  return <section className="class-review" aria-labelledby="class-review-title">
    {onBack && <button type="button" className="class-review-back" disabled={dirty || saving} onClick={onBack}>← Back to the class</button>}
    <h2 id="class-review-title" ref={headingRef} tabIndex={-1}>How did it go?</h2>
    <p className="class-review-help">Optional. You see it when you open or copy this class. Only coaches who can edit the class can read it.</p>
    {games.length > 0 && <ul className="class-review-games">
      {games.map(({ id, title }) => <li key={id}>
        <span>{title}</span>
        <div role="group" aria-label={title}>
          {(Object.keys(VERDICT_LABELS) as Verdict[]).map(verdict => (
            <button key={verdict} type="button" aria-pressed={verdicts[id] === verdict} disabled={saving} onClick={() => pick(id, verdict)}>{VERDICT_LABELS[verdict]}</button>
          ))}
        </div>
      </li>)}
    </ul>}
    <label className="class-review-note">
      <span>Note for next time</span>
      <textarea rows={2} maxLength={MAX_REVIEW_NOTE} value={note} disabled={saving} onChange={event => { changed(); setNote(event.target.value) }} />
    </label>
    {error && <div className="class-review-error" role="alert">
      <p>{error}</p>
      {conflict && saved?.note && <p>Saved note: “{saved.note}”</p>}
    </div>}
    <div className="class-review-actions">
      <button type="button" className="btn btn-secondary" disabled={saving} onClick={onSkip}>{skipLabel}</button>
      <button type="button" className="btn btn-primary" disabled={!dirty || saving} onClick={() => { void save() }}>{saving ? 'Saving…' : conflict ? 'Replace and save' : 'Save'}</button>
    </div>
  </section>
}
