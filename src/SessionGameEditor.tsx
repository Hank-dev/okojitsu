import { useState } from 'react'
import type { Game, PlayerRole } from './types'
import { LEVEL_META } from './types'
import GameDetailDialog from './GameDetailDialog'
import { getIncompleteGameFields } from './sharedGames'

function lines(value: string) { return value.split('\n') }
function clean(game: Game): Game {
  const nonEmpty = (values: string[]) => values.map(value => value.trim()).filter(Boolean)
  return { ...game, title: game.title.trim(), startingPosition: game.startingPosition.trim(),
    constraints: nonEmpty(game.constraints),
    taskFocus: nonEmpty(game.taskFocus ?? []),
    players: game.players.map(player => ({ ...player, role: player.role.trim(), objective: player.objective.trim(), winCondition: player.winCondition.trim() || player.objective.trim(), constraints: nonEmpty(player.constraints), taskFocus: nonEmpty(player.taskFocus ?? []) })),
  }
}

export default function SessionGameEditor({ game, libraryTitle, sourceAvailable, isAdjusted, canCreate, canUpdate, onSave, onRestore, onCreate, onUpdate, onClose }: {
  game: Game; libraryTitle: string; sourceAvailable: boolean; isAdjusted: boolean; canCreate: boolean; canUpdate: boolean;
  onSave: (game: Game) => void; onRestore: () => void; onCreate: (game: Game) => Promise<void>; onUpdate: (game: Game) => Promise<void>; onClose: () => void;
}) {
  const [value, setValue] = useState(() => structuredClone(game))
  const [error, setError] = useState('')
  const [operation, setOperation] = useState<'create' | 'update' | null>(null)
  const [confirmingUpdate, setConfirmingUpdate] = useState(false)
  const [openPlayerExtras, setOpenPlayerExtras] = useState<Record<number, boolean>>(() => {
    const initial: Record<number, boolean> = {}
    game.players.forEach((player, index) => {
      if (player.constraints.length > 0 || (player.taskFocus?.length ?? 0) > 0) initial[index] = true
    })
    return initial
  })
  const [rulesOpen, setRulesOpen] = useState(() =>
    game.constraints.length > 0 || Boolean(game.roundOutcome?.trim()) || (game.taskFocus?.length ?? 0) > 0,
  )
  const [notesOpen, setNotesOpen] = useState(() =>
    Boolean(game.designRationale?.trim()) || Boolean(game.progressionNotes?.trim()),
  )
  const playerField = (index: number, field: keyof PlayerRole, next: string | string[]) => setValue(current => ({
    ...current,
    players: current.players.map((player, i) => i === index
      ? { ...player, [field]: next, ...(field === 'objective' && player.winCondition === player.objective ? { winCondition: String(next) } : {}) }
      : player),
  }))
  const validated = () => {
    const result = clean(value)
    const missing = getIncompleteGameFields(result)
    if (missing.length) { setError(`Complete these fields: ${missing.join(', ')}.`); return null }
    setError('')
    return result
  }
  const create = async () => {
    if (operation) return
    const result = validated()
    if (!result) return
    setOperation('create')
    try { await onCreate(result) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to create a game draft.') }
    finally { setOperation(null) }
  }
  const update = async () => {
    if (!canUpdate || !sourceAvailable || operation) return
    const result = validated()
    if (!result) return
    setOperation('update')
    try { await onUpdate(result) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update the library game.') }
    finally { setOperation(null) }
  }
  const rulesFilledCount =
    (value.constraints.some(item => item.trim()) ? 1 : 0)
    + (value.roundOutcome?.trim() ? 1 : 0)
    + ((value.taskFocus ?? []).some(item => item.trim()) ? 1 : 0)
  const notesFilledCount =
    (value.designRationale?.trim() ? 1 : 0)
    + (value.progressionNotes?.trim() ? 1 : 0)
  return <GameDetailDialog title="Adjust game for this session" onClose={() => { if (!operation) onClose() }}>
    <div className="session-game-editor">
      <header className="session-game-editor-header">
        <div>
          <h2>Adjust game</h2>
          <p className="gf-help session-game-editor-note">Applies to this session only unless you update the library.</p>
        </div>
        <button type="button" className="btn btn-secondary detail-close-btn" disabled={Boolean(operation)} onClick={onClose}>Cancel</button>
      </header>
      <form onSubmit={event => { event.preventDefault(); if (operation || confirmingUpdate) return; const result = validated(); if (result) onSave(result) }}>
        <fieldset disabled={Boolean(operation)}>
          <div className="gf-row-title-meta">
            <div className="gf-field"><label htmlFor="variation-title">Game title</label><input id="variation-title" value={value.title} required onChange={event => setValue({ ...value, title: event.target.value })} /></div>
            <div className="gf-field"><label htmlFor="variation-level">Difficulty</label><select id="variation-level" value={value.level} onChange={event => setValue({ ...value, level: event.target.value })}>{Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}</select></div>
            <div className="gf-field"><label htmlFor="variation-type">Type</label><select id="variation-type" value={value.type} onChange={event => setValue({ ...value, type: event.target.value })}><option value="continuous">Continuous</option><option value="terminal">Terminal</option><option value="mixed">Mixed</option></select></div>
          </div>
          <div className="gf-field"><label htmlFor="variation-start">Starting position</label><textarea id="variation-start" rows={2} value={value.startingPosition} required onChange={event => setValue({ ...value, startingPosition: event.target.value })} /></div>
          <div className="gf-section-bar">
            <div className="gf-section-heading">Players</div>
            <div className="session-game-editor-player-actions">
              <button type="button" className="btn btn-secondary gf-compact-btn" onClick={() => setValue({ ...value, players: [...value.players, { role: `Player ${value.players.length + 1}`, objective: '', winCondition: '', constraints: [], taskFocus: [] }] })}>Add player</button>
              {value.players.length > 1 && <button type="button" className="btn btn-secondary gf-compact-btn" onClick={() => setValue({ ...value, players: value.players.slice(0, -1) })}>Remove last player</button>}
            </div>
          </div>
          <div className="gf-players">
            {value.players.map((player, index) => {
              const extrasCount =
                (player.constraints.some(item => item.trim()) ? 1 : 0)
                + ((player.taskFocus ?? []).some(item => item.trim()) ? 1 : 0)
              return <section className="gf-player-card" key={index}>
                <div className="gf-field gf-player-role-field"><label htmlFor={`variation-role-${index}`}>Player {index + 1} role</label><input id={`variation-role-${index}`} value={player.role} required onChange={event => playerField(index, 'role', event.target.value)} /></div>
                <div className="gf-field"><label htmlFor={`variation-objective-${index}`}>Task objective</label><textarea id={`variation-objective-${index}`} rows={3} value={player.objective} required onChange={event => playerField(index, 'objective', event.target.value)} /></div>
                <div className="gf-field"><label htmlFor={`variation-win-${index}`}>Wins by</label><textarea id={`variation-win-${index}`} rows={2} value={player.winCondition === player.objective ? '' : player.winCondition} onChange={event => playerField(index, 'winCondition', event.target.value)} /></div>
                <details className="gf-subdetails" open={Boolean(openPlayerExtras[index])} onToggle={event => {
                  const isOpen = event.currentTarget.open
                  setOpenPlayerExtras(prev => (prev[index] === isOpen ? prev : { ...prev, [index]: isOpen }))
                }}>
                  <summary>
                    <span>Constraints &amp; focus</span>
                    {extrasCount > 0 && <span className="gf-drawer-count">{extrasCount}</span>}
                  </summary>
                  <div className="gf-subdetails-body">
                    <div className="gf-field"><label htmlFor={`variation-player-constraints-${index}`}>Player constraints (one per line)</label><textarea id={`variation-player-constraints-${index}`} rows={2} value={player.constraints.join('\n')} onChange={event => playerField(index, 'constraints', lines(event.target.value))} /></div>
                    <div className="gf-field"><label htmlFor={`variation-focus-${index}`}>Task focus (one per line)</label><textarea id={`variation-focus-${index}`} rows={2} value={(player.taskFocus ?? []).join('\n')} onChange={event => playerField(index, 'taskFocus', lines(event.target.value))} /></div>
                  </div>
                </details>
              </section>
            })}
          </div>
          <div className="gf-drawers">
            <details className="gf-drawer" open={rulesOpen} onToggle={event => setRulesOpen(event.currentTarget.open)}>
              <summary>
                <span>Constraints &amp; round rules</span>
                {rulesFilledCount > 0 && <span className="gf-drawer-count">{rulesFilledCount}</span>}
              </summary>
              <div className="gf-drawer-body">
                <div className="gf-field"><label htmlFor="variation-constraints">Shared constraints (one per line)</label><textarea id="variation-constraints" rows={2} value={value.constraints.join('\n')} onChange={event => setValue({ ...value, constraints: lines(event.target.value) })} /></div>
                <div className="gf-row-2">
                  <div className="gf-field"><label htmlFor="variation-outcome">Win &amp; reset</label><textarea id="variation-outcome" rows={2} value={value.roundOutcome ?? ''} onChange={event => setValue({ ...value, roundOutcome: event.target.value })} /></div>
                  <div className="gf-field"><label htmlFor="variation-shared-focus">Shared task focus (one per line)</label><textarea id="variation-shared-focus" rows={2} value={(value.taskFocus ?? []).join('\n')} onChange={event => setValue({ ...value, taskFocus: lines(event.target.value) })} /></div>
                </div>
              </div>
            </details>
            <details className="gf-drawer" open={notesOpen} onToggle={event => setNotesOpen(event.currentTarget.open)}>
              <summary>
                <span>Coaching notes</span>
                {notesFilledCount > 0 && <span className="gf-drawer-count">{notesFilledCount}</span>}
              </summary>
              <div className="gf-drawer-body">
                <div className="gf-row-2">
                  <div className="gf-field"><label htmlFor="variation-rationale">Design rationale</label><textarea id="variation-rationale" rows={2} value={value.designRationale ?? ''} onChange={event => setValue({ ...value, designRationale: event.target.value })} /></div>
                  <div className="gf-field"><label htmlFor="variation-progression">Progression &amp; scaling</label><textarea id="variation-progression" rows={2} value={value.progressionNotes ?? ''} onChange={event => setValue({ ...value, progressionNotes: event.target.value })} /></div>
                </div>
              </div>
            </details>
          </div>
          {error && <p className="gf-error" role="alert">{error}</p>}
          {confirmingUpdate ? <section className="session-game-editor-confirm" aria-labelledby="variation-update-heading">
            <h3 id="variation-update-heading">Update “{libraryTitle}” for all coaches?</h3>
            <p>This saves your edits in this session draft and permanently updates the shared library game for future use. Previously saved sessions keep their instructions. You still need to publish this session.</p>
            <div className="session-game-editor-actions"><button type="button" className="btn btn-primary" autoFocus onClick={() => { void update() }}>Update shared game</button><button type="button" className="btn btn-secondary" onClick={() => { setConfirmingUpdate(false); setError('') }}>Keep editing</button></div>
          </section> : <>
            <div className="session-game-editor-actions"><button type="submit" className="btn btn-primary">Save to this session</button>{canUpdate && sourceAvailable && <button type="button" className="btn btn-secondary" onClick={() => { if (validated()) setConfirmingUpdate(true) }}>Save to session and update library</button>}{canCreate && <button type="button" className="btn btn-secondary" onClick={() => { void create() }}>Create as new game</button>}{isAdjusted && sourceAvailable && <button type="button" className="btn btn-secondary" onClick={onRestore}>Use library version</button>}</div>
            <p className="gf-help session-game-editor-foot-help">{canCreate ? 'Create as new game opens a separate library draft for review and publishing.' : 'Only admins can update the shared library or create a new library game.'}</p>
          </>}
        </fieldset>
      </form>
      {operation && <p role="status">{operation === 'create' ? 'Opening new game draft…' : 'Saving session changes and updating the library…'}</p>}
    </div>
  </GameDetailDialog>
}
