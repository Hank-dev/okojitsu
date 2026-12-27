import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MutableRefObject } from 'react'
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
import { canPairSessionGames, groupSessionGames, removeSessionGame, reorderSessionGames, unpairSessionGame, type SessionBlock } from './sessions'
import SessionGameEditor from './SessionGameEditor'
import GameDetailDialog from './GameDetailDialog'
import { GameDetailInline, type SessionGameContext } from './GameDetail'
import GameForm from './LazyGameForm'
import SeriesOverview from './SeriesOverview'
import { getMovedSeries, getPlaceFromSeries, getSeries, getSeriesSteps, type SeriesPlaces } from './seriesPlaces'
import GamePicker from './GamePicker'
import { GameSuggestions, SessionGenerator } from './PlanningTools'
import { ECO_SAVANT_RETIRED_SEED_GAMES } from './data/fallbackSavantGames'
import { buildFinderIndex, buildSimplifiedIndex, familyNeighbours, getFamilySeriesId, getSavantExtraNote, getSavantReplacedById, getSeriesFamily, hasDefaultGame, isSavantExtra, type FinderFamily } from './finderIndex'
import { countRealSessionUsage, mergeSavantGames } from './library'
import { getPrimaryPositionLabel } from './primaryPosition'
import type { RegisterDraftExitGuard } from './draftNavigation'

const SESSION_DRAFT_MODEL: LiveDraftModel<SessionDraft, SessionDraftPatchPath, SessionDraftPatch, SessionPlan> = {
  ...sessionDrafts, apply: applySessionDraftPatches, mergeRemote: mergeRemoteSessionDraft,
}

const gameListTop = () => document.getElementById('builder-add-games')?.getBoundingClientRect().top ?? 0

const DRAG_MARK = <span className="session-slot-drag-mark" aria-hidden="true" />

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

/** Stands in for the class at the top of the page once it has scrolled away, so games are never added blind. */
function ClassLineup({ blocks, gameById, inert, onEdit, onOpen, onRemove }: { blocks: SessionBlock[]; gameById: ReadonlyMap<string, Game>; inert: boolean; onEdit: () => void; onOpen: (slot: SessionGame, game: Game) => void; onRemove: (id: string) => void }) {
  const listRef = useRef<HTMLOListElement>(null)
  const count = blocks.reduce((sum, block) => sum + (block.parallelGame ? 2 : 1), 0)
  const shownCountRef = useRef(0)
  useLayoutEffect(() => {
    // Show the game that was just added when the list is longer than its space.
    const list = listRef.current
    if (list && count > shownCountRef.current) list.scrollTo(list.scrollWidth, list.scrollHeight)
    shownCountRef.current = count
  }, [count])
  const entry = (slot: SessionGame) => {
    const game = resolveSessionGame(slot, gameById)
    const title = slot.kind === 'technique' ? slot.title?.trim() || 'Text block' : game?.title ?? 'Unavailable game'
    return <span className="builder-lineup-game" key={slot.gameId}>
      {game ? <button type="button" className="builder-lineup-title" title={title} onClick={() => onOpen(slot, game)}>{title}</button> : <span className="builder-lineup-title" title={title}>{title}</span>}
      <button type="button" className="builder-lineup-remove" aria-label={`Remove ${title}`} title="Remove" onClick={() => onRemove(slot.gameId)}>×</button>
    </span>
  }
  return <section className="builder-lineup" aria-label="In this class" inert={inert}>
    <div className="builder-lineup-head"><h2>In this class</h2><button type="button" className="builder-quiet-btn" onClick={onEdit}>Edit</button></div>
    {blocks.length === 0 ? <p>No games yet.</p> : <ol ref={listRef}>
      {blocks.map(block => <li key={block.game.gameId}>{entry(block.game)}{block.parallelGame && <><span className="builder-lineup-pair" title="At the same time">+</span>{entry(block.parallelGame)}</>}</li>)}
    </ol>}
  </section>
}

function SortableTechniqueSlot({ slot, index, onChange, onRemove, onFocus, onBlur }: { slot: SessionGame; index: number; onChange: (field: 'title' | 'text' | 'duration', value: string | number) => void; onRemove: () => void; onFocus: () => void; onBlur: () => void }) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({ id: slot.gameId })
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`session-slot technique-slot${isDragging ? ' is-dragging' : ''}`}>
    <button ref={setActivatorNodeRef} type="button" className="session-slot-drag-handle" aria-label={`Drag text block ${index + 1} to reorder`} title="Drag to reorder" {...attributes} {...listeners}>{DRAG_MARK}</button>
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

function SessionSlotGame({ slot, game, onOpen, onAdjust, onDurationChange, onNotesChange, onFieldFocus, onFieldBlur, onRemove, onPair, positionLabel }: {
  slot: SessionGame; game: Game | undefined
  onOpen: (slot: SessionGame, game: Game) => void; onAdjust: (slot: SessionGame, game: Game) => void
  onDurationChange: (id: string, duration: number) => void; onNotesChange: (id: string, notes: string) => void
  onFieldFocus: () => void; onFieldBlur: () => void
  onRemove: (id: string) => void; onPair?: () => void; positionLabel: (game: Game) => string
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
      {game && <span className="session-slot-cat">{positionLabel(game)}</span>}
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
      <button ref={setActivatorNodeRef} type="button" className="session-slot-drag-handle" aria-label={`Drag block ${index + 1} to reorder`} title="Drag to reorder" {...attributes} {...listeners}>{DRAG_MARK}</button>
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

export default function BuilderPage({ draft, games, savantGames: providedSavantGames, viewableGames = games, sessions, seminarSearchText, onEnsureSeminarSearch, categoryMeta, isAdmin, promotedSimplifiedIds, reviewGameIds, pendingSimplifiedIds, onToggleSimplified, seriesPlaces, onMoveSeries, onPublished, onDiscarded, onClose, onRefreshGames, onRefreshSessions, onSelect, onGamePublished, onOpenSeminar, registerExitGuard, onDraftSaved, builderActionsRef }: { draft: SessionDraft; games: Game[]; savantGames?: Game[]; viewableGames?: Game[]; sessions: SessionPlan[]; seminarSearchText?: ReadonlyMap<string, string> | null; onEnsureSeminarSearch?: () => void; categoryMeta: CategoryMetaMap; isAdmin: boolean; promotedSimplifiedIds?: readonly string[]; reviewGameIds?: readonly string[]; pendingSimplifiedIds?: ReadonlySet<string>; onToggleSimplified?: (game: Game, included: boolean) => void; seriesPlaces?: SeriesPlaces; onMoveSeries?: (seriesId: string, placeId: string | null) => Promise<void>; onPublished: (session: SessionPlan) => void; onDiscarded: () => void; onClose: () => void; onRefreshGames: () => Promise<void>; onRefreshSessions: () => Promise<void>; onSelect: (g: Game, context?: SessionGameContext) => void; onGamePublished?: () => void; onOpenSeminar?: (seminarId: string, blockId?: string) => void; registerExitGuard: RegisterDraftExitGuard; onDraftSaved: (draft: SessionDraft) => void; builderActionsRef?: MutableRefObject<BuilderDraftActions | null> }) {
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
  const [generating, setGenerating] = useState(false)
  const buildScrollRef = useRef(0)
  const openGenerator = () => {
    buildScrollRef.current = window.scrollY
    setGenerating(true)
  }
  const classEndRef = useRef<HTMLDivElement>(null)
  const [classScrolledAway, setClassScrolledAway] = useState(false)
  const heldListTopRef = useRef<number | null>(null)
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
  const gameById = useMemo(() => new Map([...viewableGames, ...allSavantGames].map(game => [game.id, game])), [viewableGames, allSavantGames])
  const addedGameIds = useMemo(() => new Set(slots.filter(slot => slot.kind !== 'technique').map(slot => sessionCatalogueGameId(slot.gameId))), [slots])
  const [openSeriesId, setOpenSeriesId] = useState<string | null>(null)
  const openSeries = openSeriesId ? getSeries(openSeriesId) : undefined
  const movedSeries = useMemo(() => getMovedSeries(seriesPlaces), [seriesPlaces])
  const pickerGame = pickerDetail ? gameById.get(pickerDetail.gameId) ?? null : null
  const pickerSavantNote = pickerGame && isSavantExtra(pickerGame.id) ? getSavantExtraNote(pickerGame.id) : undefined
  const pickerReplacedById = pickerGame ? getSavantReplacedById(pickerGame.id) : undefined
  const pickerReplacement = pickerReplacedById ? activeGameById.get(pickerReplacedById) ?? null : null
  const pickerLadder = pickerGame && pickerDetail?.family ? familyNeighbours(pickerDetail.family, pickerGame.id) : null
  const pickerSeriesId = pickerLadder ? getFamilySeriesId(pickerLadder.family) : null
  const promotedSet = useMemo(() => new Set(promotedSimplifiedIds ?? []), [promotedSimplifiedIds])
  const pickerSimplified = useMemo(() => {
    if (!isAdmin || !onToggleSimplified || !pickerGame) return null
    const finder = buildFinderIndex(allSavantGames, seriesPlaces)
    return buildSimplifiedIndex(games, finder, countRealSessionUsage(sessions), promotedSet, allSavantGames, finder, viewableGames, seriesPlaces)
  }, [isAdmin, onToggleSimplified, pickerGame, games, allSavantGames, viewableGames, sessions, promotedSet, seriesPlaces])
  const pickerInReview = Boolean(pickerGame && promotedSet.has(pickerGame.id) && reviewGameIds?.includes(pickerGame.id))
  const pickerSimplifiedStatus = isAdmin && onToggleSimplified && pickerGame && pickerSimplified
    ? pickerInReview ? 'review' : ((pickerSimplified.promotedIds ?? promotedSet).has(pickerGame.id) ? 'promoted' : pickerSimplified.gameIds.has(pickerGame.id) ? 'built-in' : 'none')
    : undefined
  const builderCategories = useMemo(() => {
    const present = new Set(games.map(game => game.category))
    return Object.entries(categoryMeta).filter(([key]) => present.has(key))
  }, [games, categoryMeta])
  const blocks = groupSessionGames(slots)
  const openSlotGame = (entry: SessionGame, game: Game) => onSelect(game, { games: slots.map(other => resolveSessionGame(other, gameById)), index: slots.indexOf(entry) })
  const locked = Boolean(activeDraft) || Boolean(adjustingGame) || isSavingSession

  useEffect(() => {
    if (!liveDraft.terminalState || terminalHandledRef.current) return
    terminalHandledRef.current = true
    onDiscarded()
  }, [liveDraft.terminalState, onDiscarded])

  useEffect(() => { slotsRef.current = slots }, [slots])

  useLayoutEffect(() => { window.scrollTo(0, generating ? 0 : buildScrollRef.current) }, [generating])

  // The class grows above the game list; keep the list where it was so the next button stays under the pointer.
  useLayoutEffect(() => {
    const before = heldListTopRef.current
    heldListTopRef.current = null
    if (before !== null) window.scrollBy({ top: gameListTop() - before, behavior: 'instant' })
  }, [slots])

  useEffect(() => {
    const end = classEndRef.current
    if (!end) return
    // Everything below the screen counts as visible, so jumping straight past the class still registers. 108px = the two top bars.
    const observer = new IntersectionObserver(entries => setClassScrolledAway(!entries[entries.length - 1].isIntersecting), { rootMargin: '-108px 0px 100000px 0px' })
    observer.observe(end)
    return () => observer.disconnect()
  }, [])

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
    heldListTopRef.current = gameListTop()
    updateSlots(current => [...current, { gameId: game.id, duration: 6 }])
  }
  const addTechnique = () => {
    heldListTopRef.current = gameListTop()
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
  const removeFromLineup = (id: string) => {
    heldListTopRef.current = gameListTop()
    removeSlot(id)
  }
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
    buildScrollRef.current = 0
    setGenerating(false)
  }

  const field = (path: 'title' | 'date' | 'level' | 'focus' | 'notes') => ({
    onFocus: () => liveDraft.beginField(path),
    onBlur: () => liveDraft.endField(path),
    onChange: (event: { target: { value: string } }) => liveDraft.update({ path, value: event.target.value }),
  })

  return (
    <div className="builder-layout builder-workspace" data-view={generating ? 'generate' : 'build'}>
      <div className="builder-main" inert={locked}>
        <h1 className="sr-only">Class Builder</h1>
        <div className="builder-bar">
          <div>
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
            }}>← Sessions</button>
            <span className={`builder-sync is-${liveDraft.status}`} role="status">{liveDraft.status === 'saving' ? 'Saving…' : liveDraft.status === 'error' ? 'Not saved' : isReplaceDraft ? 'Changes saved, not published' : 'Draft saved'}</span>
          </div>
          <div>
            <button type="button" className="builder-quiet-btn builder-discard" onClick={() => { if (window.confirm('Discard this live session draft?')) void liveDraft.discard() }}>Discard</button>
            <button type="button" className="btn btn-primary builder-publish-session" onClick={() => { void saveSession() }} disabled={slots.length === 0 || isSavingSession}>{isSavingSession ? 'Publishing…' : isReplaceDraft ? 'Publish changes' : 'Publish session'}</button>
          </div>
          {saveSessionError && <p className="builder-session-error" role="alert">{saveSessionError}</p>}
        </div>
        {liveDraft.status === 'error' && (
          <div className="live-draft-error" role="alert">
            <span>{liveDraft.error?.message || 'Unable to save this live session draft.'}</span>
            <button className="live-draft-action" type="button" onClick={() => void liveDraft.retry()}>Retry</button>
            <button className="live-draft-action" type="button" onClick={onClose}>Leave without saving</button>
          </div>
        )}
        {gameUpdateMessage && <p className="gf-help builder-notice" role="status">{gameUpdateMessage}</p>}
        <div className="builder-class" hidden={generating}>
          <header className="builder-head">
            <input className="builder-title-input" aria-label="Session title" value={title} {...field('title')} placeholder="Session title" />
            <div className="session-form">
              <div className="session-form-field"><label htmlFor="session-date">Date</label><input id="session-date" type="date" required value={date.slice(0, 10)} {...field('date')} /></div>
              <div className="session-form-field"><label htmlFor="session-level">Level</label><select id="session-level" value={session.level} {...field('level')}>
                {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
              </select></div>
              <div className="session-form-field"><label htmlFor="session-focus">Focus</label><input id="session-focus" value={focus} {...field('focus')} /></div>
              <div className="session-form-field session-form-notes"><label htmlFor="session-notes">Notes</label><textarea id="session-notes" rows={1} value={notes} {...field('notes')} /></div>
            </div>
          </header>
          <section className="builder-plan" aria-label="Session">
            <DndContext sensors={dragSensors} collisionDetection={closestCenter} onDragEnd={reorderSlot}>
              <SortableContext items={blocks.map(block => block.game.gameId)} strategy={verticalListSortingStrategy}>
                <div className="session-slots" role="group" aria-label="Session content order">
                  {blocks.map((block, index) => {
                    const { game: slot, parallelGame } = block
                    if (slot.kind === 'technique') return <SortableTechniqueSlot key={slot.gameId} slot={slot} index={index} onChange={(name, value) => updateSlot(slot.gameId, name, value)} onRemove={() => removeSlot(slot.gameId)} onFocus={() => liveDraft.beginField('games')} onBlur={() => liveDraft.endField('games')} />
                    const nextBlock = blocks[index + 1]
                    const partner = parallelGame ?? (canPairSessionGames(slot, nextBlock?.game, nextBlock?.parallelGame) ? nextBlock.game : undefined)
                    return <SortableSessionSlot key={slot.gameId} block={block} index={index} gameById={gameById}
                      onOpen={openSlotGame}
                      onAdjust={(entry, game) => setAdjustingGame({ sourceId: entry.gameId, source: activeGameById.get(sessionCatalogueGameId(entry.gameId)), game: entry.variation ? structuredClone(game) : createSessionGameVariation(game) })}
                      onDurationChange={(id, duration) => updateSlot(id, 'duration', duration)}
                      onNotesChange={(id, nextNotes) => updateSlot(id, 'notes', nextNotes)}
                      onFieldFocus={() => liveDraft.beginField('games')}
                      onFieldBlur={() => liveDraft.endField('games')}
                      onRemove={removeSlot}
                      positionLabel={game => getPrimaryPositionLabel(game, getPlaceFromSeries(game, movedSeries))}
                      onPair={partner ? () => togglePair(slot.gameId, partner.gameId, Boolean(parallelGame)) : undefined} />
                  })}
                </div>
              </SortableContext>
            </DndContext>
            <div ref={classEndRef} />
          </section>
        </div>
        <section className="builder-generate" aria-label="Generate a class" hidden={!generating}>
          <button type="button" className="builder-quiet-btn" onClick={() => setGenerating(false)}>← Back to the class</button>
          <h2>Generate a class</h2>
          <p>Experimental. Suggests a set of games that you can swap here and edit in the session.</p>
          <SessionGenerator games={games} savantGames={allSavantGames} promotedSimplifiedIds={promotedSimplifiedIds} seriesPlaces={seriesPlaces} categoryMeta={categoryMeta} categories={builderCategories} sessionLevel={session.level} replacesSession={slots.length > 0} onUse={useGeneratedSession} onPreviewGame={game => onSelect(game)} />
          {generating && <GameSuggestions slots={slots} games={games} savantGames={allSavantGames} onAdd={addGame} />}
        </section>
      </div>
      <GamePicker games={games} savantGames={allSavantGames} viewableGames={viewableGames} sessions={sessions} seminarSearchText={seminarSearchText} onEnsureSeminarSearch={onEnsureSeminarSearch} addedGameIds={addedGameIds} isAdmin={isAdmin} promotedSimplifiedIds={promotedSimplifiedIds} reviewGameIds={reviewGameIds} seriesPlaces={seriesPlaces} draftError={draftError} inert={locked}
        onSelect={(game, family = null) => setPickerDetail({ gameId: game.id, family })} onSelectSeries={setOpenSeriesId} onAdd={addGame} onAddText={addTechnique} onCreateGame={() => void openNewGameDraft()} />
      {!generating && <p className="builder-experimental"><button type="button" className="builder-quiet-btn" onClick={openGenerator}>Generate a class</button> Experimental: suggests a set of games you can edit.</p>}
      {!generating && classScrolledAway && <ClassLineup blocks={blocks} gameById={gameById} inert={locked} onEdit={() => window.scrollTo({ top: 0, behavior: 'instant' })} onOpen={openSlotGame} onRemove={removeFromLineup} />}
      {adjustingGame && <SessionGameEditor key={adjustingGame.sourceId} game={adjustingGame.game} libraryTitle={adjustingGame.source?.title ?? adjustingGame.game.title} sourceAvailable={Boolean(adjustingGame.source)} isAdjusted={Boolean(slots.find(slot => slot.gameId === adjustingGame.sourceId)?.variation)} canCreate={isAdmin} canUpdate={isAdmin}
        onSave={variation => { saveVariation(adjustingGame.sourceId, variation); setAdjustingGame(null) }}
        onRestore={() => { updateSlots(current => current.map(slot => { if (slot.gameId !== adjustingGame.sourceId) return slot; const { variation: _variation, snapshot: _snapshot, ...rest } = slot; return rest })); setAdjustingGame(null) }}
        onCreate={variation => createVariationGame(adjustingGame.sourceId, variation)} onUpdate={variation => updateVariationGame(adjustingGame.sourceId, adjustingGame.source, variation)} onClose={() => setAdjustingGame(null)} />}
      {activeDraft && <GameForm
        key={activeDraft.id}
        draft={activeDraft}
        seriesPlace={movedSeries.get(activeDraft.game.id)?.[0].place}
        categoryMeta={categoryMeta}
        onTerminal={handleDraftTerminal}
        onClose={() => { gameDraftSourceRef.current = null; setActiveDraft(null) }}
        registerExitGuard={registerExitGuard}
      />}
      {openSeries && !pickerGame && (
        <GameDetailDialog key={openSeries.id} title={openSeries.label} onClose={() => setOpenSeriesId(null)}>
          <SeriesOverview
            series={openSeries}
            steps={getSeriesSteps(openSeries, activeGameById, seriesPlaces)}
            seriesPlaces={seriesPlaces}
            onMove={isAdmin && onMoveSeries ? placeId => onMoveSeries(openSeries.id, placeId) : undefined}
            onOpenGame={game => {
              setOpenSeriesId(null)
              setPickerDetail({ gameId: game.id, family: getSeriesFamily(openSeries, activeGameById, seriesPlaces) })
            }}
            renderAction={game => (
              <button type="button" className={addedGameIds.has(game.id) ? 'builder-add-btn is-added' : 'builder-add-btn'} disabled={addedGameIds.has(game.id)} aria-label={addedGameIds.has(game.id) ? `${game.title} is in this session` : `Add ${game.title}`} onClick={() => addGame(game)}>
                {addedGameIds.has(game.id) ? 'Added' : '+ Add'}
              </button>
            )}
            onClose={() => setOpenSeriesId(null)}
          />
        </GameDetailDialog>
      )}
      {pickerGame && (
        <GameDetailDialog title={pickerGame.title} onClose={() => setPickerDetail(null)}>
          <nav className="finder-dialog-ladder" aria-label={pickerLadder && pickerLadder.total > 1 ? (pickerSeriesId ? 'Steps in this progression' : 'Versions of this game') : 'Add game to session'}>
            {pickerLadder && pickerLadder.total > 1 ? <>
              <span>
                {pickerSeriesId ? <button type="button" className="finder-ladder-series" title="Show the whole series" onClick={() => { setPickerDetail(null); setOpenSeriesId(pickerSeriesId) }}>{pickerLadder.family.title}</button> : <strong>{pickerLadder.family.title}</strong>}
                {' · '}
                {pickerSeriesId
                  ? `step ${pickerLadder.index + 1} of ${pickerLadder.total}`
                  : `${hasDefaultGame(pickerLadder.family) ? 'version' : 'game'} ${pickerLadder.index + 1} of ${pickerLadder.total}`}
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
            games={viewableGames}
            categoryMeta={categoryMeta}
            seriesPlace={getPlaceFromSeries(pickerGame, movedSeries)}
            onClose={() => setPickerDetail(null)}
            onNavigate={game => setPickerDetail({ gameId: game.id, family: null })}
            onOpenSeminar={onOpenSeminar}
            inReview={pickerInReview}
            simplifiedStatus={pickerSimplifiedStatus}
            simplifiedPending={Boolean(pendingSimplifiedIds?.has(pickerGame.id))}
            onToggleSimplified={isAdmin && onToggleSimplified ? included => onToggleSimplified(pickerGame, included) : undefined}
          />
        </GameDetailDialog>
      )}
    </div>
  )
}
