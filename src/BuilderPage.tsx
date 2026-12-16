import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import type { CategoryMetaMap, Game, SessionGame, SessionPlan } from './types'
import { LEVEL_META } from './types'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { errorMessage, gameDrafts, sessionDrafts, updateSharedGameFromSession } from './api'
import { useLiveDraft, type LiveDraftModel } from './useLiveDraft'
import { applySessionDraftPatches, isEmptySessionDraft, isSessionDraftDate, isUnchangedSessionEditDraft, mergeRemoteSessionDraft, type SessionDraft, type SessionDraftPatch, type SessionDraftPatchPath } from './sharedSessionDrafts'
import { createBlankGameDraft, createGameDraftFromGame, type GameDraft } from './sharedGameDrafts'
import { createLibraryGameFromVariation, createSessionGameVariation, replaceSessionVariationWithGame, resolveSessionGame, sessionCatalogueGameId } from './sessionGameVariations'
import { canPairSessionGames, groupSessionGames, removeSessionGame, reorderSessionGames, sessionDuration, unpairSessionGame, type SessionBlock } from './sessions'
import SessionGameEditor from './SessionGameEditor'
import GameDetailDialog from './GameDetailDialog'
import { GameDetailInline, type SessionGameContext } from './GameDetail'
import GameForm from './LazyGameForm'
import GamePicker from './GamePicker'
import { GameSuggestions, SessionGenerator } from './PlanningTools'
import { ECO_SAVANT_RETIRED_SEED_GAMES } from './data/fallbackSavantGames'
import { buildFinderIndex, buildSavantIndex, buildSimplifiedIndex, familyNeighbours, getSavantExtraNote, getSavantReplacedById, hasDefaultGame, isSavantExtra, type FinderFamily } from './gameFinder'
import { countRealSessionUsage, mergeSavantGames } from './library'
import type { RegisterDraftExitGuard } from './draftNavigation'

const SESSION_DRAFT_MODEL: LiveDraftModel<SessionDraft, SessionDraftPatchPath, SessionDraftPatch, SessionPlan> = {
  ...sessionDrafts, apply: applySessionDraftPatches, mergeRemote: mergeRemoteSessionDraft,
}

const TARGET_DURATIONS = [45, 60, 75, 90, 120] as const

function initialTargetMinutes(duration: number): number {
  if (duration <= 60) return 60
  return TARGET_DURATIONS.find(preset => preset >= duration) ?? 120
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

function SortableSessionSlot({ block, index, gameById, categoryMeta, onOpen, onAdjust, onDurationChange, onNotesChange, onFieldFocus, onFieldBlur, onRemove, onPair }: {
  block: SessionBlock; index: number; gameById: ReadonlyMap<string, Game>; categoryMeta: CategoryMetaMap
  onOpen: (slot: SessionGame, game: Game) => void; onAdjust: (slot: SessionGame, game: Game) => void
  onDurationChange: (id: string, duration: number) => void; onNotesChange: (id: string, notes: string) => void
  onFieldFocus: () => void; onFieldBlur: () => void
  onRemove: (id: string) => void; onPair?: () => void
}) {
  const { game: first, parallelGame } = block
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({ id: first.gameId })
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`session-slot${parallelGame ? ' session-slot-paired' : ''}${isDragging ? ' is-dragging' : ''}`}>
      <button ref={setActivatorNodeRef} type="button" className="session-slot-drag-handle" aria-label={`Drag block ${index + 1} to reorder`} title="Drag to reorder" {...attributes} {...listeners}>{DRAG_DOTS}</button>
      <div className="session-slot-num">{index + 1}</div>
      <div className="session-slot-games">
        {(parallelGame ? [first, parallelGame] : [first]).map((slot, gameIndex) => {
          const game = resolveSessionGame(slot, gameById)
          const title = game?.title ?? 'Unavailable game'
          return <div className="session-slot-game" key={slot.gameId}>
            <div className="session-slot-info">
              {parallelGame && <div className="session-slot-cat">Game {gameIndex + 1}</div>}
              {game ? <button type="button" className="session-slot-title" onClick={() => onOpen(slot, game)}>{title}</button> : <strong>{title}</strong>}
              {game && <div className="session-slot-cat">{categoryMeta[game.category]?.label}{slot.variation && <span className="session-variation-badge">Adjusted</span>}</div>}
              <input
                className="session-slot-cue"
                aria-label={`Coach cue for ${title}`}
                value={slot.notes ?? ''}
                onFocus={onFieldFocus}
                onBlur={onFieldBlur}
                onChange={event => onNotesChange(slot.gameId, event.target.value)}
                placeholder="Coach cue (optional, shown in Run class)"
              />
              {!parallelGame && onPair && <button type="button" className="session-slot-pair-action" onClick={onPair}>Pair with next game</button>}
            </div>
            {game && <>
              {!parallelGame && <button type="button" className="session-slot-view" onClick={() => onOpen(slot, game)} aria-label={`View details for ${title}`}>View game</button>}
              <button type="button" className="session-slot-view" onClick={() => onAdjust(slot, game)} aria-label={`Adjust ${title} for this session`}>Adjust game</button>
            </>}
            <label className="session-slot-duration">
              <input aria-label={`Duration for ${title} in minutes`} type="number" value={slot.duration} onFocus={onFieldFocus} onBlur={onFieldBlur} onChange={event => onDurationChange(slot.gameId, Math.max(0, parseInt(event.target.value) || 0))} min={0} /><span>min</span>
            </label>
            <button type="button" className="session-slot-remove" aria-label={`Remove ${title}`} onClick={() => onRemove(slot.gameId)}>✕</button>
          </div>
        })}
      </div>
      {parallelGame && <button type="button" className="session-slot-pair-action session-slot-unpair" onClick={onPair}>Run separately</button>}
    </div>
  )
}

export type BuilderDraftActions = {
  getDraft: () => SessionDraft
  publish: () => Promise<{ session: SessionPlan | null; error?: string }>
  discard: () => Promise<boolean>
}

export default function BuilderPage({ draft, games, savantGames: providedSavantGames, sessions, seminarSearchText, onEnsureSeminarSearch, categoryMeta, isAdmin, promotedSimplifiedIds, pendingSimplifiedIds, onToggleSimplified, onPublished, onDiscarded, onClose, onRefreshGames, onRefreshSessions, onSelect, onGamePublished, onOpenClassSetupGuide, onOpenSeminar, registerExitGuard, onDraftSaved, builderActionsRef }: { draft: SessionDraft; games: Game[]; savantGames?: Game[]; sessions: SessionPlan[]; seminarSearchText?: ReadonlyMap<string, string> | null; onEnsureSeminarSearch?: () => void; categoryMeta: CategoryMetaMap; isAdmin: boolean; promotedSimplifiedIds?: readonly string[]; pendingSimplifiedIds?: ReadonlySet<string>; onToggleSimplified?: (game: Game, included: boolean) => void; onPublished: (session: SessionPlan) => void; onDiscarded: () => void; onClose: () => void; onRefreshGames: () => Promise<void>; onRefreshSessions: () => Promise<void>; onSelect: (g: Game, context?: SessionGameContext) => void; onGamePublished?: () => void; onOpenClassSetupGuide: () => void; onOpenSeminar?: (seminarId: string, blockId?: string) => void; registerExitGuard: RegisterDraftExitGuard; onDraftSaved: (draft: SessionDraft) => void; builderActionsRef?: MutableRefObject<BuilderDraftActions | null> }) {
  const liveDraft = useLiveDraft(draft, onPublished, SESSION_DRAFT_MODEL)
  const latestLiveDraft = useRef(liveDraft)
  latestLiveDraft.current = liveDraft
  const sessionsRef = useRef(sessions)
  sessionsRef.current = sessions
  useEffect(() => registerExitGuard(async () => {
    const current = latestLiveDraft.current
    if (current.terminalState) return true
    if (isEmptySessionDraft(current.getDraft())) {
      await current.discard({ onlyIfEmpty: true }).catch(() => false)
      onClose()
      return true
    }
    if (!await current.close()) return false
    if (isUnchangedSessionEditDraft(current.getDraft(), sessionsRef.current)) {
      await current.discard().catch(() => false)
      onClose()
      return true
    }
    onDraftSaved(current.getDraft())
    return true
  }), [registerExitGuard, onClose, onDraftSaved])
  const { session } = liveDraft.draft
  const isReplaceDraft = liveDraft.draft.publishMode === 'replace' && Boolean(liveDraft.draft.sourceSessionId)
  const { title, date, focus, notes, games: slots } = session
  const terminalHandledRef = useRef(false)
  const slotsRef = useRef(slots)
  const [automaticToolsOpen, setAutomaticToolsOpen] = useState(false)
  const [targetMinutes, setTargetMinutes] = useState(() => initialTargetMinutes(sessionDuration(draft.session.games)))
  const [stickyLineupOpen, setStickyLineupOpen] = useState(false)
  const [isSavingSession, setIsSavingSession] = useState(false)
  const [saveSessionError, setSaveSessionError] = useState('')
  const [activeDraft, setActiveDraft] = useState<GameDraft | null>(null)
  const [draftError, setDraftError] = useState('')
  const [gameUpdateMessage, setGameUpdateMessage] = useState('')
  const [adjustingGame, setAdjustingGame] = useState<{ sourceId: string; game: Game; source: Game | undefined } | null>(null)
  const [pickerDetail, setPickerDetail] = useState<{ gameId: string; family: FinderFamily | null } | null>(null)
  const gameDraftSourceRef = useRef<string | null>(null)
  const allSavantGames = useMemo(
    () => providedSavantGames ?? mergeSavantGames(games, ECO_SAVANT_RETIRED_SEED_GAMES),
    [providedSavantGames, games],
  )
  const activeGameById = useMemo(() => new Map(games.map(game => [game.id, game])), [games])
  const gameById = useMemo(() => new Map(allSavantGames.map(game => [game.id, game])), [allSavantGames])
  const addedGameIds = useMemo(() => new Set(slots.filter(slot => slot.kind !== 'technique').map(slot => sessionCatalogueGameId(slot.gameId))), [slots])
  const pickerGame = pickerDetail ? gameById.get(pickerDetail.gameId) ?? null : null
  const pickerSavantNote = pickerGame && isSavantExtra(pickerGame.id) ? getSavantExtraNote(pickerGame.id) : undefined
  const pickerReplacedById = pickerGame ? getSavantReplacedById(pickerGame.id) : undefined
  const pickerReplacement = pickerReplacedById ? activeGameById.get(pickerReplacedById) ?? null : null
  const pickerLadder = pickerGame && pickerDetail?.family ? familyNeighbours(pickerDetail.family, pickerGame.id) : null
  const promotedSet = useMemo(() => new Set(promotedSimplifiedIds ?? []), [promotedSimplifiedIds])
  const pickerSimplified = useMemo(() => {
    if (!isAdmin || !onToggleSimplified || !pickerGame) return null
    const finder = buildFinderIndex(games)
    let needsSavant = false
    for (const id of promotedSet) if (!activeGameById.has(id)) { needsSavant = true; break }
    const savant = needsSavant ? buildSavantIndex(allSavantGames) : undefined
    return buildSimplifiedIndex(games, finder, countRealSessionUsage(sessions), promotedSet, allSavantGames, savant)
  }, [isAdmin, onToggleSimplified, pickerGame, games, activeGameById, allSavantGames, sessions, promotedSet])
  const pickerSimplifiedStatus = isAdmin && onToggleSimplified && pickerGame && pickerSimplified
    ? ((pickerSimplified.promotedIds ?? promotedSet).has(pickerGame.id) ? 'promoted' : pickerSimplified.gameIds.has(pickerGame.id) ? 'built-in' : 'none')
    : undefined
  const builderCategories = useMemo(() => {
    const present = new Set(games.map(game => game.category))
    return Object.entries(categoryMeta).filter(([key]) => present.has(key))
  }, [games, categoryMeta])
  const blocks = groupSessionGames(slots)
  const totalDuration = sessionDuration(slots)
  const budgetRatio = targetMinutes > 0 ? Math.min(100, Math.round((totalDuration / targetMinutes) * 100)) : 0
  const isOverBudget = totalDuration > targetMinutes
  const remainingMinutes = targetMinutes - totalDuration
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
  const updateVariationGame = async (sourceId: string, source: Game | undefined, variation: Game) => {
    if (!isAdmin) throw new Error('Only admins can update library games.')
    if (!source) throw new Error('The original library game is no longer available.')
    saveVariation(sourceId, variation)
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
    updateSlots(current => current.some(slot => sessionCatalogueGameId(slot.gameId) === game.id) ? current : [...current, { gameId: game.id, duration: 6 }])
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
      setGameUpdateMessage(`Published “${game.title}” and added it to this session.`)
      onGamePublished?.()
    } catch (cause) {
      setDraftError(errorMessage(cause, 'The game was published, but the class builder could not refresh yet.'))
    }
  }
  const removeSlot = (id: string) => updateSlots(current => removeSessionGame(current, id))
  const updateSlot = (id: string, field: 'title' | 'text' | 'duration' | 'notes', value: string | number) => updateSlots(current => current.map(slot => {
    if (slot.gameId !== id) return slot
    if (field === 'notes') {
      const nextNotes = String(value)
      if (!nextNotes.trim()) {
        const { notes: _notes, ...rest } = slot
        return rest
      }
      return { ...slot, notes: nextNotes }
    }
    return { ...slot, [field]: value }
  }))
  const togglePair = (id: string, nextId: string, paired: boolean) => updateSlots(current => {
    const index = current.findIndex(slot => slot.gameId === id)
    const next = current[index + 1]
    if (index < 0 || next?.gameId !== nextId || Boolean(next.parallelWithPrevious) !== paired) return current
    if (!paired && !canPairSessionGames(current[index], next, current[index + 2])) return current
    return current.map((slot, at) => at === index + 1 ? paired ? unpairSessionGame(slot) : { ...slot, parallelWithPrevious: true } : slot)
  })
  const dragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const reorderSlot = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    updateSlots(current => reorderSessionGames(current, current.findIndex(slot => slot.gameId === active.id), current.findIndex(slot => slot.gameId === over.id)))
  }

  const publishDraft = async (): Promise<{ session: SessionPlan | null; error?: string }> => {
    const latest = latestLiveDraft.current.getDraft().session
    if (latest.games.length === 0) return { session: null, error: 'Add at least one game before publishing.' }
    if (!latest.title.trim()) {
      const message = 'Add a session title before publishing.'
      setSaveSessionError(message)
      return { session: null, error: message }
    }
    if (!isSessionDraftDate(latest.date)) {
      const message = 'Choose a valid session date before publishing.'
      setSaveSessionError(message)
      return { session: null, error: message }
    }
    setIsSavingSession(true)
    setSaveSessionError('')
    try {
      const published = await latestLiveDraft.current.publish()
      if (!published) {
        const message = latestLiveDraft.current.getError()?.message || 'Unable to publish the shared session.'
        setSaveSessionError(message)
        return { session: null, error: message }
      }
      return { session: published }
    } catch (cause) {
      const message = errorMessage(cause, 'Unable to reach the shared session list.')
      setSaveSessionError(message)
      return { session: null, error: message }
    } finally {
      setIsSavingSession(false)
    }
  }

  const saveSession = async () => {
    if (slots.length === 0) return
    await publishDraft()
  }

  useEffect(() => {
    if (!builderActionsRef) return
    builderActionsRef.current = {
      getDraft: () => latestLiveDraft.current.getDraft(),
      publish: publishDraft,
      discard: () => latestLiveDraft.current.discard(),
    }
    return () => { builderActionsRef.current = null }
  })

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
            <div><p className="sessions-eyebrow">{isReplaceDraft ? 'Editing published session' : 'Live session draft'}</p><h2>Class Builder</h2><p className={`builder-sync is-${liveDraft.status}`}>{liveDraft.status === 'saving' ? 'Saving draft…' : liveDraft.status === 'error' ? 'Sync needs attention' : isReplaceDraft ? 'Unpublished edits · click Publish changes to update live session' : 'Draft saved · not published yet'}</p></div>
            <div className="builder-header-actions">
              <button type="button" className="btn btn-secondary" onClick={() => {
                if (isEmptySessionDraft(liveDraft.getDraft())) {
                  void liveDraft.discard({ onlyIfEmpty: true }).finally(onClose)
                  return
                }
                void liveDraft.close().then(saved => {
                  if (!saved) return
                  if (isUnchangedSessionEditDraft(liveDraft.getDraft(), sessionsRef.current)) {
                    void liveDraft.discard().finally(onClose)
                    return
                  }
                  onClose()
                })
              }}>Back to drafts</button>
              <button type="button" className="btn btn-secondary" onClick={() => { if (window.confirm('Discard this live session draft?')) void liveDraft.discard() }}>Discard</button>
            </div>
          </div>
          {liveDraft.status === 'error' && (
            <div className="live-draft-error" role="alert">
              <span>{liveDraft.error?.message || 'Unable to save this live session draft.'}</span>
              <button className="live-draft-action" type="button" onClick={() => void liveDraft.retry()}>Retry</button>
              <button className="live-draft-action" type="button" onClick={onClose}>Leave without saving</button>
            </div>
          )}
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
        {automaticToolsOpen && <SessionGenerator games={games} savantGames={allSavantGames} promotedSimplifiedIds={promotedSimplifiedIds} categoryMeta={categoryMeta} categories={builderCategories} onUse={useGeneratedSession} onPreviewGame={game => onSelect(game)} />}
        <div className="builder-sticky-bar" role="region" aria-label="Session budget and lineup">
          <div className="builder-sticky-row">
            <div className="builder-sticky-summary">
              <strong className="builder-sticky-title">{title.trim() || 'Untitled session'}</strong>
              <span className={`builder-sticky-budget${isOverBudget ? ' is-over' : ''}`}>
                {blocks.length} {blocks.length === 1 ? 'block' : 'blocks'} · <b>{totalDuration}</b> / {targetMinutes} min
                {isOverBudget
                  ? ` (+${totalDuration - targetMinutes}m over)`
                  : remainingMinutes > 0 && blocks.length > 0
                    ? ` (${remainingMinutes}m left)`
                    : ''}
              </span>
              <span className={`builder-sticky-sync is-${liveDraft.status}`}>
                {liveDraft.status === 'saving' ? 'Saving…' : liveDraft.status === 'error' ? 'Sync error' : 'Unpublished'}
              </span>
            </div>
            <div className="builder-sticky-actions">
              <label className="builder-sticky-target">
                <span>Target</span>
                <select
                  aria-label="Target class duration"
                  value={targetMinutes}
                  onChange={event => setTargetMinutes(Number(event.target.value))}
                >
                  {TARGET_DURATIONS.map(minutes => <option key={minutes} value={minutes}>{minutes} min</option>)}
                </select>
              </label>
              <button
                type="button"
                className="btn btn-secondary builder-sticky-btn"
                aria-expanded={stickyLineupOpen}
                aria-controls="builder-sticky-lineup"
                onClick={() => setStickyLineupOpen(open => !open)}
              >
                Lineup ({blocks.length})
              </button>
              <a className="btn btn-secondary builder-sticky-btn" href="#builder-add-games">
                Add games
              </a>
              <button
                type="button"
                className="btn btn-primary builder-sticky-btn"
                disabled={slots.length === 0 || isSavingSession}
                onClick={() => { void saveSession() }}
              >
                {isSavingSession ? 'Publishing…' : isReplaceDraft ? 'Publish changes' : 'Publish'}
              </button>
            </div>
          </div>
          {stickyLineupOpen && (
            <div className="builder-sticky-lineup" id="builder-sticky-lineup">
              <div className="builder-sticky-lineup-head">
                <span>Current session order ({blocks.length} {blocks.length === 1 ? 'block' : 'blocks'} · {totalDuration} min)</span>
                <a href="#builder-session-flow" onClick={() => setStickyLineupOpen(false)}>Jump to flow ↑</a>
              </div>
              {blocks.length === 0 ? (
                <p className="builder-sticky-empty">No blocks added yet. Click + Add on any game below.</p>
              ) : (
                <ol className="builder-sticky-list">
                  {blocks.map((block, index) => {
                    const { game: first, parallelGame } = block
                    const blockMinutes = Math.max(first.duration, parallelGame?.duration ?? 0)
                    const label = first.kind === 'technique'
                      ? (first.title?.trim() || 'Technique block')
                      : parallelGame
                        ? `${resolveSessionGame(first, gameById)?.title ?? 'Unavailable game'} + ${resolveSessionGame(parallelGame, gameById)?.title ?? 'Unavailable game'}`
                        : (resolveSessionGame(first, gameById)?.title ?? 'Unavailable game')
                    return (
                      <li key={first.gameId} className="builder-sticky-item">
                        <span className="builder-sticky-item-num">{index + 1}</span>
                        <span className="builder-sticky-item-title">{label}</span>
                        <span className="builder-sticky-item-dur">{blockMinutes} min</span>
                        <button
                          type="button"
                          className="builder-sticky-item-remove"
                          aria-label={`Remove ${label} from lineup`}
                          onClick={() => removeSlot(first.gameId)}
                        >
                          ✕
                        </button>
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>
          )}
          <div className={`builder-sticky-meter${isOverBudget ? ' is-over' : ''}`} aria-hidden="true">
            <span style={{ width: `${budgetRatio}%` }} />
          </div>
        </div>
        <DndContext sensors={dragSensors} collisionDetection={closestCenter} onDragEnd={reorderSlot}>
          <SortableContext items={blocks.map(block => block.game.gameId)} strategy={verticalListSortingStrategy}>
            <div className="session-slots" id="builder-session-flow" aria-label="Session content order">
              <div className="session-slots-heading">
                <div><p className="sessions-eyebrow">Class content</p><h3>Session flow</h3></div>
                <span>{blocks.length} {blocks.length === 1 ? 'block' : 'blocks'} · {totalDuration} min</span>
              </div>
              <button type="button" className="btn btn-secondary technique-add" onClick={addTechnique}>Add technique / text block</button>
              {slots.length === 0 ? (
                <div className="planning-placeholder"><h3>No games selected</h3><p>Choose games in Add Games below to build your class. Each game’s duration and order can be adjusted afterward.</p><a className="btn btn-secondary" href="#builder-add-games">Browse games</a></div>
              ) : blocks.map((block, index) => {
                const { game: slot, parallelGame } = block
                if (slot.kind === 'technique') return <SortableTechniqueSlot key={slot.gameId} slot={slot} index={index} onChange={(name, value) => updateSlot(slot.gameId, name, value)} onRemove={() => removeSlot(slot.gameId)} onFocus={() => liveDraft.beginField('games')} onBlur={() => liveDraft.endField('games')} />
                const nextBlock = blocks[index + 1]
                const partner = parallelGame ?? (canPairSessionGames(slot, nextBlock?.game, nextBlock?.parallelGame) ? nextBlock.game : undefined)
                return <SortableSessionSlot key={slot.gameId} block={block} index={index} gameById={gameById} categoryMeta={categoryMeta}
                  onOpen={(entry, game) => onSelect(game, { games: slots.map(other => resolveSessionGame(other, gameById)), index: slots.indexOf(entry) })}
                  onAdjust={(entry, game) => setAdjustingGame({ sourceId: entry.gameId, source: activeGameById.get(sessionCatalogueGameId(entry.gameId)), game: entry.variation ? structuredClone(game) : createSessionGameVariation(game) })}
                  onDurationChange={(id, duration) => updateSlot(id, 'duration', duration)}
                  onNotesChange={(id, nextNotes) => updateSlot(id, 'notes', nextNotes)}
                  onFieldFocus={() => liveDraft.beginField('games')}
                  onFieldBlur={() => liveDraft.endField('games')}
                  onRemove={removeSlot}
                  onPair={partner ? () => togglePair(slot.gameId, partner.gameId, Boolean(parallelGame)) : undefined} />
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
        {automaticToolsOpen && <GameSuggestions slots={slots} games={games} savantGames={allSavantGames} categoryMeta={categoryMeta} onAdd={addGame} />}
        {slots.length > 0 && <button className="btn btn-primary builder-publish-session" onClick={() => { void saveSession() }} disabled={isSavingSession}>{isSavingSession ? 'Publishing session…' : `${isReplaceDraft ? 'Publish changes' : 'Publish session'} — ${blocks.length} ${blocks.length === 1 ? 'block' : 'blocks'}, ${totalDuration} min`}</button>}
        {saveSessionError && <p className="builder-session-error" role="alert">{saveSessionError}</p>}
        {gameUpdateMessage && <p className="gf-help" role="status">{gameUpdateMessage}</p>}
      </div>
      <GamePicker games={games} savantGames={allSavantGames} sessions={sessions} seminarSearchText={seminarSearchText} onEnsureSeminarSearch={onEnsureSeminarSearch} addedGameIds={addedGameIds} isAdmin={isAdmin} promotedSimplifiedIds={promotedSimplifiedIds} draftError={draftError} inert={locked}
        onSelect={(game, family = null) => setPickerDetail({ gameId: game.id, family })} onAdd={addGame} onCreateGame={() => void openNewGameDraft()} />
      {adjustingGame && <SessionGameEditor key={adjustingGame.sourceId} game={adjustingGame.game} libraryTitle={adjustingGame.source?.title ?? adjustingGame.game.title} sourceAvailable={Boolean(adjustingGame.source)} isAdjusted={Boolean(slots.find(slot => slot.gameId === adjustingGame.sourceId)?.variation)} canCreate={isAdmin} canUpdate={isAdmin}
        onSave={variation => { saveVariation(adjustingGame.sourceId, variation); setAdjustingGame(null) }}
        onRestore={() => { updateSlots(current => current.map(slot => { if (slot.gameId !== adjustingGame.sourceId) return slot; const { variation: _variation, snapshot: _snapshot, ...rest } = slot; return rest })); setAdjustingGame(null) }}
        onCreate={variation => createVariationGame(adjustingGame.sourceId, variation)} onUpdate={variation => updateVariationGame(adjustingGame.sourceId, adjustingGame.source, variation)} onClose={() => setAdjustingGame(null)} />}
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
          <nav className="finder-dialog-ladder" aria-label={pickerLadder && pickerLadder.total > 1 ? (pickerLadder.family.key.startsWith('simplified-series|') ? 'Steps in this progression' : 'Versions of this game') : 'Add game to session'}>
            {pickerLadder && pickerLadder.total > 1 ? <>
              <span>
                <strong>{pickerLadder.family.title}</strong>
                {' · '}
                {pickerLadder.family.key.startsWith('simplified-series|')
                  ? `step ${pickerLadder.index + 1} of ${pickerLadder.total}`
                  : `${hasDefaultGame(pickerLadder.family) ? 'version' : 'game'} ${pickerLadder.index + 1} of ${pickerLadder.total}, beginner first`}
              </span>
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
          {pickerSavantNote && (
            <div className="finder-savant-banner">
              <span className="finder-tag finder-tag-savant">Eco Savant</span>
              <span className="finder-savant-banner-copy">
                {pickerSavantNote}
                {pickerReplacement ? (
                  <>
                    {' · Retired vs. '}
                    <button type="button" className="finder-savant-compare" onClick={() => setPickerDetail({ gameId: pickerReplacement.id, family: null })}>
                      {pickerReplacement.title} →
                    </button>
                  </>
                ) : (
                  ' · Hidden from Advanced browse lists.'
                )}
              </span>
            </div>
          )}
          <GameDetailInline
            key={pickerGame.id}
            game={pickerGame}
            games={allSavantGames}
            categoryMeta={categoryMeta}
            onClose={() => setPickerDetail(null)}
            onNavigate={game => setPickerDetail({ gameId: game.id, family: null })}
            onOpenSeminar={onOpenSeminar}
            simplifiedStatus={pickerSimplifiedStatus}
            simplifiedPending={Boolean(pendingSimplifiedIds?.has(pickerGame.id))}
            onToggleSimplified={isAdmin && onToggleSimplified ? () => onToggleSimplified(pickerGame, pickerSimplifiedStatus !== 'promoted') : undefined}
          />
        </GameDetailDialog>
      )}
    </div>
  )
}
