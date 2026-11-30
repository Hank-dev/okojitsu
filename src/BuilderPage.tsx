import { useEffect, useMemo, useRef, useState } from 'react'
import type { CategoryMetaMap, Game, SessionGame, SessionPlan } from './types'
import { LEVEL_META } from './types'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { errorMessage, gameDrafts, sessionDrafts, updateSharedGameFromSession } from './api'
import { useLiveDraft, type LiveDraftModel } from './useLiveDraft'
import { applySessionDraftPatches, isSessionDraftDate, mergeRemoteSessionDraft, type SessionDraft, type SessionDraftPatch, type SessionDraftPatchPath } from './sharedSessionDrafts'
import { createBlankGameDraft, createGameDraftFromGame, type GameDraft } from './sharedGameDrafts'
import { createLibraryGameFromVariation, createSessionGameVariation, replaceSessionVariationWithGame, resolveSessionGame } from './sessionGameVariations'
import { reorderSessionGames } from './sessions'
import SessionGameEditor from './SessionGameEditor'
import GameDetailDialog from './GameDetailDialog'
import { GameDetailInline, type SessionGameContext } from './GameDetail'
import GameForm from './GameForm'
import GamePicker from './GamePicker'
import { GameSuggestions, SessionGenerator } from './PlanningTools'
import { familyNeighbours, hasDefaultGame, type FinderFamily } from './gameFinder'
import type { RegisterDraftExitGuard } from './draftNavigation'

const SESSION_DRAFT_MODEL: LiveDraftModel<SessionDraft, SessionDraftPatchPath, SessionDraftPatch, SessionPlan> = {
  ...sessionDrafts, apply: applySessionDraftPatches, mergeRemote: mergeRemoteSessionDraft,
}

const DRAG_DOTS = <span className="session-slot-drag-dots" aria-hidden="true"><span /><span /><span /><span /><span /><span /></span>

function SortableTechniqueSlot({ slot, index, onChange, onRemove, onFocus, onBlur }: { slot: SessionGame; index: number; onChange: (field: 'title' | 'text' | 'duration', value: string | number) => void; onRemove: () => void; onFocus: () => void; onBlur: () => void }) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({ id: slot.gameId })
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`session-slot technique-slot${isDragging ? ' is-dragging' : ''}`}>
    <button ref={setActivatorNodeRef} type="button" className="session-slot-drag-handle" aria-label={`Drag technique block ${index + 1} to reorder`} title="Drag to reorder" {...attributes} {...listeners}>{DRAG_DOTS}</button>
    <div className="session-slot-num">{index + 1}</div>
    <div className="technique-slot-fields"><span className="session-slot-cat">Technique / instruction</span>
      <label>Title<input value={slot.title ?? ''} onFocus={onFocus} onBlur={onBlur} onChange={event => onChange('title', event.target.value)} placeholder="e.g. Armbar from guard" /></label>
      <label>Instructions<textarea value={slot.text ?? ''} onFocus={onFocus} onBlur={onBlur} onChange={event => onChange('text', event.target.value)} placeholder="Describe what you will teach" rows={4} /></label>
    </div>
    <label className="session-slot-duration"><input aria-label="Technique duration in minutes" type="number" min={0} value={slot.duration} onFocus={onFocus} onBlur={onBlur} onChange={event => onChange('duration', Math.max(0, parseInt(event.target.value) || 0))} /><span>min</span></label>
    <button type="button" className="session-slot-remove" aria-label="Remove technique block" onClick={onRemove}>✕</button>
  </div>
}

function SortableSessionSlot({ slot, index, game, categoryMeta, onOpen, onAdjust, onDurationChange, onRemove }: { slot: SessionGame; index: number; game: Game; categoryMeta: CategoryMetaMap; onOpen: () => void; onAdjust: () => void; onDurationChange: (duration: number) => void; onRemove: () => void }) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({ id: slot.gameId })
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`session-slot${isDragging ? ' is-dragging' : ''}`}>
      <button ref={setActivatorNodeRef} type="button" className="session-slot-drag-handle" aria-label={`Drag ${game.title} to reorder`} title="Drag to reorder" {...attributes} {...listeners}>{DRAG_DOTS}</button>
      <div className="session-slot-num">{index + 1}</div>
      <div className="session-slot-info">
        <button type="button" className="session-slot-title" onClick={onOpen}>{game.title}</button>
        <div className="session-slot-cat">{categoryMeta[game.category]?.label}{slot.variation && <span className="session-variation-badge">Adjusted</span>}</div>
      </div>
      <button type="button" className="session-slot-view" onClick={onOpen} aria-label={`View details for ${game.title}`}>View game</button>
      <button type="button" className="session-slot-view" onClick={onAdjust} aria-label={`Adjust ${game.title} for this session`}>Adjust game</button>
      <div className="session-slot-duration">
        <input type="number" value={slot.duration} onChange={event => onDurationChange(parseInt(event.target.value) || 0)} min={1} max={30} /><span>min</span>
      </div>
      <button type="button" className="session-slot-remove" aria-label={`Remove ${game.title}`} onClick={onRemove}>✕</button>
    </div>
  )
}

export default function BuilderPage({ draft, games, sessions, categoryMeta, isAdmin, onPublished, onDiscarded, onClose, onRefreshGames, onRefreshSessions, onSelect, onGamePublished, onOpenClassSetupGuide, registerExitGuard, onDraftSaved }: { draft: SessionDraft; games: Game[]; sessions: SessionPlan[]; categoryMeta: CategoryMetaMap; isAdmin: boolean; onPublished: (session: SessionPlan) => void; onDiscarded: () => void; onClose: () => void; onRefreshGames: () => Promise<void>; onRefreshSessions: () => Promise<void>; onSelect: (g: Game, context?: SessionGameContext) => void; onGamePublished: () => void; onOpenClassSetupGuide: () => void; registerExitGuard: RegisterDraftExitGuard; onDraftSaved: (draft: SessionDraft) => void }) {
  const liveDraft = useLiveDraft(draft, onPublished, SESSION_DRAFT_MODEL)
  const latestLiveDraft = useRef(liveDraft)
  latestLiveDraft.current = liveDraft
  useEffect(() => registerExitGuard(async () => {
    const current = latestLiveDraft.current
    if (current.terminalState) return true
    if (!await current.close()) return false
    onDraftSaved(current.getDraft())
    return true
  }), [registerExitGuard, onDraftSaved])
  const { session } = liveDraft.draft
  const { title, date, focus, notes, games: slots } = session
  const terminalHandledRef = useRef(false)
  const slotsRef = useRef(slots)
  const [automaticToolsOpen, setAutomaticToolsOpen] = useState(false)
  const [isSavingSession, setIsSavingSession] = useState(false)
  const [saveSessionError, setSaveSessionError] = useState('')
  const [activeDraft, setActiveDraft] = useState<GameDraft | null>(null)
  const [draftError, setDraftError] = useState('')
  const [gameUpdateMessage, setGameUpdateMessage] = useState('')
  const [adjustingGame, setAdjustingGame] = useState<{ sourceId: string; game: Game; source: Game | undefined } | null>(null)
  const [pickerDetail, setPickerDetail] = useState<{ gameId: string; family: FinderFamily | null } | null>(null)
  const gameDraftSourceRef = useRef<string | null>(null)
  const gameById = useMemo(() => new Map(games.map(game => [game.id, game])), [games])
  const addedGameIds = useMemo(() => new Set(slots.filter(slot => slot.kind !== 'technique').map(slot => slot.gameId)), [slots])
  const pickerGame = pickerDetail ? gameById.get(pickerDetail.gameId) ?? null : null
  const pickerLadder = pickerGame && pickerDetail?.family ? familyNeighbours(pickerDetail.family, pickerGame.id) : null
  const builderCategories = useMemo(() => {
    const present = new Set(games.map(game => game.category))
    return Object.entries(categoryMeta).filter(([key]) => present.has(key))
  }, [games, categoryMeta])
  const totalDuration = slots.reduce((sum, slot) => sum + slot.duration, 0)
  const locked = Boolean(activeDraft) || Boolean(adjustingGame) || isSavingSession

  useEffect(() => {
    if (!liveDraft.terminalState || terminalHandledRef.current) return
    terminalHandledRef.current = true
    onDiscarded()
  }, [liveDraft.terminalState, onDiscarded])

  useEffect(() => { slotsRef.current = slots }, [slots])

  const updateSlots = (next: SessionGame[] | ((current: SessionGame[]) => SessionGame[])) => {
    const value = typeof next === 'function' ? next(slotsRef.current) : next
    slotsRef.current = value
    liveDraft.update({ path: 'games', value })
  }

  const saveVariation = (sourceId: string, variation: Game) => {
    updateSlots(current => current.map(slot => slot.gameId === sourceId ? { ...slot, variation } : slot))
  }
  const updateVariationGame = async (source: Game | undefined, variation: Game) => {
    if (!isAdmin) throw new Error('Only admins can update library games.')
    if (!source) throw new Error('The original library game is no longer available.')
    saveVariation(source.id, variation)
    if (!await liveDraft.close()) throw new Error('The session changes could not be saved. The library has not been updated; try again when sync is restored.')
    await updateSharedGameFromSession(source, variation)
    setGameUpdateMessage('Session draft saved and library game updated. Publish the session when your plan is ready.')
    setAdjustingGame(null)
    setDraftError('')
    // Reload preserved session snapshots before showing the updated catalogue.
    await onRefreshSessions()
    await onRefreshGames()
  }
  const createVariationGame = async (sourceId: string, variation: Game) => {
    if (!isAdmin) throw new Error('Only admins can create library games.')
    saveVariation(sourceId, variation)
    // Save the session before handing off to the separate live library draft.
    if (!await liveDraft.close()) throw new Error('Save the session draft before creating a library game. Try again when sync is restored.')
    const newDraft = await gameDrafts.create(createGameDraftFromGame(`draft-${crypto.randomUUID()}`, createLibraryGameFromVariation(variation), 'create', null))
    gameDraftSourceRef.current = sourceId
    setAdjustingGame(null)
    setActiveDraft(newDraft)
  }

  const addGame = (game: Game) => {
    updateSlots(current => current.some(slot => slot.gameId === game.id) ? current : [...current, { gameId: game.id, duration: 6 }])
  }
  const addTechnique = () => updateSlots(current => [...current, { gameId: `technique-${crypto.randomUUID()}`, kind: 'technique', title: '', text: '', duration: 5 }])
  const openNewGameDraft = async () => {
    setDraftError('')
    gameDraftSourceRef.current = null
    try {
      setActiveDraft(await gameDrafts.create(createBlankGameDraft(`draft-${crypto.randomUUID()}`)))
    } catch (cause) {
      setDraftError(errorMessage(cause, 'Unable to open a new game draft.'))
    }
  }
  const handleDraftTerminal = async (state: 'published' | 'discarded', game: Game | null) => {
    const sourceId = gameDraftSourceRef.current
    gameDraftSourceRef.current = null
    setActiveDraft(null)
    if (state !== 'published' || !game) return
    try {
      await onRefreshGames()
      if (sourceId) {
        updateSlots(current => replaceSessionVariationWithGame(current, sourceId, game))
        return
      }
      addGame(game)
      onGamePublished()
    } catch (cause) {
      setDraftError(errorMessage(cause, 'The game was published, but the class builder could not refresh yet.'))
    }
  }
  const removeSlot = (index: number) => updateSlots(current => current.filter((_, other) => other !== index))
  const updateSlot = (index: number, field: keyof SessionGame, value: SessionGame[keyof SessionGame]) => updateSlots(current => current.map((slot, other) => other === index ? { ...slot, [field]: value } : slot))
  const dragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const reorderSlot = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    updateSlots(current => reorderSessionGames(current, current.findIndex(slot => slot.gameId === active.id), current.findIndex(slot => slot.gameId === over.id)))
  }

  const saveSession = async () => {
    if (slots.length === 0) return
    if (!title.trim()) { setSaveSessionError('Add a session title before publishing.'); return }
    if (!isSessionDraftDate(date)) { setSaveSessionError('Choose a valid session date before publishing.'); return }
    setIsSavingSession(true)
    setSaveSessionError('')
    try {
      const published = await liveDraft.publish()
      if (!published) setSaveSessionError(liveDraft.error?.message || 'Unable to publish the shared session.')
    } catch (cause) {
      setSaveSessionError(errorMessage(cause, 'Unable to reach the shared session list.'))
    } finally {
      setIsSavingSession(false)
    }
  }

  const useGeneratedSession = (generated: SessionGame[], level: string, generatedFocus: string) => {
    updateSlots(generated)
    liveDraft.update({ path: 'level', value: level })
    liveDraft.update({ path: 'focus', value: generatedFocus })
  }

  const field = (path: 'title' | 'date' | 'level' | 'focus' | 'notes') => ({
    onFocus: () => liveDraft.beginField(path),
    onBlur: () => liveDraft.endField(path),
    onChange: (event: { target: { value: string } }) => liveDraft.update({ path, value: event.target.value }),
  })

  return (
    <div className="builder-layout">
      <div className="builder-main" inert={locked}>
        <div className="card session-header-card">
          <div className="builder-header">
            <div><p className="sessions-eyebrow">Live session draft</p><h2>Class Builder</h2><p className="builder-sync">{liveDraft.status === 'saving' ? 'Saving changes…' : liveDraft.status === 'error' ? 'Sync needs attention' : 'All changes saved'}</p></div>
            <div className="builder-header-actions">
              <button type="button" className="btn btn-secondary" onClick={() => { void liveDraft.close().then(saved => { if (saved) onClose() }) }}>Back to drafts</button>
              <button type="button" className="btn btn-secondary" onClick={() => { if (window.confirm('Discard this live session draft?')) void liveDraft.discard().then(discarded => { if (discarded) onDiscarded() }) }}>Discard</button>
            </div>
          </div>
          {liveDraft.error && <p className="builder-session-error" role="alert">{liveDraft.error.message}</p>}
          <div className="session-form">
            <div className="session-form-field"><label>Title</label><input value={title} {...field('title')} placeholder="e.g. Guard passing fundamentals" /></div>
            <div className="session-form-field"><label htmlFor="session-date">Date</label><input id="session-date" type="date" required value={date.slice(0, 10)} {...field('date')} /></div>
            <div className="session-form-field"><label>Level</label><select value={session.level} {...field('level')}>
              {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
            </select></div>
            <div className="session-form-field"><label>Focus</label><input value={focus} {...field('focus')} placeholder="e.g. Guard passing" /></div>
            <div className="session-form-field"><label>Total</label><input className="session-total" value={`${totalDuration} min`} readOnly /></div>
            <div className="session-form-field session-form-field-full"><label>Notes</label><textarea value={notes} {...field('notes')} placeholder="e.g. Pair by size; change partners between games" /></div>
          </div>
        </div>
        <section className="builder-setup-guide" aria-labelledby="builder-setup-guide-title">
          <div>
            <p className="sessions-eyebrow">Need help planning?</p>
            <h3 id="builder-setup-guide-title">Set up a class around a clear problem.</h3>
            <p>Choose a starting condition, give each player a goal, then order a few games that let the class revisit the problem with increasing freedom.</p>
          </div>
          <a href="#coaching/session-structure" onClick={event => { event.preventDefault(); onOpenClassSetupGuide() }}>Read the Session Plan guide <span aria-hidden="true">→</span></a>
        </section>
        <button type="button" className="builder-automatic-tools-toggle" aria-expanded={automaticToolsOpen} aria-controls="builder-session-generator builder-game-suggestions" onClick={() => setAutomaticToolsOpen(open => !open)}>
          <span><strong>Automatic planning tools</strong><small>Session generator and game suggestions</small></span>
          <b aria-hidden="true">{automaticToolsOpen ? '−' : '+'}</b>
        </button>
        {automaticToolsOpen && <SessionGenerator games={games} categoryMeta={categoryMeta} categories={builderCategories} onUse={useGeneratedSession} />}
        <DndContext sensors={dragSensors} collisionDetection={closestCenter} onDragEnd={reorderSlot}>
          <SortableContext items={slots.map(slot => slot.gameId)} strategy={verticalListSortingStrategy}>
            <div className="session-slots" aria-label="Session content order">
              <div className="session-slots-heading">
                <div><p className="sessions-eyebrow">Class content</p><h3>Session flow</h3></div>
                <span>{slots.length} {slots.length === 1 ? 'block' : 'blocks'} · {totalDuration} min</span>
              </div>
              <button type="button" className="btn btn-secondary technique-add" onClick={addTechnique}>Add technique / text block</button>
              {slots.length === 0 ? (
                <div className="planning-placeholder"><h3>No games selected</h3><p>Choose games in Add Games below to build your class. Each game’s duration and order can be adjusted afterward.</p><a className="btn btn-secondary" href="#builder-add-games">Browse games</a></div>
              ) : slots.map((slot, index) => {
                if (slot.kind === 'technique') return <SortableTechniqueSlot key={slot.gameId} slot={slot} index={index} onChange={(name, value) => updateSlot(index, name, value)} onRemove={() => removeSlot(index)} onFocus={() => liveDraft.beginField('games')} onBlur={() => liveDraft.endField('games')} />
                const game = resolveSessionGame(slot, gameById)
                if (!game) return <div className="session-slot" key={slot.gameId}><span>This game is currently unavailable. Your slot is retained ({slot.duration} min).</span><button type="button" className="btn btn-secondary" onClick={() => removeSlot(index)}>Remove unavailable game</button></div>
                return <SortableSessionSlot key={slot.gameId} slot={slot} index={index} game={game} categoryMeta={categoryMeta} onOpen={() => onSelect(game, { games: slots.map(other => resolveSessionGame(other, gameById)), index })} onAdjust={() => setAdjustingGame({ sourceId: slot.gameId, source: gameById.get(slot.gameId), game: slot.variation ? structuredClone(slot.variation) : createSessionGameVariation(game) })} onDurationChange={duration => updateSlot(index, 'duration', duration)} onRemove={() => removeSlot(index)} />
              })}
            </div>
          </SortableContext>
        </DndContext>
        {slots.length > 0 && (<div className="session-summary">
          <div className="summary-row"><span>Games</span><span>{slots.filter(slot => slot.kind !== 'technique').length}</span></div>
          <div className="summary-row"><span>Technique blocks</span><span>{slots.filter(slot => slot.kind === 'technique').length}</span></div>
          <div className="summary-row"><span>Duration</span><span>{totalDuration} min</span></div>
          <div className="summary-row"><span>Categories</span><span>{new Set(slots.map(slot => resolveSessionGame(slot, gameById)?.category).filter(Boolean)).size}</span></div>
        </div>)}
        {automaticToolsOpen && <GameSuggestions slots={slots} games={games} categoryMeta={categoryMeta} onAdd={addGame} />}
        {slots.length > 0 && <button className="btn btn-primary builder-publish-session" onClick={() => { void saveSession() }} disabled={isSavingSession}>{isSavingSession ? 'Publishing shared session…' : `Publish session — ${slots.length} blocks, ${totalDuration} min`}</button>}
        {saveSessionError && <p className="builder-session-error" role="alert">{saveSessionError}</p>}
        {gameUpdateMessage && <p className="gf-help" role="status">{gameUpdateMessage}</p>}
      </div>
      <GamePicker games={games} sessions={sessions} categoryMeta={categoryMeta} categories={builderCategories} addedGameIds={addedGameIds} isAdmin={isAdmin} draftError={draftError} inert={locked}
        onSelect={(game, family = null) => setPickerDetail({ gameId: game.id, family })} onAdd={addGame} onCreateGame={() => void openNewGameDraft()} />
      {adjustingGame && <SessionGameEditor key={adjustingGame.sourceId} game={adjustingGame.game} libraryTitle={adjustingGame.source?.title ?? adjustingGame.game.title} sourceAvailable={gameById.has(adjustingGame.sourceId)} isAdjusted={Boolean(slots.find(slot => slot.gameId === adjustingGame.sourceId)?.variation)} canCreate={isAdmin} canUpdate={isAdmin}
        onSave={variation => { saveVariation(adjustingGame.sourceId, variation); setAdjustingGame(null) }}
        onRestore={() => { updateSlots(current => current.map(slot => { if (slot.gameId !== adjustingGame.sourceId) return slot; const { variation: _variation, snapshot: _snapshot, ...rest } = slot; return rest })); setAdjustingGame(null) }}
        onCreate={variation => createVariationGame(adjustingGame.sourceId, variation)} onUpdate={variation => updateVariationGame(adjustingGame.source, variation)} onClose={() => setAdjustingGame(null)} />}
      {activeDraft && <GameForm
        key={activeDraft.id}
        draft={activeDraft}
        games={games}
        categoryMeta={categoryMeta}
        onTerminal={handleDraftTerminal}
        onClose={() => { gameDraftSourceRef.current = null; setActiveDraft(null) }}
        registerExitGuard={registerExitGuard}
      />}
      {pickerGame && (
        <GameDetailDialog title={pickerGame.title} onClose={() => setPickerDetail(null)}>
          <nav className="finder-dialog-ladder" aria-label={pickerLadder && pickerLadder.total > 1 ? 'Versions of this game' : 'Add game to session'}>
            {pickerLadder && pickerLadder.total > 1 ? <>
              <span><strong>{pickerLadder.family.title}</strong> · {hasDefaultGame(pickerLadder.family) ? 'version' : 'game'} {pickerLadder.index + 1} of {pickerLadder.total}, beginner first</span>
              <button type="button" disabled={!pickerLadder.simpler} onClick={() => pickerLadder.simpler && setPickerDetail(current => current ? { ...current, gameId: pickerLadder.simpler!.id } : null)}>← Previous</button>
              <button type="button" disabled={!pickerLadder.harder} onClick={() => pickerLadder.harder && setPickerDetail(current => current ? { ...current, gameId: pickerLadder.harder!.id } : null)}>Next →</button>
            </> : <span>Add this game to your session plan</span>}
            <button
              type="button"
              className={addedGameIds.has(pickerGame.id) ? 'builder-add-btn finder-dialog-add is-added' : 'builder-add-btn finder-dialog-add'}
              disabled={addedGameIds.has(pickerGame.id)}
              onClick={() => addGame(pickerGame)}
            >
              {addedGameIds.has(pickerGame.id) ? 'Added to session' : '+ Add to session'}
            </button>
          </nav>
          <GameDetailInline
            key={pickerGame.id}
            game={pickerGame}
            games={games}
            categoryMeta={categoryMeta}
            onClose={() => setPickerDetail(null)}
            onNavigate={game => setPickerDetail({ gameId: game.id, family: null })}
          />
        </GameDetailDialog>
      )}
    </div>
  )
}
