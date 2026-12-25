import { useEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
import type { CategoryMetaMap, Game, WinType } from './types'
import { getWinType, WIN_TYPE_LABELS, winLabel, withWinType } from './winType'
import { BEGINNER_FRIENDLY_LABEL, BEGINNER_FRIENDLY_TAG, isBeginnerFriendly, setBeginnerFriendlyTag } from './beginnerFriendly'
import { gameDrafts } from './api'
import { useLiveDraft, type LiveDraftModel } from './useLiveDraft'
import { applyGameDraftPatches, isEmptyGameDraft, mergeRemoteDraft, type GameDraft, type GameDraftPatch, type GameDraftPatchPath } from './sharedGameDrafts'
import { getManualGameSubcategories, isTaxonomySubcategory } from './gameSubcategories'
import { getIncompleteGameFields } from './sharedGames'
import { objectiveOptionsByCategory } from './gameObjectives'
import { FINDER_POSITIONS, getFinderPlacements } from './finderIndex'
import type { RegisterDraftExitGuard } from './draftNavigation'

const CATEGORY_CREATE_VALUE = '__create-category__'

/** Category choices in library order, named as the library names them. */
const CATEGORY_GROUPS: readonly { label: string | null; options: readonly (readonly [key: string, label: string])[] }[] = [
  { label: null, options: [['standing', 'Standing']] },
  { label: 'Guarded', options: [['guard', 'Guard player'], ['guard-passing', 'Passer'], ['stand-up', 'Wrestle up']] },
  { label: 'Pinning & Finishing', options: [['pinning', 'Pins'], ['turtle', 'Turtle'], ['back-control', 'Back control'], ['submissions', 'Submissions']] },
  { label: null, options: [['leg-locks', 'Legs'], ['whole-space', 'Whole Space']] },
]

const POSITION_LABEL_BY_ID = new Map(FINDER_POSITIONS.map(position => [position.id, position.label]))

const GAME_DRAFT_MODEL: LiveDraftModel<GameDraft, GameDraftPatchPath, GameDraftPatch, Game> = {
  ...gameDrafts, apply: applyGameDraftPatches, mergeRemote: mergeRemoteDraft,
}

export default function GameForm({ draft, games, onClose, onTerminal, categoryMeta, registerExitGuard }: { draft: GameDraft; games: Game[]; onClose: () => void; onTerminal: (state: 'published' | 'discarded', game: Game | null) => void | Promise<void>; categoryMeta: CategoryMetaMap; registerExitGuard: RegisterDraftExitGuard }) {
  const [isCreatingCategory, setIsCreatingCategory] = useState(draft.pendingCategory !== null)
  const [subcategoryInput, setSubcategoryInput] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [formError, setFormError] = useState('')
  const [openPlayerExtras, setOpenPlayerExtras] = useState<Record<number, boolean>>(() => {
    const initial: Record<number, boolean> = {}
    draft.game.players.forEach((player, index) => {
      if (player.constraints.length > 0 || (player.taskFocus?.length ?? 0) > 0) initial[index] = true
    })
    return initial
  })
  const [rulesOpen, setRulesOpen] = useState(() =>
    draft.game.constraints.length > 0
    || Boolean(draft.game.roundOutcome?.trim())
    || (draft.game.taskFocus?.length ?? 0) > 0,
  )
  const [notesOpen, setNotesOpen] = useState(() =>
    Boolean(draft.game.designRationale?.trim())
    || Boolean(draft.game.progressionNotes?.trim())
    || getManualGameSubcategories(draft.game).length > 0
    || draft.game.tags.some(tag => tag !== BEGINNER_FRIENDLY_TAG),
  )
  const publishedGameRef = useRef<Game | null>(null)
  const terminalHandledRef = useRef(false)
  const isEditingPendingCategoryRef = useRef(false)
  const closeInFlightRef = useRef(false)
  const liveDraft = useLiveDraft(draft, game => { publishedGameRef.current = game }, GAME_DRAFT_MODEL)
  const latestLiveDraft = useRef(liveDraft)
  latestLiveDraft.current = liveDraft
  useEffect(() => registerExitGuard(async () => {
    const current = latestLiveDraft.current
    if (current.terminalState) return true
    if (isEmptyGameDraft(current.getDraft())) {
      return current.discard({ onlyIfEmpty: true })
    }
    return current.close()
  }), [registerExitGuard])

  useEffect(() => {
    if (!liveDraft.terminalState || terminalHandledRef.current) return
    terminalHandledRef.current = true
    const publishedGame = liveDraft.terminalState === 'published' ? publishedGameRef.current : null
    void onTerminal(liveDraft.terminalState, publishedGame)
  }, [liveDraft.terminalState, onTerminal])

  useEffect(() => {
    if (isEditingPendingCategoryRef.current) return
    setIsCreatingCategory(liveDraft.draft.pendingCategory !== null)
  }, [liveDraft.draft.pendingCategory])

  const game = liveDraft.draft.game
  const updateField = (path: GameDraftPatchPath, value: GameDraftPatch['value']) => {
    liveDraft.update({ path, value })
  }

  const customCategories = useMemo(() => {
    const listed = new Set(CATEGORY_GROUPS.flatMap(group => group.options.map(([key]) => key)))
    const custom = Object.entries(categoryMeta).filter(([key]) => !listed.has(key)).map(([key, meta]) => [key, meta.label] as const)
    // An edited game keeps showing its category even after that category was removed.
    if (game.category && !listed.has(game.category) && !Object.hasOwn(categoryMeta, game.category)) custom.push([game.category, game.category])
    return custom
  }, [categoryMeta, game.category])

  const placementPreview = useMemo(() => {
    if (isCreatingCategory) return null
    const primary = getFinderPlacements(game)[0]
    if (!primary) return null
    const positionLabel = POSITION_LABEL_BY_ID.get(primary.position) ?? primary.position
    return `${positionLabel} · ${primary.problem}`
  }, [game, isCreatingCategory])

  const manualSubcategories = getManualGameSubcategories(game)
  const existingSubcategories = useMemo(() => {
    if (isCreatingCategory) return []
    const selected = new Set(manualSubcategories)
    return Array.from(new Set([
      ...(categoryMeta[game.category]?.subcategories ?? []),
      ...(objectiveOptionsByCategory.get(game.category) ?? []),
      ...games
        .filter(item => item.category === game.category)
        .flatMap(getManualGameSubcategories),
    ]))
      .filter(value => isTaxonomySubcategory(value) && !selected.has(value))
      .sort((left, right) => left.localeCompare(right))
  }, [games, isCreatingCategory, game.category, manualSubcategories, categoryMeta])

  const addExistingSubcategory = (value: string) => {
    if (!value) return
    updateField('subcategories', Array.from(new Set([...manualSubcategories, value])))
    if (game.subcategory) updateField('subcategory', '')
  }
  const addSubcategory = () => {
    const value = subcategoryInput.trim()
    if (!value) return
    const next = Array.from(new Set([...manualSubcategories, value]))
    updateField('subcategories', next)
    if (game.subcategory) updateField('subcategory', '')
    setSubcategoryInput('')
  }
  const removeSubcategory = (value: string) => {
    updateField('subcategories', manualSubcategories.filter(subcategory => subcategory !== value))
    if (game.subcategory) updateField('subcategory', '')
  }

  const updatePlayerObjective = (index: number, value: string) => {
    // Older games repeat the task as the win condition. Drop that copy so it does not go stale.
    const player = game.players[index]
    if (player.winCondition && player.winCondition === player.objective) updateField(playerPath(index, 'winCondition'), '')
    updateField(playerPath(index, 'objective'), value)
  }

  // Writing every player's type keeps the others in place when the round type changes with this one.
  const updateWinType = (index: number, winType: WinType) => {
    const next = withWinType(game, index, winType)
    next.players.forEach((player, i) => {
      if (player.winType !== game.players[i].winType) updateField(playerPath(i, 'winType'), player.winType ?? '')
    })
    if (next.type !== game.type) updateField('type', next.type)
  }

  // The level still guides the session generator, so it follows the one label coaches see.
  const updateBeginnerFriendly = (on: boolean) => {
    updateField('tags', setBeginnerFriendlyTag(game.tags, on))
    updateField('level', on ? 'beginner' : 'intermediate')
  }

  const playerPath = (index: number, field: 'role' | 'objective' | 'winCondition' | 'winType' | 'constraints' | 'taskFocus'): GameDraftPatchPath => {
    return ('players.' + index + '.' + field) as GameDraftPatchPath
  }

  const beginPendingCategoryField = (path: 'pendingCategory.label' | 'pendingCategory.emoji') => {
    isEditingPendingCategoryRef.current = true
    liveDraft.beginField(path)
  }

  const endPendingCategoryField = (path: 'pendingCategory.label' | 'pendingCategory.emoji') => {
    isEditingPendingCategoryRef.current = false
    liveDraft.endField(path)
    if (!liveDraft.draft.pendingCategory) setIsCreatingCategory(false)
  }

  const handleClose = async () => {
    if (closeInFlightRef.current) return
    closeInFlightRef.current = true
    try {
      if (isEmptyGameDraft(liveDraft.getDraft())) {
        await liveDraft.discard({ onlyIfEmpty: true })
        return
      }
      const drained = await liveDraft.close()
      if (drained) {
        onClose()
        return
      }
    } finally {
      closeInFlightRef.current = false
    }
  }

  const closeFromBackdrop = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) void handleClose()
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!game.title.trim()) return
    setFormError('')
    try {
      if (isCreatingCategory) {
        const label = liveDraft.draft.pendingCategory?.label.trim() || ''
        const emoji = liveDraft.draft.pendingCategory?.emoji.trim() || ''
        if (!label || !emoji) {
          setCategoryError('Add both a category name and an emoji.')
          return
        }
      }
      setCategoryError('')
      const incompleteFields = getIncompleteGameFields(game)
      if (incompleteFields.length) {
        setFormError(`Complete the following: ${incompleteFields.join(', ')}.`)
        return
      }
      await liveDraft.publish()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to publish this game. Try again.')
    }
  }

  const discardDraft = async () => {
    if (!window.confirm('Discard this live draft?')) return
    setFormError('')
    try {
      await liveDraft.discard()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to discard this draft. Try again.')
    }
  }

  const rulesFilledCount =
    (game.constraints.some(item => item.trim()) ? 1 : 0)
    + (game.roundOutcome?.trim() ? 1 : 0)
    + ((game.taskFocus ?? []).some(item => item.trim()) ? 1 : 0)

  const notesFilledCount =
    (game.designRationale?.trim() ? 1 : 0)
    + (game.progressionNotes?.trim() ? 1 : 0)
    + (manualSubcategories.length > 0 ? 1 : 0)
    + (game.tags.some(tag => tag !== BEGINNER_FRIENDLY_TAG) ? 1 : 0)

  return (
    <div className="modal-overlay" onPointerDown={closeFromBackdrop}>
      <div className="modal game-form-modal" role="dialog" aria-modal="true" aria-labelledby="game-form-title" onClick={e => e.stopPropagation()}>
        <header className="game-form-header">
          <div className="gf-header-copy">
            <h2 id="game-form-title">{liveDraft.draft.publishMode === 'replace' ? 'Edit game' : 'New game'}</h2>
            <span className={`live-draft-status gf-draft-pill ${liveDraft.status}`} role="status" aria-live="polite">
              <span className="live-draft-status-dot" aria-hidden="true" />
              Live draft · {liveDraft.status === 'saving' ? 'Saving…' : liveDraft.status === 'error' ? 'Unable to save' : 'Saved'}
            </span>
          </div>
          <button className="modal-close live-draft-close" type="button" onClick={() => void handleClose()} aria-label="Close live draft">✕</button>
        </header>
        {liveDraft.status === 'error' && (
          <div className="live-draft-error gf-sync-error" role="alert">
            <span>{liveDraft.error?.message || 'Unable to save this live draft.'}</span>
            <div className="gf-sync-error-actions">
              <button className="live-draft-action" type="button" onClick={() => void liveDraft.retry()}>Retry</button>
              <button className="live-draft-action" type="button" onClick={onClose}>Close without saving</button>
            </div>
          </div>
        )}
        <form className="gf-form" onSubmit={submit}>
          <div className="gf-body">
            <div className="gf-row-title-cat">
              <div className="gf-field">
                <label htmlFor="game-title">Title</label>
                <input id="game-title" autoFocus value={game.title} onFocus={() => liveDraft.beginField('title')} onBlur={() => liveDraft.endField('title')} onChange={e => updateField('title', e.target.value)} placeholder="e.g. Chest-to-back pin & retain" required />
              </div>
              <div className="gf-field">
                <label htmlFor="game-category">Category (optional)</label>
                <select id="game-category" value={isCreatingCategory ? CATEGORY_CREATE_VALUE : game.category} onFocus={() => liveDraft.beginField('category')} onBlur={() => liveDraft.endField('category')} onChange={e => {
                  if (e.target.value === CATEGORY_CREATE_VALUE) {
                    setIsCreatingCategory(true)
                    setCategoryError('')
                    return
                  }
                  setIsCreatingCategory(false)
                  updateField('pendingCategory', null)
                  updateField('category', e.target.value)
                  setCategoryError('')
                }}>
                  <option value="">No category</option>
                  {CATEGORY_GROUPS.map((group, index) => {
                    const options = group.options.map(([key, label]) => <option key={key} value={key}>{label}</option>)
                    return group.label ? <optgroup key={index} label={group.label}>{options}</optgroup> : options
                  })}
                  <optgroup label="Custom">
                    {customCategories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    <option value={CATEGORY_CREATE_VALUE}>＋ Create new category…</option>
                  </optgroup>
                </select>
                {placementPreview && <p className="gf-placement-hint" title={`Lands in ${placementPreview}`}>Lands in <span>{placementPreview}</span></p>}
              </div>
            </div>

            {isCreatingCategory && (
              <div className="gf-new-category">
                <div className="gf-section-heading">Create new category</div>
                <div className="gf-row-2">
                  <div className="gf-field"><label htmlFor="new-category-name">Category name</label><input id="new-category-name" autoFocus value={liveDraft.draft.pendingCategory?.label || ''} onFocus={() => beginPendingCategoryField('pendingCategory.label')} onBlur={() => endPendingCategoryField('pendingCategory.label')} onChange={e => { updateField('pendingCategory.label', e.target.value); setCategoryError('') }} placeholder="e.g. Turtle" required /></div>
                  <div className="gf-field"><label htmlFor="new-category-emoji">Emoji</label><input id="new-category-emoji" value={liveDraft.draft.pendingCategory?.emoji || ''} onFocus={() => beginPendingCategoryField('pendingCategory.emoji')} onBlur={() => endPendingCategoryField('pendingCategory.emoji')} onChange={e => { updateField('pendingCategory.emoji', e.target.value); setCategoryError('') }} placeholder="e.g. 🐢" required /></div>
                </div>
                {categoryError && <p className="gf-error" role="alert">{categoryError}</p>}
              </div>
            )}

            <div className="gf-row-2 gf-meta-strip">
              <div className="gf-field">
                <label className="gf-check">
                  <input id="game-beginner-friendly" type="checkbox" checked={isBeginnerFriendly(game)} onChange={e => updateBeginnerFriendly(e.target.checked)} />
                  {BEGINNER_FRIENDLY_LABEL}
                </label>
              </div>
              <div className="gf-field">
                <label htmlFor="game-source">Source</label>
                <input id="game-source" value={game.source} onFocus={() => liveDraft.beginField('source')} onBlur={() => liveDraft.endField('source')} onChange={e => updateField('source', e.target.value)} placeholder="Optional — e.g. Seminar" />
              </div>
            </div>

            <div className="gf-field">
              <label htmlFor="game-starting-position">Starting position</label>
              <textarea id="game-starting-position" value={game.startingPosition} onFocus={() => liveDraft.beginField('startingPosition')} onBlur={() => liveDraft.endField('startingPosition')} onChange={e => updateField('startingPosition', e.target.value)} rows={2} required />
            </div>

            <div className="gf-section-bar">
              <div className="gf-section-heading">Players</div>
              <span className="gf-inline-hint">Every player needs a win condition. Task focus is optional.</span>
            </div>

            <div className="gf-players">
              {game.players.map((player, index) => {
                const extrasCount =
                  (player.constraints.some(item => item.trim()) ? 1 : 0)
                  + ((player.taskFocus ?? []).some(item => item.trim()) ? 1 : 0)
                return (
                  <div className="gf-player-card" key={index}>
                    <div className="gf-field gf-player-role-field">
                      <label htmlFor={`gf-player-role-${index}`}>Player {index + 1} role</label>
                      <input id={`gf-player-role-${index}`} value={player.role} onFocus={() => liveDraft.beginField(playerPath(index, 'role'))} onBlur={() => liveDraft.endField(playerPath(index, 'role'))} onChange={e => updateField(playerPath(index, 'role'), e.target.value)} placeholder={`Player ${index + 1}`} required />
                    </div>
                    <div className="gf-field">
                      <label htmlFor={`gf-task-objective-${index}`}>Task focus (optional)</label>
                      <textarea id={`gf-task-objective-${index}`} value={player.objective} onFocus={() => liveDraft.beginField(playerPath(index, 'objective'))} onBlur={() => liveDraft.endField(playerPath(index, 'objective'))} onChange={e => updatePlayerObjective(index, e.target.value)} placeholder="What the player should focus on to win. Leave it empty when the win condition says it all." rows={3} />
                    </div>
                    <div className="gf-field">
                      <label htmlFor={`gf-win-type-${index}`}>Win condition</label>
                      <select id={`gf-win-type-${index}`} value={getWinType(game, index) ?? ''} onChange={e => updateWinType(index, e.target.value as WinType)} required>
                        <option value="" disabled>Choose terminal or continuous</option>
                        {Object.entries(WIN_TYPE_LABELS).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
                      </select>
                    </div>
                    <div className="gf-field">
                      <label htmlFor={`gf-win-condition-${index}`}>{winLabel(getWinType(game, index))}</label>
                      <textarea id={`gf-win-condition-${index}`} value={player.winCondition === player.objective ? '' : player.winCondition} onFocus={() => liveDraft.beginField(playerPath(index, 'winCondition'))} onBlur={() => liveDraft.endField(playerPath(index, 'winCondition'))} onChange={e => updateField(playerPath(index, 'winCondition'), e.target.value)} rows={2} required />
                    </div>
                    <details className="gf-subdetails" open={Boolean(openPlayerExtras[index])} onToggle={event => {
                      const isOpen = event.currentTarget.open
                      setOpenPlayerExtras(prev => (prev[index] === isOpen ? prev : { ...prev, [index]: isOpen }))
                    }}>
                      <summary>
                        <span>Constraints</span>
                        {extrasCount > 0 && <span className="gf-drawer-count">{extrasCount}</span>}
                      </summary>
                      <div className="gf-subdetails-body">
                        <div className="gf-field">
                          <label htmlFor={`gf-player-constraints-${index}`}>Constraints (one per line)</label>
                          <textarea id={`gf-player-constraints-${index}`} value={player.constraints.join('\n')} onFocus={() => liveDraft.beginField(playerPath(index, 'constraints'))} onBlur={e => {
                            updateField(playerPath(index, 'constraints'), e.currentTarget.value.split('\n').map(constraint => constraint.trim()).filter(Boolean))
                            liveDraft.endField(playerPath(index, 'constraints'))
                          }} onChange={e => updateField(playerPath(index, 'constraints'), e.target.value.split('\n'))} placeholder="Rules or limits for this player …" rows={2} />
                        </div>
                        {(player.taskFocus ?? []).length > 0 && <div className="gf-field">
                          <label htmlFor={`gf-task-focus-${index}`}>More task focus (one per line)</label>
                          <textarea id={`gf-task-focus-${index}`} value={(player.taskFocus ?? []).join('\n')} onFocus={() => liveDraft.beginField(playerPath(index, 'taskFocus'))} onBlur={e => {
                            updateField(playerPath(index, 'taskFocus'), e.currentTarget.value.split('\n').map(focus => focus.trim()).filter(Boolean))
                            liveDraft.endField(playerPath(index, 'taskFocus'))
                          }} onChange={e => updateField(playerPath(index, 'taskFocus'), e.target.value.split('\n'))} rows={2} />
                        </div>}
                      </div>
                    </details>
                  </div>
                )
              })}
            </div>

            <div className="gf-drawers">
              <details className="gf-drawer" open={rulesOpen} onToggle={event => setRulesOpen(event.currentTarget.open)}>
                <summary>
                  <span>Constraints &amp; round rules</span>
                  {rulesFilledCount > 0 && <span className="gf-drawer-count">{rulesFilledCount}</span>}
                </summary>
                <div className="gf-drawer-body">
                  <div className="gf-field">
                    <label htmlFor="game-shared-constraints">Shared constraints (one sentence per line)</label>
                    <textarea id="game-shared-constraints" value={game.constraints.join('\n')} onFocus={() => liveDraft.beginField('constraints')} onBlur={e => {
                      updateField('constraints', e.currentTarget.value.split('\n').map(constraint => constraint.trim()).filter(Boolean))
                      liveDraft.endField('constraints')
                    }} onChange={e => updateField('constraints', e.target.value.split('\n'))} placeholder="Rules or limits that apply to both players …" rows={2} />
                  </div>
                  <div className="gf-row-2">
                    <div className="gf-field">
                      <label htmlFor="game-outcome">Win &amp; reset</label>
                      <textarea id="game-outcome" value={game.roundOutcome ?? ''} onFocus={() => liveDraft.beginField('roundOutcome')} onBlur={() => liveDraft.endField('roundOutcome')} onChange={e => updateField('roundOutcome', e.target.value)} placeholder="When does the round end or reset?" rows={2} />
                    </div>
                    <div className="gf-field">
                      <label htmlFor="game-shared-task-focus">Shared task focus (one option per line)</label>
                      <textarea id="game-shared-task-focus" value={(game.taskFocus ?? []).join('\n')} onFocus={() => liveDraft.beginField('taskFocus')} onBlur={event => { updateField('taskFocus', event.currentTarget.value.split('\n').map(value => value.trim()).filter(Boolean)); liveDraft.endField('taskFocus') }} onChange={event => updateField('taskFocus', event.target.value.split('\n'))} placeholder="Shared cues for both players …" rows={2} />
                    </div>
                  </div>
                </div>
              </details>

              <details className="gf-drawer" open={notesOpen} onToggle={event => setNotesOpen(event.currentTarget.open)}>
                <summary>
                  <span>Coaching notes &amp; metadata</span>
                  {notesFilledCount > 0 && <span className="gf-drawer-count">{notesFilledCount}</span>}
                </summary>
                <div className="gf-drawer-body">
                  <div className="gf-row-2">
                    <div className="gf-field">
                      <label htmlFor="game-rationale">Game rationale</label>
                      <textarea id="game-rationale" value={game.designRationale || ''} onFocus={() => liveDraft.beginField('designRationale')} onBlur={() => liveDraft.endField('designRationale')} onChange={e => updateField('designRationale', e.target.value)} placeholder="Why run this game?" rows={2} />
                    </div>
                    <div className="gf-field">
                      <label htmlFor="game-progression-notes">Progression &amp; scaling</label>
                      <textarea id="game-progression-notes" value={game.progressionNotes ?? ''} onFocus={() => liveDraft.beginField('progressionNotes')} onBlur={() => liveDraft.endField('progressionNotes')} onChange={e => updateField('progressionNotes', e.target.value)} placeholder="How to scale harder or easier …" rows={2} />
                    </div>
                  </div>
                  <div className="gf-field gf-subcategories">
                    <label htmlFor="game-existing-subcategory">Subcategories (optional)</label>
                    {manualSubcategories.length > 0 && (
                      <div className="gf-subcategory-tags" aria-label="Selected subcategories">
                        {manualSubcategories.map(value => (
                          <span key={value}>
                            {value}
                            <button type="button" aria-label={`Remove subcategory ${value}`} onClick={() => removeSubcategory(value)}>Remove</button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="gf-row-2 gf-subcategory-controls">
                      <select id="game-existing-subcategory" className="gf-existing-subcategory" value="" disabled={existingSubcategories.length === 0} onChange={event => addExistingSubcategory(event.target.value)}>
                        <option value="">{existingSubcategories.length > 0 ? 'Choose an existing subcategory…' : 'No other subcategories'}</option>
                        {existingSubcategories.map(value => <option key={value} value={value}>{value}</option>)}
                      </select>
                      <div className="gf-subcategory-entry">
                        <input id="game-subcategory" aria-label="New subcategory" value={subcategoryInput} onChange={e => setSubcategoryInput(e.target.value)} onKeyDown={event => {
                          if (event.key !== 'Enter' && event.key !== ',') return
                          event.preventDefault()
                          addSubcategory()
                        }} placeholder="New subcategory" />
                        <button type="button" onClick={addSubcategory} disabled={!subcategoryInput.trim()}>Add</button>
                      </div>
                    </div>
                  </div>
                  <div className="gf-field">
                    <label htmlFor="game-tags">Tags (comma separated)</label>
                    <input id="game-tags" value={game.tags.filter(tag => tag !== BEGINNER_FRIENDLY_TAG).join(', ')} onFocus={() => liveDraft.beginField('tags')} onBlur={() => liveDraft.endField('tags')} onChange={e => updateField('tags', setBeginnerFriendlyTag(e.target.value.split(',').map(tag => tag.trim()).filter(Boolean), isBeginnerFriendly(game)))} placeholder="Optional search keywords …" />
                  </div>
                </div>
              </details>
            </div>

            {formError && <p className="gf-error" role="alert">{formError}</p>}
          </div>

          <footer className="gf-actions gf-footer">
            <button type="button" className="btn gf-discard-btn" onClick={() => void discardDraft()}>Discard draft</button>
            <div className="gf-footer-primary">
              <button type="button" className="btn btn-secondary" onClick={() => void handleClose()}>Close</button>
              <button type="submit" className="btn btn-primary">Publish game</button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  )
}
