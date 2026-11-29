import type { SessionDraftSummary } from './sharedSessionDrafts'

export default function SessionDraftList({ drafts, error, loading = false, onOpen }: {
  drafts: SessionDraftSummary[]; error: string; loading?: boolean; onOpen: (id: string) => void;
}) {
  if (!drafts.length) {
    if (error) return <div className="planning-placeholder" role="alert"><h3>Drafts unavailable</h3><p>{error}</p><p>We’ll reconnect automatically. Your saved drafts will appear here when the connection returns.</p></div>
    if (loading) return <div className="planning-placeholder" role="status"><h3>Loading session drafts</h3><p>Looking for your saved plans…</p></div>
    return <div className="planning-placeholder"><h3>No session drafts yet</h3><p>Start a session above. Your draft will appear here so you can continue planning on any device.</p></div>
  }
  return <>
    {error && <p className="builder-session-error" role="alert">{error}</p>}
    <div className="sessions-browser-list session-draft-list">{drafts.map(draft => (
      <button key={draft.id} type="button" className="sessions-browser-item" onClick={() => onOpen(draft.id)}>
        <strong>{draft.title.trim() || 'Untitled session'}</strong>
        <span>Updated {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(draft.updatedAt))}</span>
      </button>
    ))}</div>
  </>
}
