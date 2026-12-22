import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MutableRefObject } from 'react'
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
import { buildFinderIndex, buildSimplifiedIndex, familyNeighbours, getSavantExtraNote, getSavantReplacedById, hasDefaultGame, isSavantExtra, type FinderFamily } from './gameFinder'
import { countRealSessionUsage, mergeSavantGames } from './library'
import { getPrimaryPositionLabel } from './primaryPosition'
import type { RegisterDraftExitGuard } from './draftNavigation'

const SESSION_DRAFT_MODEL: LiveDraftModel<SessionDraft, SessionDraftPatchPath, SessionDraftPatch, SessionPlan> = {
  ...sessionDrafts, apply: applySessionDraftPatches, mergeRemote: mergeRemoteSessionDraft,
}

const TARGET_DURATIONS = [45, 60, 75, 90, 120] as const

function initialTargetMinutes(duration: number): number {
  if (duration <= 60) return 60
  return TARGET_DURATIONS.find(preset => preset >= duration) ?? 120
}

/** From this width the session and the game list sit side by side; below it they are tabs. Keep in step with index.css. */
const WIDE_QUERY = '(min-width: 1000px)'
const subscribeToWide = (onChange: () => void) => {
  const query = window.matchMedia(WIDE_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
const isWide = () => window.matchMedia(WIDE_QUERY).matches

type BuilderView = 'session' | 'games' | 'generate'
const BUILDER_VIEWS: readonly { id: BuilderView; label: string }[] = [
  { id: 'session', label: 'Session' },
  { id: 'games', label: 'Add games' },
  { id: 'generate', label: 'Generate' },
]

const DRAG_DOTS = <span className="session-slot-drag-dots" aria-hidden="true"><span /><span /><span /><span /><span /><span /></span>

/** For one-line texts that wrap: Enter finishes the edit instead of adding a line. */
const blurOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
  event.preventDefault()
  event.currentTarget.blur()
}

function SlotEnd({ title, duration, onDurationChange, onFocus, onBlur, onRemove }: { title: string; duration: number; onDurationChange: (duration: number) => void; onFocus: () => void; onBlur: () => void; onRemove: () => void }) {
  return <div className="session-slot-end">
    <label className="session-slot-duration">
      <input aria-label={`Duration for ${title} in minutes`} type="number" inputMode="numeric" min={0} value={duration} onFocus={onFocus} onBlur={onBlur} onChange={event => onDurationChange(Math.max(0, parseInt(event.target.value) || 0))} /><span>min</span>
    </label>
    <button type="button" className="session-slot-remove" aria-label={`Remove ${title}`} title="Remove" onClick={onRemove}>×</button>
  </div>
}

function SortableTechniqueSlot({ slot, index, onChange, onRemove, onFocus, onBlur }: { slot: SessionGame; index: number; onChange: (field: 'title' | 'text' | 'duration', value: string | number) => void; onRemove: () => void; onFocus: () => void; onBlur: () => void }) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({ id: slot.gameId })
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`session-slot technique-slot${isDragging ? ' is-dragging' : ''}`}>
    <button ref={setActivatorNodeRef} type="button" className="session-slot-drag-handle" aria-label={`Drag text block ${index + 1} to reorder`} title="Drag to reorder" {...attributes} {...listeners}>{DRAG_DOTS}</button>
    <div className="session-slot-games">
      <div className="session-slot-game">
        <div className="session-slot-line">
          <textarea className="technique-slot-title" aria-label="Text block title" rows={1} value={slot.title ?? ''} onFocus={onFocus} onBlur={onBlur} onChange={event => onChange('title', event.target.value.replace(/\n/g, ' '))} onKeyDown={blurOnEnter} placeholder="Technique or text title" />
          <SlotEnd title={slot.title?.trim() || 'text block'} duration={slot.duration} onDurationChange={duration => onChange('duration', duration)} onFocus={onFocus} onBlur={onBlur} onRemove={onRemove} />
        </div>
        <textarea className="technique-slot-text" aria-label="Text block instructions" value={slot.text ?? ''} onFocus={onFocus} onBlur={onBlur} onChange={event => onChange('text', event.target.value)} placeholder="What you will teach" rows={2} />
      </div>
    </div>
  </div>
}

function SessionSlotGame({ slot, game, onOpen, onAdjust, onDurationChange, onNotesChange, onFieldFocus, onFieldBlur, onRemove, onPair }: {
  slot: SessionGame; game: Game | undefined
  onOpen: (slot: SessionGame, game: Game) => void; onAdjust: (slot: SessionGame, game: Game) => void
  onDurationChange: (id: string, duration: number) => void; onNotesChange: (id: string, notes: string) => void
  onFieldFocus: () => void; onFieldBlur: () => void
  onRemove: (id: string) => void; onPair?: () => void
}) {
  const [cueOpen, setCueOpen] = useState(false)
  const title = game?.title ?? 'Unavailable game'
  const showCue = cueOpen || Boolean(slot.notes)
  return <div className="session-slot-game">
    <div className="session-slot-line">
      {game ? <button type="button" className="session-slot-title" onClick={() => onOpen(slot, game)}>{title}</button> : <strong className="session-slot-title">{title}</strong>}
      <SlotEnd title={title} duration={slot.duration} onDurationChange={duration => onDurationChange(slot.gameId, duration)} onFocus={onFieldFocus} onBlur={onFieldBlur} onRemove={() => onRemove(slot.gameId)} />
    </div>
    <div className="session-slot-actions">
      {game && <span className="session-slot-cat">{getPrimaryPositionLabel(game)}</span>}
      {game && <button type="button" className={slot.variation ? 'is-adjusted' : undefined} aria-label={slot.variation ? `Adjusted: edit ${title} for this session` : `Adjust ${title} for this session`} onClick={() => onAdjust(slot, game)}>{slot.variation ? 'Adjusted' : 'Adjust'}</button>}
      {!showCue && <button type="button" aria-label={`Add cue for ${title}`} onClick={() => setCueOpen(true)}>Add cue</button>}
      {onPair && <button type="button" onClick={onPair}>Pair with next</button>}
    </div>
    {showCue && <textarea
      className="session-slot-cue"
      aria-label={`Coach cue for ${title}`}
      rows={1}
      autoFocus={cueOpen && !slot.notes}
      value={slot.notes ?? ''}
      onFocus={() => { setCueOpen(true); onFieldFocus() }}
      onBlur={() => { setCueOpen(false); onFieldBlur() }}
      onChange={event => onNotesChange(slot.gameId, event.target.value)}
      onKeyDown={blurOnEnter}
      placeholder="Coach cue, shown in Run class"
    />}
  </div>
}

function SortableSessionSlot({ block, index, gameById, onPair, ...slotActions }: {
  block: SessionBlock; index: number; gameById: ReadonlyMap<string, Game>
  onPair?: () => void
} & Omit<Parameters<typeof SessionSlotGame>[0], 'slot' | 'game' | 'onPair'>) {
  const { game: first, parallelGame } = block
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({ id: first.gameId })
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`session-slot${isDragging ? ' is-dragging' : ''}`}>
      <button ref={setActivatorNodeRef} type="button" className="session-slot-drag-handle" aria-label={`Drag block ${index + 1} to reorder`} title="Drag to reorder" {...attributes} {...listeners}>{DRAG_DOTS}</button>
      <div className="session-slot-games">
        {parallelGame && <div className="session-slot-pair"><span>At the same time</span><button type="button" onClick={onPair}>Run separately</button></div>}
        {(parallelGame ? [first, parallelGame] : [first]).map(slot => (
          <SessionSlotGame key={slot.gameId} slot={slot} game={resolveSessionGame(slot, gameById)} onPair={parallelGame ? undefined : onPair} {...slotActions} />
        ))}
      </div>
    </div>
  )
}

export type BuilderDraftActions = {
  getDraft: () => SessionDraft
  publish: () => Promise<{ session: SessionPlan | null; error?: string }>
  discard: () => Promise<boolean>
}

export default function BuilderPage({ draft, games, savantGames: providedSavantGames, sessions, seminarSearchText, onEnsureSeminarSearch, categoryMeta, isAdmin, promotedSimplifiedIds, pendingSimplifiedIds, onToggleSimplified, onPublished, onDiscarded, onClose, onRefreshGames, onRefreshSessions, onSelect, onGamePublished, onOpenSeminar, registerExitGuard, onDraftSaved, builderActionsRef }: { draft: SessionDraft; games: Game[]; savantGames?: Game[]; sessions: SessionPlan[]; seminarSearchText?: ReadonlyMap<string, string> | null; onEnsureSeminarSearch?: () => void; categoryMeta: CategoryMetaMap; isAdmin: boolean; promotedSimplifiedIds?: readonly string[]; pendingSimplifiedIds?: ReadonlySet<string>; onToggleSimplified?: (game: Game, included: boolean) => void; onPublished: (session: SessionPlan) => void; onDiscarded: () => void; onClose: () => void; onRefreshGames: () => Promise<void>; onRefreshSessions: () => Promise<void>; onSelect: (g: Game, context?: SessionGameContext) => void; onGamePublished?: () => void; onOpenSeminar?: (seminarId: string, blockId?: string) => void; registerExitGuard: RegisterDraftExitGuard; onDraftSaved: (draft: SessionDraft) => void; builderActionsRef?: MutableRefObject<BuilderDraftActions | null> }) {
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
  const slotListRef = useRef<HTMLDivElement>(null)
  const revealLastSlotRef = useRef(false)
  const wide = useSyncExternalStore(subscribeToWide, isWide)
  const [chosenView, setChosenView] = useState<BuilderView>('session')
  // Side by side, the session is always on screen and only the right-hand column switches.
  const view: BuilderView = wide && chosenView === 'session' ? 'games' : chosenView
  const tabsRef = useRef<HTMLDivElement>(null)
  const viewScrollRef = useRef<Partial<Record<BuilderView, number>>>({})
  const showView = (next: BuilderView) => {
    viewScrollRef.current[view] = window.scrollY
    setChosenView(next)
  }
  const [targetMinutes, setTargetMinutes] = useState(() => initialTargetMinutes(sessionDuration(draft.session.games)))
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
    const finder = buildFinderIndex(allSavantGames)
    return buildSimplifiedIndex(games, finder, countRealSessionUsage(sessions), promotedSet, allSavantGames, finder)
  }, [isAdmin, onToggleSimplified, pickerGame, games, allSavantGames, sessions, promotedSet])
  const pickerSimplifiedStatus = isAdmin && onToggleSimplified && pickerGame && pickerSimplified
    ? ((pickerSimplified.promotedIds ?? promotedSet).has(pickerGame.id) ? 'promoted' : pickerSimplified.gameIds.has(pickerGame.id) ? 'built-in' : 'none')
    : undefined
  const builderCategories = useMemo(() => {
    const present = new Set(games.map(game => game.category))
    return Object.entries(categoryMeta).filter(([key]) => present.has(key))
  }, [games, categoryMeta])
  const blocks = groupSessionGames(slots)
  const totalDuration = sessionDuration(slots)
  const remainingMinutes = targetMinutes - totalDuration
  const locked = Boolean(activeDraft) || Boolean(adjustingGame) || isSavingSession

  useEffect(() => {
    if (!liveDraft.terminalState || terminalHandledRef.current) return
    terminalHandledRef.current = true
    onDiscarded()
  }, [liveDraft.terminalState, onDiscarded])

  useEffect(() => { slotsRef.current = slots }, [slots])

  // As tabs, each view keeps its own place, so checking the session does not lose your spot in the game list.
  useLayoutEffect(() => {
    const head = tabsRef.current?.previousElementSibling
    if (wide || !head) return
    const tabsStickAt = head.getBoundingClientRect().bottom + window.scrollY - 60
    if (window.scrollY >= tabsStickAt - 1) window.scrollTo(0, Math.max(tabsStickAt, viewScrollRef.current[view] ?? 0))
  }, [view, wide])

  // The session list scrolls on its own beside the game list, so bring a block you just added into view.
  useEffect(() => {
    if (!revealLastSlotRef.current) return
    revealLastSlotRef.current = false
    const list = slotListRef.current
    list?.scrollTo({ top: list.scrollHeight })
  }, [slots])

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
    if (slotsRef.current.some(slot => sessionCatalogueGameId(slot.gameId) === game.id)) return
    revealLastSlotRef.current = true
    updateSlots(current => [...current, { gameId: game.id, duration: 6 }])
  }
  const addTechnique = () => {
    revealLastSlotRef.current = true
    updateSlots(current => [...current, { gameId: `technique-${crypto.randomUUID()}`, kind: 'technique', title: '', text: '', duration: 5 }])
  }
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
    showView('session')
  }

  const field = (path: 'title' | 'date' | 'level' | 'focus' | 'notes') => ({
    onFocus: () => liveDraft.beginField(path),
    onBlur: () => liveDraft.endField(path),
    onChange: (event: { target: { value: string } }) => liveDraft.update({ path, value: event.target.value }),
  })

  return (
    <div className="builder-layout builder-workspace" data-view={view}>
      <div className="builder-main" inert={locked}>
        <header className="builder-head">
          <h1 className="sr-only">Class Builder</h1>
          <div className="builder-head-bar">
            <button type="button" className="builder-quiet-btn" onClick={() => {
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
            }}>← Drafts</button>
            <span className={`builder-sync is-${liveDraft.status}`} role="status">{liveDraft.status === 'saving' ? 'Saving…' : liveDraft.status === 'error' ? 'Not saved' : isReplaceDraft ? 'Changes saved, not published' : 'Draft saved'}</span>
            <button type="button" className="builder-quiet-btn builder-discard" onClick={() => { if (window.confirm('Discard this live session draft?')) void liveDraft.discard() }}>Discard</button>
          </div>
          {liveDraft.status === 'error' && (
            <div className="live-draft-error" role="alert">
              <span>{liveDraft.error?.message || 'Unable to save this live session draft.'}</span>
              <button className="live-draft-action" type="button" onClick={() => void liveDraft.retry()}>Retry</button>
              <button className="live-draft-action" type="button" onClick={onClose}>Leave without saving</button>
            </div>
          )}
          <input className="builder-title-input" aria-label="Session title" value={title} {...field('title')} placeholder="Session title" />
          <div className="session-form">
            <div className="session-form-field"><label htmlFor="session-date">Date</label><input id="session-date" type="date" required value={date.slice(0, 10)} {...field('date')} /></div>
            <div className="session-form-field"><label htmlFor="session-level">Level</label><select id="session-level" value={session.level} {...field('level')}>
              {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
            </select></div>
            <div className="session-form-field"><label htmlFor="session-focus">Focus</label><input id="session-focus" value={focus} {...field('focus')} placeholder="e.g. Guard passing" /></div>
            <div className="session-form-field session-form-notes"><label htmlFor="session-notes">Notes</label><textarea id="session-notes" rows={1} value={notes} {...field('notes')} placeholder="e.g. Pair by size" /></div>
          </div>
        </header>
        <div className="builder-tabs" ref={tabsRef} role="group" aria-label="Class Builder view">
          {BUILDER_VIEWS.filter(item => !wide || item.id !== 'session').map(item => (
            <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => showView(item.id)}>
              {item.label}{item.id === 'session' && view !== 'session' && blocks.length > 0 && <span> {totalDuration} min</span>}
            </button>
          ))}
        </div>
        <section className="builder-plan" aria-label="Session">
          <div className="builder-plan-head">
            <h2>Session</h2>
            <span className={`builder-budget${remainingMinutes < 0 ? ' is-over' : ''}`}>
              <b>{totalDuration}</b> of
              <select aria-label="Target class duration" value={targetMinutes} onChange={event => setTargetMinutes(Number(event.target.value))}>
                {TARGET_DURATIONS.map(minutes => <option key={minutes} value={minutes}>{minutes} min</option>)}
              </select>
              {remainingMinutes < 0 && <span>{-remainingMinutes} over</span>}
            </span>
          </div>
          <DndContext sensors={dragSensors} collisionDetection={closestCenter} onDragEnd={reorderSlot}>
            <SortableContext items={blocks.map(block => block.game.gameId)} strategy={verticalListSortingStrategy}>
              <div className="session-slots" ref={slotListRef} role="group" aria-label="Session content order">
                {slots.length === 0 ? (
                  <div className="builder-plan-empty">
                    <p>No games yet.</p>
                    {!wide && <button type="button" className="btn btn-secondary" onClick={() => showView('games')}>Add games</button>}
                    <button type="button" className="btn btn-secondary" onClick={() => showView('generate')}>Generate a class</button>
                  </div>
                ) : blocks.map((block, index) => {
                  const { game: slot, parallelGame } = block
                  if (slot.kind === 'technique') return <SortableTechniqueSlot key={slot.gameId} slot={slot} index={index} onChange={(name, value) => updateSlot(slot.gameId, name, value)} onRemove={() => removeSlot(slot.gameId)} onFocus={() => liveDraft.beginField('games')} onBlur={() => liveDraft.endField('games')} />
                  const nextBlock = blocks[index + 1]
                  const partner = parallelGame ?? (canPairSessionGames(slot, nextBlock?.game, nextBlock?.parallelGame) ? nextBlock.game : undefined)
                  return <SortableSessionSlot key={slot.gameId} block={block} index={index} gameById={gameById}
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
          <div className="builder-plan-foot">
            {saveSessionError && <p className="builder-session-error" role="alert">{saveSessionError}</p>}
            {gameUpdateMessage && <p className="gf-help" role="status">{gameUpdateMessage}</p>}
            <button type="button" className="btn btn-secondary technique-add" onClick={addTechnique}>Add text block</button>
            <button type="button" className="btn btn-primary builder-publish-session" onClick={() => { void saveSession() }} disabled={slots.length === 0 || isSavingSession}>{isSavingSession ? 'Publishing…' : isReplaceDraft ? 'Publish changes' : 'Publish session'}</button>
          </div>
        </section>
        <section className="builder-generate" aria-label="Generate a class" hidden={view !== 'generate'}>
          <SessionGenerator games={games} savantGames={allSavantGames} promotedSimplifiedIds={promotedSimplifiedIds} categoryMeta={categoryMeta} categories={builderCategories} duration={targetMinutes} level={session.level} replacesSession={slots.length > 0} onUse={useGeneratedSession} onPreviewGame={game => onSelect(game)} />
          {view === 'generate' && <GameSuggestions slots={slots} games={games} savantGames={allSavantGames} onAdd={addGame} />}
        </section>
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
              <span className="finder-tag finder-tag-savant">Distinct constraint</span>
              <span className="finder-savant-banner-copy">
                {pickerSavantNote}
                {pickerReplacement && (
                  <>
                    {' · Compare with '}
                    <button type="button" className="finder-savant-compare" onClick={() => setPickerDetail({ gameId: pickerReplacement.id, family: null })}>
                      {pickerReplacement.title} →
                    </button>
                  </>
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
