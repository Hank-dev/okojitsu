import type { SessionDraftSummary } from './sharedSessionDrafts'

export default function SessionDraftList({ drafts, error, loading = false, busyDraftId = null, onOpen, onPublish, onDiscard }: {
  drafts: SessionDraftSummary[]
  error: string
  loading?: boolean
  busyDraftId?: string | null
  onOpen: (id: string) => void
  onPublish?: (draft: SessionDraftSummary) => void
  onDiscard?: (draft: SessionDraftSummary) => void
}) {
  if (!drafts.length) {
    if (error) return <div className="planning-placeholder" role="alert"><h3>Drafts unavailable</h3><p>{error}</p><p>We’ll reconnect automatically. Your saved drafts will appear here when the connection returns.</p></div>
    if (loading) return <div className="planning-placeholder" role="status"><h3>Loading session drafts</h3><p>Looking for your saved plans…</p></div>
    return <div className="planning-placeholder"><h3>No session drafts yet</h3><p>Start a session above. Your draft will appear here so you can continue planning on any device.</p></div>
  }
  return <>
    {error && <p className="builder-session-error" role="alert">{error}</p>}
    <div className="sessions-browser-list session-draft-list">{drafts.map(draft => {
      const isEdit = draft.publishMode === 'replace'
      const busy = busyDraftId === draft.id
      return (
        <div key={draft.id} className="session-draft-row">
          <button type="button" className="sessions-browser-item" onClick={() => onOpen(draft.id)}>
            <span className="session-draft-title-line">
              <strong>{draft.title.trim() || 'Untitled session'}</strong>
              {isEdit && <span className="session-draft-badge">Unpublished edit</span>}
            </span>
            <span>Updated {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(draft.updatedAt))}</span>
          </button>
          {(onPublish || onDiscard) && (
            <div className="session-draft-row-actions">
              {onPublish && (
                <button type="button" className="btn btn-primary session-draft-action-btn" disabled={busy} onClick={() => onPublish(draft)}>
                  {busy ? 'Working…' : isEdit ? 'Publish edits' : 'Publish'}
                </button>
              )}
              {onDiscard && (
                <button type="button" className="btn btn-secondary session-draft-action-btn" disabled={busy} onClick={() => onDiscard(draft)}>
                  Discard
                </button>
              )}
            </div>
          )}
        </div>
      )
    })}</div>
  </>
}
