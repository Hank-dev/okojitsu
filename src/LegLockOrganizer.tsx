import { useMemo, useState } from 'react'
import GameDetailDialog from './GameDetailDialog'
import { organizeSharedLegLocks } from './gameApi'
import { getGameSubcategories } from './gameSubcategories'
import { gameMatchesSearch } from './library'
import {
  LEG_LOCKS, LEG_LOCK_STARTS, getLegLockStart, legLockGroupLabel, legLockMembership,
  savedLegLockGroup, suggestLegLockGroup, validLegLockGroupName,
  type LegLockGroup, type LegLockMove,
} from './legLockTaxonomy'
import type { Game } from './types'

type Destination = LegLockGroup & { id: string; objectiveId: string; previousLabels: string[] }
type PreviewRow = { move: LegLockMove; title: string; before: string }

const unsorted = 'Needs review'
const groupId = (group: LegLockGroup) => JSON.stringify([group.objective, group.subcategory])

function initialDestinations(games: Game[]) {
  const destinations = new Map<string, Destination>()
  for (const game of games) {
    if (game.category !== LEG_LOCKS) continue
    for (const group of [savedLegLockGroup(game), suggestLegLockGroup(game)]) {
      if (!group) continue
      const id = groupId(group)
      destinations.set(id, { ...group, id, objectiveId: group.objective, previousLabels: [] })
    }
  }
  return [...destinations.values()]
}

export default function LegLockOrganizer({ games, onClose, onChanged }: {
  games: Game[]
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const entries = useMemo(() => games.filter(game => game.category === LEG_LOCKS)
    .map(game => ({ game, current: savedLegLockGroup(game), suggestion: suggestLegLockGroup(game), start: getLegLockStart(game) }))
    .sort((a, b) => a.game.title.localeCompare(b.game.title)), [games])
  const [destinations, setDestinations] = useState(() => initialDestinations(games))
  const [assignments, setAssignments] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [query, setQuery] = useState('')
  const [objective, setObjective] = useState('')
  const [start, setStart] = useState('')
  const [destination, setDestination] = useState('')
  const [objectiveName, setObjectiveName] = useState('')
  const [subcategoryName, setSubcategoryName] = useState('')
  const [preview, setPreview] = useState<PreviewRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const destinationsById = new Map(destinations.map(group => [group.id, group]))
  const destinationsByLabel = new Map(destinations.map(group => [groupId(group), group]))
  const destinationsByPreviousLabel = new Map(destinations.flatMap(group =>
    group.previousLabels.map(label => [label, group] as const)))
  const stagedDestination = (game: Game, current: LegLockGroup | null) => {
    const explicit = assignments[game.id]
    if (explicit) return destinationsById.get(explicit)
    if (current) return destinationsByLabel.get(groupId(current)) ?? destinationsByPreviousLabel.get(groupId(current))
  }
  const target = destinationsById.get(destination)
  const objectives = new Map<string, number>()
  for (const entry of entries) {
    const label = entry.suggestion?.objective ?? unsorted
    objectives.set(label, (objectives.get(label) ?? 0) + 1)
  }
  const shown = entries.filter(({ game, suggestion, start: gameStart }) =>
    (!objective || (suggestion?.objective ?? unsorted) === objective) &&
    (!start || start === gameStart) &&
    gameMatchesSearch(game, query))
  const allShownSelected = shown.length > 0 && shown.every(({ game }) => selected.has(game.id))
  const rows = entries.flatMap(({ game, current }): PreviewRow[] => {
    const desired = stagedDestination(game, current)
    if (!desired || (current && groupId(current) === groupId(desired))) return []
    return [{
      title: game.title,
      before: getGameSubcategories(game).join(', ') || 'No subcategory',
      move: { id: game.id, from: legLockMembership(game), to: { objective: desired.objective, subcategory: desired.subcategory } },
    }]
  })

  const pickDestination = (id: string) => {
    const next = destinationsById.get(id)
    setDestination(id)
    setObjectiveName(next?.objective ?? '')
    setSubcategoryName(next?.subcategory ?? '')
    setError('')
  }

  const applyNames = (rename: boolean) => {
    setError('')
    const names = { objective: objectiveName.trim(), subcategory: subcategoryName.trim() }
    if (!validLegLockGroupName(names.objective) || !validLegLockGroupName(names.subcategory)) {
      setError('Enter two names of up to 80 characters. Use names other than “All” or a series label, and omit ›.')
      return
    }
    const matches = (left: string, right: string) => left.toLowerCase() === right.toLowerCase()
    const existingObjective = destinations.find(group => matches(group.objective, names.objective))
    if (rename && target && existingObjective && existingObjective.objectiveId !== target.objectiveId) {
      setError('That objective already exists. Choose one of its subcategories to move games there.')
      return
    }
    const conflict = destinations.some(group => group.id !== (rename ? target?.id : undefined)
      && (matches(group.objective, names.objective) || rename && group.objectiveId === target?.objectiveId)
      && matches(group.subcategory, names.subcategory))
    if (conflict) {
      setError('That subcategory already exists under this objective.')
      return
    }
    if (rename && target) {
      setDestinations(current => current.map(group => group.objectiveId === target.objectiveId
        ? { ...group, objective: names.objective, subcategory: group.id === target.id ? names.subcategory : group.subcategory,
            previousLabels: [...group.previousLabels, groupId(group)] }
        : group))
      return
    }
    const next = {
      ...names,
      objective: existingObjective?.objective ?? names.objective,
      id: crypto.randomUUID(),
      objectiveId: existingObjective?.objectiveId ?? crypto.randomUUID(),
      previousLabels: [],
    }
    setDestinations(current => [...current, next])
    setDestination(next.id)
    setObjectiveName(next.objective)
  }

  const stageSuggestions = (scope: typeof entries) => {
    const next = scope.flatMap(({ game, current, suggestion }) => !current && suggestion && destinationsById.has(groupId(suggestion))
      ? [[game.id, groupId(suggestion)] as const] : [])
    setAssignments(previous => ({ ...Object.fromEntries(next), ...previous }))
  }

  const toggle = (id: string) => {
    setSelected(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleShown = () => {
    setSelected(current => {
      const next = new Set(current)
      for (const { game } of shown) {
        if (allShownSelected) next.delete(game.id)
        else next.add(game.id)
      }
      return next
    })
  }

  const save = async (confirmed: PreviewRow[]) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { updated } = await organizeSharedLegLocks(confirmed.map(row => row.move))
      await onChanged()
      setNotice(`Saved ${updated} ${updated === 1 ? 'game' : 'games'}.`)
      setPreview(null)
      setAssignments({})
      setSelected(new Set())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save the batch.')
    } finally {
      setBusy(false)
    }
  }

  return <GameDetailDialog title="Organize Leg Locks" onClose={() => { if (!busy) onClose() }}>
    <section className="leg-lock-organizer">
      <header className="taxonomy-header">
        <div><h2>{preview ? 'Preview Leg Locks changes' : 'Organize Leg Locks'}</h2>
          <p>{preview ? `${preview.length} ${preview.length === 1 ? 'game' : 'games'} to move` : `${entries.length} games in the library`}</p></div>
        <button type="button" className="detail-close-btn" onClick={onClose} disabled={busy}>Close</button>
      </header>
      {preview ? <div className="leg-lock-organizer-body">
        <ul className="leg-lock-review">
          {preview.map(({ move, title, before }) => <li key={move.id}>
            <strong>{title}</strong>
            <span><b>From</b> {before}</span>
            <span><b>To</b> {legLockGroupLabel(move.to)}</span>
          </li>)}
        </ul>
        {error && <p role="alert">{error}</p>}
        <footer className="leg-lock-organizer-actions">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setPreview(null); setError(''); void onChanged() }}>Back to editing</button>
          <button type="button" className="btn btn-primary" disabled={busy || preview.length > 500} onClick={() => void save(preview)}>{busy ? 'Saving…' : 'Save changes'}</button>
        </footer>
      </div> : <div className="leg-lock-organizer-body">
        {notice && <p role="status">{notice}</p>}
        <div className="leg-lock-organizer-fields">
          <label>Find games<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Title or starting position" /></label>
          <label>Suggested objective<select value={objective} onChange={event => setObjective(event.target.value)}>
            <option value="">All suggestions</option>
            {[...objectives].sort(([a], [b]) => a.localeCompare(b)).map(([label, count]) => <option key={label} value={label}>{label} ({count})</option>)}
          </select></label>
          <label>Starting position<select value={start} onChange={event => setStart(event.target.value)}>
            <option value="">Any starting position</option>
            {LEG_LOCK_STARTS.filter(label => entries.some(entry => entry.start === label)).map(label => <option key={label}>{label}</option>)}
          </select></label>
        </div>
        <div className="leg-lock-organizer-actions">
          <button type="button" className="btn btn-secondary" onClick={toggleShown} disabled={!shown.length}>{allShownSelected ? 'Deselect shown' : 'Select shown'}</button>
          <button type="button" className="btn btn-secondary" onClick={() => stageSuggestions(shown)} disabled={!shown.some(entry => entry.suggestion && !entry.current && !assignments[entry.game.id])}>Stage shown suggestions</button>
          <span aria-live="polite">{shown.length} shown · {selected.size} selected</span>
          {selected.size > 0 && <button type="button" className="btn btn-secondary" onClick={() => setSelected(new Set())}>Clear selection</button>}
        </div>
        <ul className="leg-lock-review leg-lock-game-list" aria-label="Leg Locks games">
          {shown.map(({ game, current, suggestion, start: gameStart }) => {
            const staged = stagedDestination(game, current)
            const changed = staged && (!current || groupId(staged) !== groupId(current))
            return <li key={game.id}>
              <label className="leg-lock-game-select">
                <input type="checkbox" checked={selected.has(game.id)} onChange={() => toggle(game.id)} />
                <strong>{game.title}</strong>
              </label>
              <span>{gameStart}</span>
              <span><b>Suggested</b> {suggestion ? legLockGroupLabel(suggestion) : unsorted}</span>
              {changed ? <span className="leg-lock-staged"><b>Staged</b> {legLockGroupLabel(staged)}</span>
                : <span><b>Current</b> {getGameSubcategories(game).join(', ') || 'No subcategory'}</span>}
              <details><summary>Read game objectives</summary>
                <p>{game.startingPosition}</p>
                {game.players.map((player, index) => <p key={index}><b>{player.role}</b> {player.objective} {player.winCondition && <em>{player.winCondition}</em>}</p>)}
                {[...game.constraints, ...game.players.flatMap(player => player.constraints)].map((constraint, index) => <p key={index}>{constraint}</p>)}
              </details>
            </li>
          })}
        </ul>
        {!shown.length && <p>No matching games.</p>}
        <fieldset className="leg-lock-destination">
          <legend>Objective groups and subcategories</legend>
          <div className="leg-lock-organizer-fields">
            <label>Destination<select value={destination} onChange={event => pickDestination(event.target.value)}>
              <option value="">Choose a group or add one below</option>
              {[...new Set(destinations.map(group => group.objective))].sort().map(name => <optgroup key={name} label={name}>
                {destinations.filter(group => group.objective === name).sort((a, b) => a.subcategory.localeCompare(b.subcategory))
                  .map(group => <option key={group.id} value={group.id}>{group.subcategory}</option>)}
              </optgroup>)}
            </select></label>
            <label>Objective group name<input value={objectiveName} onChange={event => setObjectiveName(event.target.value)} maxLength={80} /></label>
            <label>Subcategory name<input value={subcategoryName} onChange={event => setSubcategoryName(event.target.value)} maxLength={80} /></label>
          </div>
          <div className="leg-lock-organizer-actions">
            <button type="button" className="btn btn-secondary" disabled={!objectiveName.trim() || !subcategoryName.trim()} onClick={() => applyNames(false)}>Add destination</button>
            <button type="button" className="btn btn-secondary" disabled={!target || target.objective === objectiveName.trim() && target.subcategory === subcategoryName.trim()} onClick={() => applyNames(true)}>Apply name edits</button>
            <button type="button" className="btn btn-secondary" disabled={!target || !selected.size} onClick={() => {
              setAssignments(current => ({ ...current, ...Object.fromEntries([...selected].map(id => [id, destination])) }))
              setSelected(new Set())
              setNotice('')
            }}>Stage move for selected</button>
            <button type="button" className="btn btn-secondary" disabled={!selected.size} onClick={() => {
              setAssignments(current => Object.fromEntries(Object.entries(current).filter(([id]) => !selected.has(id))))
              setSelected(new Set())
            }}>Unstage selected moves</button>
          </div>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {rows.length > 500 && <p role="alert">Review and save up to 500 moves at a time.</p>}
        <footer className="leg-lock-organizer-actions">
          <span aria-live="polite">{rows.length} changes staged</span>
          <button type="button" className="btn btn-primary" disabled={!rows.length || rows.length > 500} onClick={() => { setError(''); setPreview(rows) }}>Preview changes</button>
        </footer>
      </div>}
    </section>
  </GameDetailDialog>
}
