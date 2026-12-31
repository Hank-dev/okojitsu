import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MutableRefObject, type ReactNode } from 'react'
import type { CategoryMetaMap, Game, SessionGame, SessionPlan } from './types'
import { VERDICT_LABELS, type ClassReview } from './classReviews'
import { LEVEL_META } from './types'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { errorMessage, gameDrafts, sessionDrafts, updateSharedGameFromSession } from './api'
import { useLiveDraft, type LiveDraftModel } from './useLiveDraft'
import { applySessionDraftPatches, defaultSessionTitle, isEmptySessionDraft, isSessionDraftDate, isUnchangedSessionEditDraft, mergeRemoteSessionDraft, titleForDate, type SessionDraft, type SessionDraftPatch, type SessionDraftPatchPath } from './sharedSessionDrafts'
import { createBlankGameDraft, createGameDraftFromGame, type GameDraft } from './sharedGameDrafts'
import { createLibraryGameFromVariation, createSessionGameVariation, replaceSessionVariationWithGame, resolveSessionGame } from './sessionGameVariations'
import { canPairSessionGames, groupSessionGames, removeSessionGame, reorderSessionGames, unpairSessionGame, type SessionBlock } from './sessions'
import SessionGameEditor from './SessionGameEditor'
import FinderGameDialog from './FinderGameDialog'
import type { SessionGameContext } from './GameDetail'
import GameForm, { preloadGameForm } from './LazyGameForm'
import SeriesOverview from './SeriesOverview'
import { getMovedSeries, getPlaceFromSeries, getSeries, type SeriesPlaces } from './seriesPlaces'
import GamePicker from './GamePicker'
import { GameSuggestions, SessionGenerator } from './PlanningTools'
import type { FinderFamily } from './finderIndex'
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

function SlotEnd({ title, duration, menu, onDurationChange, onFocus, onBlur, onRemove }: { title: string; duration: number; menu?: ReactNode; onDurationChange: (duration: number) => void; onFocus: () => void; onBlur: () => void; onRemove: () => void }) {
  return <div className="session-slot-end">
    <label className="session-slot-duration">
      <input aria-label={`Duration for ${title} in minutes`} type="number" inputMode="numeric" min={0} value={duration} onFocus={onFocus} onBlur={onBlur} onChange={event => onDurationChange(Math.max(0, parseInt(event.target.value) || 0))} /><span>min</span>
    </label>
    {menu}
    <button type="button" className={menu ? 'session-slot-remove wide-only' : 'session-slot-remove'} aria-label={`Remove ${title}`} title="Remove" onClick={onRemove}>×</button>
  </div>
}

/** What a coach seldom needs on a game. On a phone it also holds the cue and Remove, so a game takes one line. */
function SlotMenu({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) setOpen(false) }
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    window.addEventListener('pointerdown', closeOutside)
    window.addEventListener('keydown', closeOnEscape)
    return () => { window.removeEventListener('pointerdown', closeOutside); window.removeEventListener('keydown', closeOnEscape) }
  }, [open])
  return <div ref={menuRef} className="session-menu-wrap session-slot-menu">
    <button ref={buttonRef} type="button" aria-label={`More for ${title}`} title="More" aria-expanded={open} onClick={() => setOpen(value => !value)}>•••</button>
    {open && <div className="session-menu-dropdown" onClick={() => setOpen(false)}>{children}</div>}
  </div>
}

/** Focus and Notes: a quiet link until there is something to read. */
function DetailField({ id, label, value, open, onClose, oneLine, onFocus, onBlur, onChange }: {
  id: string; label: string; value: string; open: boolean; onClose: () => void; oneLine?: boolean
  onFocus: () => void; onBlur: () => void; onChange: (value: string) => void
}) {
  if (!open && !value) return null
  return <div className="session-form-text">
    <label htmlFor={id}>{label}</label>
    <textarea id={id} rows={1} autoFocus={open} value={value} onFocus={onFocus} onBlur={() => { onClose(); onBlur() }}
      onChange={event => onChange(oneLine ? event.target.value.replace(/\n/g, ' ') : event.target.value)} onKeyDown={oneLine ? blurOnEnter : undefined} />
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
    <ol ref={listRef}>
      {blocks.map(block => <li key={block.game.gameId}>{entry(block.game)}{block.parallelGame && <><span className="builder-lineup-pair" title="At the same time">+</span>{entry(block.parallelGame)}</>}</li>)}
    </ol>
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

function SessionSlotGame({ slot, game, onOpen, onAdjust, onDurationChange, onNotesChange, onFieldFocus, onFieldBlur, onRemove, onPair, lastReview }: {
  slot: SessionGame; game: Game | undefined; lastReview?: ClassReview
  onOpen: (slot: SessionGame, game: Game) => void; onAdjust: (slot: SessionGame, game: Game) => void
  onDurationChange: (id: string, duration: number) => void; onNotesChange: (id: string, notes: string) => void
  onFieldFocus: () => void; onFieldBlur: () => void
  onRemove: (id: string) => void; onPair?: () => void
}) {
  const [cueOpen, setCueOpen] = useState(false)
  const title = game?.title ?? 'Unavailable game'
  const showCue = cueOpen || Boolean(slot.notes)
  const lastVerdict = lastReview?.games[slot.gameId]
  return <div className="session-slot-game">
    <div className="session-slot-line">
      <div className="session-slot-name">
        {game ? <button type="button" className="session-slot-title" onClick={() => onOpen(slot, game)}>{title}</button> : <strong className="session-slot-title">{title}</strong>}
        {lastVerdict && <span className="session-slot-last">Last time: {VERDICT_LABELS[lastVerdict]}</span>}
        {game && slot.variation && <button type="button" className="session-slot-adjusted" aria-label={`Adjusted: edit ${title} for this session`} onClick={() => onAdjust(slot, game)}>Adjusted</button>}
      </div>
      {!showCue && <button type="button" className="builder-quiet-btn wide-only" aria-label={`Add cue for ${title}`} onClick={() => setCueOpen(true)}>Add cue</button>}
      <SlotEnd title={title} duration={slot.duration} onDurationChange={duration => onDurationChange(slot.gameId, duration)} onFocus={onFieldFocus} onBlur={onFieldBlur} onRemove={() => onRemove(slot.gameId)} menu={
        <SlotMenu title={title}>
          {!showCue && <button type="button" className="narrow-only" onClick={() => setCueOpen(true)}>Add cue</button>}
          {game && <button type="button" onClick={() => onAdjust(slot, game)}>Adjust for this session</button>}
          {onPair && <button type="button" onClick={onPair}>Pair with next</button>}
          <button type="button" className="danger narrow-only" onClick={() => onRemove(slot.gameId)}>Remove</button>
        </SlotMenu>
      } />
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

export default function BuilderPage({ draft, games, viewableGames, sessions, lastReview, extraSearchText, onSearch, categoryMeta, isAdmin, seriesPlaces, onPublished, onDiscarded, onClose, onRefreshGames, onRefreshSessions, onSelect, onOpenSeminar, registerExitGuard, onDraftSaved, builderActionsRef }: {
  draft: SessionDraft
  games: Game[]
  /** The library plus the removed games that still show as steps in a series. */
  viewableGames: Game[]
  sessions: SessionPlan[]
  /** How the class went that this draft edits or was copied from. */
  lastReview?: ClassReview
  extraSearchText?: ReadonlyMap<string, string> | null
  onSearch: () => void
  categoryMeta: CategoryMetaMap
  isAdmin: boolean
  seriesPlaces?: SeriesPlaces
  onPublished: (session: SessionPlan) => void
  onDiscarded: () => void
  onClose: () => void
  onRefreshGames: () => Promise<void>
  onRefreshSessions: () => Promise<void>
  onSelect: (g: Game, context?: SessionGameContext) => void
  onOpenSeminar: (seminarId: string, blockId?: string) => void
  registerExitGuard: RegisterDraftExitGuard
  onDraftSaved: (draft: SessionDraft) => void
  builderActionsRef: MutableRefObject<BuilderDraftActions | null>
}) {
  const liveDraft = useLiveDraft(draft, onPublished, SESSION_DRAFT_MODEL)
  const latestLiveDraft = useRef(liveDraft)
  latestLiveDraft.current = liveDraft
  const sessionsRef = useRef(sessions)
  sessionsRef.current = sessions
  useEffect(preloadGameForm, [])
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
  const [openDetail, setOpenDetail] = useState<'focus' | 'notes' | null>(null)
  const [isSavingSession, setIsSavingSession] = useState(false)
  const [saveSessionError, setSaveSessionError] = useState('')
  const [activeDraft, setActiveDraft] = useState<GameDraft | null>(null)
  const [draftError, setDraftError] = useState('')
  const [gameUpdateMessage, setGameUpdateMessage] = useState('')
  const [adjustingGame, setAdjustingGame] = useState<{ sourceId: string; game: Game; source: Game | undefined } | null>(null)
  const [pickerDetail, setPickerDetail] = useState<{ gameId: string; family: FinderFamily | null } | null>(null)
  const gameDraftSourceRef = useRef<string | null>(null)
  const activeGameById = useMemo(() => new Map(games.map(game => [game.id, game])), [games])
  const gameById = useMemo(() => new Map(viewableGames.map(game => [game.id, game])), [viewableGames])
  const addedGameIds = useMemo(() => new Set(slots.filter(slot => slot.kind !== 'technique').map(slot => slot.gameId)), [slots])
  const [openSeriesId, setOpenSeriesId] = useState<string | null>(null)
  const openSeries = openSeriesId ? getSeries(openSeriesId) : undefined
  const movedSeries = useMemo(() => getMovedSeries(seriesPlaces), [seriesPlaces])
  const pickerGame = pickerDetail ? gameById.get(pickerDetail.gameId) ?? null : null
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
    if (slotsRef.current.some(slot => slot.gameId === game.id)) return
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

  /** The title follows the weekday until the coach writes one. */
  const changeDate = (value: string) => {
    const nextTitle = titleForDate(title, value)
    liveDraft.update({ path: 'date', value })
    if (nextTitle !== title) liveDraft.update({ path: 'title', value: nextTitle })
  }
  const detailField = (path: 'focus' | 'notes') => ({
    id: `session-${path}`, value: session[path], open: openDetail === path,
    onClose: () => setOpenDetail(current => current === path ? null : current),
    onFocus: () => { setOpenDetail(path); liveDraft.beginField(path) }, // stays open while the text is empty
    onBlur: () => liveDraft.endField(path),
    onChange: (value: string) => liveDraft.update({ path, value }),
  })
  const field = (path: 'title' | 'date' | 'level') => ({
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
            {!isEmptySessionDraft(liveDraft.draft) && <button type="button" className="builder-quiet-btn builder-discard" onClick={() => { if (window.confirm('Discard this live session draft?')) void liveDraft.discard() }}>Discard</button>}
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
            <input className="builder-title-input" aria-label="Session title" value={title} {...field('title')} placeholder="Session title"
              onFocus={event => { liveDraft.beginField('title'); event.currentTarget.select() }}
              onBlur={() => { if (!title.trim()) liveDraft.update({ path: 'title', value: defaultSessionTitle(date) }); liveDraft.endField('title') }} />
            <div className="session-form">
              <input id="session-date" type="date" required aria-label="Date" value={date.slice(0, 10)} {...field('date')} onChange={event => changeDate(event.target.value)} />
              <select id="session-level" aria-label="Level" value={session.level} {...field('level')}>
                {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
              </select>
              <div className="session-form-add">
                {!focus && openDetail !== 'focus' && <button type="button" className="builder-quiet-btn" onClick={() => setOpenDetail('focus')}>Add focus</button>}
                {!notes && openDetail !== 'notes' && <button type="button" className="builder-quiet-btn" onClick={() => setOpenDetail('notes')}>Add notes</button>}
              </div>
            </div>
            <DetailField label="Focus" oneLine {...detailField('focus')} />
            <DetailField label="Notes" {...detailField('notes')} />
          </header>
          {lastReview?.note && <p className="builder-last-note"><strong>Last time</strong> {lastReview.note}</p>}
          <section className="builder-plan" aria-label="Session">
            <DndContext sensors={dragSensors} collisionDetection={closestCenter} onDragEnd={reorderSlot}>
              <SortableContext items={blocks.map(block => block.game.gameId)} strategy={verticalListSortingStrategy}>
                <div className="session-slots" role="group" aria-label="Session content order">
                  {blocks.map((block, index) => {
                    const { game: slot, parallelGame } = block
                    if (slot.kind === 'technique') return <SortableTechniqueSlot key={slot.gameId} slot={slot} index={index} onChange={(name, value) => updateSlot(slot.gameId, name, value)} onRemove={() => removeSlot(slot.gameId)} onFocus={() => liveDraft.beginField('games')} onBlur={() => liveDraft.endField('games')} />
                    const nextBlock = blocks[index + 1]
                    const partner = parallelGame ?? (canPairSessionGames(slot, nextBlock?.game, nextBlock?.parallelGame) ? nextBlock.game : undefined)
                    return <SortableSessionSlot key={slot.gameId} block={block} index={index} gameById={gameById} lastReview={lastReview}
                      onOpen={openSlotGame}
                      onAdjust={(entry, game) => setAdjustingGame({ sourceId: entry.gameId, source: activeGameById.get(entry.gameId), game: entry.variation ? structuredClone(game) : createSessionGameVariation(game) })}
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
            <div ref={classEndRef} />
          </section>
        </div>
        <section className="builder-generate" aria-label="Generate a class" hidden={!generating}>
          <button type="button" className="builder-quiet-btn" onClick={() => setGenerating(false)}>← Back to the class</button>
          <h2>Generate a class</h2>
          <p>Experimental. Suggests a set of games that you can swap here and edit in the session.</p>
          <SessionGenerator games={games} seriesPlaces={seriesPlaces} categoryMeta={categoryMeta} categories={builderCategories} sessionLevel={session.level} replacesSession={slots.length > 0} onUse={useGeneratedSession} onPreviewGame={game => onSelect(game)} />
          {generating && <GameSuggestions slots={slots} games={games} onAdd={addGame} />}
        </section>
      </div>
      <GamePicker games={games} viewableGames={viewableGames} sessions={sessions} extraSearchText={extraSearchText} onSearch={onSearch} addedGameIds={addedGameIds} isAdmin={isAdmin} seriesPlaces={seriesPlaces} draftError={draftError} inert={locked}
        onSelect={(game, family) => setPickerDetail({ gameId: game.id, family })} onSelectSeries={setOpenSeriesId} onAdd={addGame} onAddText={addTechnique} onCreateGame={() => void openNewGameDraft()} />
      {!generating && <p className="builder-experimental"><button type="button" className="builder-quiet-btn" onClick={openGenerator}>Generate a class</button> Experimental: suggests a set of games you can edit.</p>}
      {!generating && classScrolledAway && blocks.length > 0 && <ClassLineup blocks={blocks} gameById={gameById} inert={locked} onEdit={() => window.scrollTo({ top: 0, behavior: 'instant' })} onOpen={openSlotGame} onRemove={removeFromLineup} />}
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
        <SeriesOverview
          key={openSeries.id}
          series={openSeries}
          gameById={activeGameById}
          seriesPlaces={seriesPlaces}
          onOpenGame={(game, family) => {
            setOpenSeriesId(null)
            setPickerDetail({ gameId: game.id, family })
          }}
          renderAction={game => (
            <button type="button" className={addedGameIds.has(game.id) ? 'builder-add-btn is-added' : 'builder-add-btn'} disabled={addedGameIds.has(game.id)} aria-label={addedGameIds.has(game.id) ? `${game.title} is in this session` : `Add ${game.title}`} onClick={() => addGame(game)}>
              {addedGameIds.has(game.id) ? 'Added' : '+ Add'}
            </button>
          )}
          onClose={() => setOpenSeriesId(null)}
        />
      )}
      {pickerGame && (
        <FinderGameDialog
          game={pickerGame}
          family={pickerDetail!.family}
          games={viewableGames}
          categoryMeta={categoryMeta}
          seriesPlace={getPlaceFromSeries(pickerGame, movedSeries)}
          action={
            <button
              type="button"
              className={addedGameIds.has(pickerGame.id) ? 'builder-add-btn finder-dialog-add is-added' : 'builder-add-btn finder-dialog-add'}
              disabled={addedGameIds.has(pickerGame.id)}
              onClick={() => addGame(pickerGame)}
            >
              {addedGameIds.has(pickerGame.id) ? 'Added to session' : '+ Add to session'}
            </button>
          }
          onOpen={(gameId, family) => setPickerDetail({ gameId, family })}
          onOpenSeries={seriesId => { setPickerDetail(null); setOpenSeriesId(seriesId) }}
          onOpenSeminar={onOpenSeminar}
          onClose={() => setPickerDetail(null)}
        />
      )}
    </div>
  )
}
