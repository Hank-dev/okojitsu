import { useEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
import type { CategoryMetaMap, Game } from './types'
import { LEVEL_META } from './types'
import { gameDrafts } from './api'
import { useLiveDraft, type LiveDraftModel } from './useLiveDraft'
import { applyGameDraftPatches, isEmptyGameDraft, mergeRemoteDraft, type GameDraft, type GameDraftPatch, type GameDraftPatchPath } from './sharedGameDrafts'
import { getManualGameSubcategories, isTaxonomySubcategory } from './gameSubcategories'
import { getIncompleteGameFields } from './sharedGames'
import { objectiveOptionsByCategory } from './gameObjectives'
import type { RegisterDraftExitGuard } from './draftNavigation'

const CATEGORY_CREATE_VALUE = '__create-category__'

const GAME_DRAFT_MODEL: LiveDraftModel<GameDraft, GameDraftPatchPath, GameDraftPatch, Game> = {
  ...gameDrafts, apply: applyGameDraftPatches, mergeRemote: mergeRemoteDraft,
}

export default function GameForm({ draft, games, onClose, onTerminal, categoryMeta, registerExitGuard }: { draft: GameDraft; games: Game[]; onClose: () => void; onTerminal: (state: 'published' | 'discarded', game: Game | null) => void | Promise<void>; categoryMeta: CategoryMetaMap; registerExitGuard: RegisterDraftExitGuard }) {
  const [isCreatingCategory, setIsCreatingCategory] = useState(draft.pendingCategory !== null)
  const [subcategoryInput, setSubcategoryInput] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [formError, setFormError] = useState('')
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

  const updateField = (path: GameDraftPatchPath, value: GameDraftPatch['value']) => {
    liveDraft.update({ path, value })
  }

  const manualSubcategories = getManualGameSubcategories(liveDraft.draft.game)
  const existingSubcategories = useMemo(() => {
    if (isCreatingCategory) return []
    const selected = new Set(manualSubcategories)
    return Array.from(new Set([
      ...(categoryMeta[liveDraft.draft.game.category]?.subcategories ?? []),
      ...(objectiveOptionsByCategory.get(liveDraft.draft.game.category) ?? []),
      ...games
      .filter(game => game.category === liveDraft.draft.game.category)
      .flatMap(getManualGameSubcategories),
    ]))
      .filter(value => isTaxonomySubcategory(value) && !selected.has(value))
      .sort((left, right) => left.localeCompare(right))
  }, [games, isCreatingCategory, liveDraft.draft.game.category, manualSubcategories, categoryMeta])
  const addExistingSubcategory = (value: string) => {
    if (!value) return
    updateField('subcategories', Array.from(new Set([...manualSubcategories, value])))
    if (liveDraft.draft.game.subcategory) updateField('subcategory', '')
  }
  const addSubcategory = () => {
    const value = subcategoryInput.trim()
    if (!value) return
    const next = Array.from(new Set([...manualSubcategories, value]))
    updateField('subcategories', next)
    if (liveDraft.draft.game.subcategory) updateField('subcategory', '')
    setSubcategoryInput('')
  }
  const removeSubcategory = (value: string) => {
    updateField('subcategories', manualSubcategories.filter(subcategory => subcategory !== value))
    if (liveDraft.draft.game.subcategory) updateField('subcategory', '')
  }

  const updatePlayerObjective = (index: number, value: string) => {
    updateField(playerPath(index, 'objective'), value)
    updateField(playerPath(index, 'winCondition'), value)
  }

  const playerPath = (index: number, field: 'role' | 'objective' | 'winCondition' | 'constraints' | 'taskFocus'): GameDraftPatchPath => {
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
    if (!liveDraft.draft.game.title.trim()) return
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
      const incompleteFields = getIncompleteGameFields(liveDraft.draft.game)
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

  return (
    <div className="modal-overlay" onPointerDown={closeFromBackdrop}>
      <div className="modal game-form-modal" role="dialog" aria-modal="true" aria-labelledby="game-form-title" onClick={e => e.stopPropagation()}>
        <div className="game-form-header">
          <div>
            <h2 id="game-form-title">Live draft</h2>
            <span className="live-draft-mode">{liveDraft.draft.publishMode === 'replace' ? 'Edit game' : 'New game'}</span>
          </div>
          <button className="modal-close live-draft-close" type="button" onClick={() => void handleClose()} aria-label="Close live draft">✕</button>
        </div>
        <div className={`live-draft-status live-draft-form-status ${liveDraft.status}`} role="status" aria-live="polite">
          <span className="live-draft-status-dot" aria-hidden="true" />
          {liveDraft.status === 'saving' ? 'Saving…' : liveDraft.status === 'error' ? 'Unable to save' : 'Saved'}
        </div>
        {liveDraft.status === 'error' && (
          <div className="live-draft-error" role="alert">
            <span>{liveDraft.error?.message || 'Unable to save this live draft.'}</span>
            <button className="live-draft-action" type="button" onClick={() => void liveDraft.retry()}>Retry</button>
            <button className="live-draft-action" type="button" onClick={onClose}>Close without saving</button>
          </div>
        )}
        <form onSubmit={submit}>
          <div className="gf-row-2">
            <div className="gf-field"><label htmlFor="game-title">Title</label><input id="game-title" autoFocus value={liveDraft.draft.game.title} onFocus={() => liveDraft.beginField('title')} onBlur={() => liveDraft.endField('title')} onChange={e => updateField('title', e.target.value)} placeholder="Game name" required /></div>
            <div className="gf-field"><label htmlFor="game-category">Category</label><select id="game-category" value={isCreatingCategory ? CATEGORY_CREATE_VALUE : liveDraft.draft.game.category} onFocus={() => liveDraft.beginField('category')} onBlur={() => liveDraft.endField('category')} onChange={e => {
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
              {Object.entries(categoryMeta).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
              <option value={CATEGORY_CREATE_VALUE}>＋ Create new category…</option>
            </select></div>
          </div>
          <div className="gf-field gf-subcategories">
            <label htmlFor="game-existing-subcategory">Subcategories (optional)</label>
            {manualSubcategories.length > 0 && <div className="gf-subcategory-tags" aria-label="Selected subcategories">{manualSubcategories.map(value => <span key={value}>{value}<button type="button" aria-label={`Remove subcategory ${value}`} onClick={() => removeSubcategory(value)}>Remove</button></span>)}</div>}
            <select id="game-existing-subcategory" className="gf-existing-subcategory" value="" disabled={existingSubcategories.length === 0} onChange={event => addExistingSubcategory(event.target.value)}>
              <option value="">{existingSubcategories.length > 0 ? 'Choose an existing subcategory…' : 'No other subcategories in this category'}</option>
              {existingSubcategories.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
            <div className="gf-subcategory-entry"><input id="game-subcategory" aria-label="New subcategory" value={subcategoryInput} onChange={e => setSubcategoryInput(e.target.value)} onKeyDown={event => {
              if (event.key !== 'Enter' && event.key !== ',') return
              event.preventDefault()
              addSubcategory()
            }} placeholder="Create a new subcategory" /><button type="button" onClick={addSubcategory} disabled={!subcategoryInput.trim()}>Add new</button></div>
            <p className="gf-help">Choose an existing subcategory or create a new one. Remove deletes a selected subcategory from this game when you publish.</p>
            {liveDraft.draft.game.progression && <p className="gf-series-membership">Ordered series: <strong>{liveDraft.draft.game.progression.chainLabel}</strong>. Browse it in Series view.</p>}
          </div>
          {isCreatingCategory && <div className="gf-new-category">
            <div className="gf-section-heading">Create new category</div>
            <div className="gf-row-2">
              <div className="gf-field"><label htmlFor="new-category-name">Category name</label><input id="new-category-name" autoFocus value={liveDraft.draft.pendingCategory?.label || ''} onFocus={() => beginPendingCategoryField('pendingCategory.label')} onBlur={() => endPendingCategoryField('pendingCategory.label')} onChange={e => { updateField('pendingCategory.label', e.target.value); setCategoryError('') }} placeholder="e.g. Turtle" required /></div>
              <div className="gf-field"><label htmlFor="new-category-emoji">Emoji</label><input id="new-category-emoji" value={liveDraft.draft.pendingCategory?.emoji || ''} onFocus={() => beginPendingCategoryField('pendingCategory.emoji')} onBlur={() => endPendingCategoryField('pendingCategory.emoji')} onChange={e => { updateField('pendingCategory.emoji', e.target.value); setCategoryError('') }} placeholder="e.g. 🐢" required /></div>
            </div>
            {categoryError && <p className="gf-error" role="alert">{categoryError}</p>}
          </div>}
          <div className="gf-row-3">
            <div className="gf-field"><label htmlFor="game-level">Level</label><select id="game-level" value={liveDraft.draft.game.level} onFocus={() => liveDraft.beginField('level')} onBlur={() => liveDraft.endField('level')} onChange={e => updateField('level', e.target.value)}>
              {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
            </select></div>
            <div className="gf-field"><label htmlFor="game-type">Type</label><select id="game-type" value={liveDraft.draft.game.type} onFocus={() => liveDraft.beginField('type')} onBlur={() => liveDraft.endField('type')} onChange={e => updateField('type', e.target.value)}>
              <option value="continuous">Continuous</option><option value="terminal">Terminal</option><option value="mixed">Mixed</option>
            </select></div>
            <div className="gf-field"><label htmlFor="game-source">Source</label><input id="game-source" value={liveDraft.draft.game.source} onFocus={() => liveDraft.beginField('source')} onBlur={() => liveDraft.endField('source')} onChange={e => updateField('source', e.target.value)} placeholder="e.g. Seminar" /></div>
          </div>
          <div className="gf-field"><label htmlFor="game-starting-position">Starting Position</label><textarea id="game-starting-position" value={liveDraft.draft.game.startingPosition} onFocus={() => liveDraft.beginField('startingPosition')} onBlur={() => liveDraft.endField('startingPosition')} onChange={e => updateField('startingPosition', e.target.value)} rows={2} required /></div>
          <div className="gf-field"><label htmlFor="game-shared-constraints">Shared constraints (one sentence per line)</label><textarea id="game-shared-constraints" value={liveDraft.draft.game.constraints.join('\n')} onFocus={() => liveDraft.beginField('constraints')} onBlur={e => {
            updateField('constraints', e.currentTarget.value.split('\n').map(constraint => constraint.trim()).filter(Boolean))
            liveDraft.endField('constraints')
          }} onChange={e => updateField('constraints', e.target.value.split('\n'))} placeholder="Rules or limits that apply to every player …" rows={3} /></div>
          <div className="gf-section-heading">Player tasks</div>
          <div className="gf-field"><label htmlFor="game-shared-task-focus">Shared task focus (one option per line)</label><textarea id="game-shared-task-focus" value={(liveDraft.draft.game.taskFocus ?? []).join('\n')} onFocus={() => liveDraft.beginField('taskFocus')} onBlur={event => { updateField('taskFocus', event.currentTarget.value.split('\n').map(value => value.trim()).filter(Boolean)); liveDraft.endField('taskFocus') }} onChange={event => updateField('taskFocus', event.target.value.split('\n'))} rows={2} /></div>
          <p className="gf-help">Every player needs one Task objective. Constraints and Task focus are optional.</p>
          <div className="gf-players">
            {liveDraft.draft.game.players.map((_player, index) => (
              <div className="gf-player-card" key={index}>
                <div className="gf-player-heading">
                  <h3>{liveDraft.draft.game.players[index].role || 'Player ' + (index + 1)}</h3>
                </div>
                <div className="gf-field"><label htmlFor={`gf-player-role-${index}`}>Player label</label><input id={`gf-player-role-${index}`} value={liveDraft.draft.game.players[index].role} onFocus={() => liveDraft.beginField(playerPath(index, 'role'))} onBlur={() => liveDraft.endField(playerPath(index, 'role'))} onChange={e => updateField(playerPath(index, 'role'), e.target.value)} placeholder={`Player ${index + 1}`} required /></div>
                <div className="gf-field"><label htmlFor={`gf-task-objective-${index}`}>Task objective</label><textarea id={`gf-task-objective-${index}`} value={liveDraft.draft.game.players[index].objective} onFocus={() => liveDraft.beginField(playerPath(index, 'objective'))} onBlur={() => liveDraft.endField(playerPath(index, 'objective'))} onChange={e => updatePlayerObjective(index, e.target.value)} placeholder="What must this player accomplish?" rows={3} required /></div>
                <div className="gf-field"><label htmlFor={`gf-player-constraints-${index}`}>Constraints (one sentence per line)</label><textarea id={`gf-player-constraints-${index}`} value={liveDraft.draft.game.players[index].constraints.join('\n')} onFocus={() => liveDraft.beginField(playerPath(index, 'constraints'))} onBlur={e => {
                  updateField(playerPath(index, 'constraints'), e.currentTarget.value.split('\n').map(constraint => constraint.trim()).filter(Boolean))
                  liveDraft.endField(playerPath(index, 'constraints'))
                }} onChange={e => updateField(playerPath(index, 'constraints'), e.target.value.split('\n'))} placeholder="Write a complete rule or limit on each line …" rows={3} /></div>
                <div className="gf-field"><label htmlFor={`gf-task-focus-${index}`}>Task focus (one option per line)</label><textarea id={`gf-task-focus-${index}`} value={(liveDraft.draft.game.players[index].taskFocus ?? []).join('\n')} onFocus={() => liveDraft.beginField(playerPath(index, 'taskFocus'))} onBlur={e => {
                  updateField(playerPath(index, 'taskFocus'), e.currentTarget.value.split('\n').map(focus => focus.trim()).filter(Boolean))
                  liveDraft.endField(playerPath(index, 'taskFocus'))
                }} onChange={e => updateField(playerPath(index, 'taskFocus'), e.target.value.split('\n'))} placeholder="Add optional cues or areas to emphasize …" rows={3} /></div>
              </div>
            ))}
          </div>
          <div className="gf-field"><label htmlFor="game-rationale">Game rationale (optional)</label><textarea id="game-rationale" value={liveDraft.draft.game.designRationale || ''} onFocus={() => liveDraft.beginField('designRationale')} onBlur={() => liveDraft.endField('designRationale')} onChange={e => updateField('designRationale', e.target.value)} rows={2} /></div>
          <div className="gf-field"><label htmlFor="game-outcome">Win &amp; reset</label><textarea id="game-outcome" value={liveDraft.draft.game.roundOutcome ?? ''} onFocus={() => liveDraft.beginField('roundOutcome')} onBlur={() => liveDraft.endField('roundOutcome')} onChange={e => updateField('roundOutcome', e.target.value)} rows={3} /></div>
          <div className="gf-field"><label htmlFor="game-progression-notes">Progression &amp; scaling</label><textarea id="game-progression-notes" value={liveDraft.draft.game.progressionNotes ?? ''} onFocus={() => liveDraft.beginField('progressionNotes')} onBlur={() => liveDraft.endField('progressionNotes')} onChange={e => updateField('progressionNotes', e.target.value)} rows={3} /></div>
          <div className="gf-field"><label htmlFor="game-tags">Tags (comma separated)</label><input id="game-tags" value={liveDraft.draft.game.tags.join(', ')} onFocus={() => liveDraft.beginField('tags')} onBlur={() => liveDraft.endField('tags')} onChange={e => updateField('tags', e.target.value.split(',').map(tag => tag.trim()).filter(Boolean))} /></div>
          {formError && <p className="gf-error" role="alert">{formError}</p>}
          <div className="gf-actions">
            <button type="button" className="btn btn-secondary" onClick={() => void handleClose()}>Close</button>
            <button type="button" className="btn btn-danger" onClick={() => void discardDraft()}>Discard draft</button>
            <button type="submit" className="btn btn-primary">Publish game</button>
          </div>
        </form>
      </div>
    </div>
  )
}
