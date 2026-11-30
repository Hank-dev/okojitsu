import { useEffect, useMemo, useState } from 'react'
import {
  FINDER_POSITIONS, filterFamily, hasDefaultGame, levelRank, levelSpan, mainStart,
  type FinderFamily, type FinderIndex, type FinderPositionId, type FinderProblem, type FinderSide,
} from './gameFinder'
import type { Game, PlayerRole } from './types'
import { LEVEL_META } from './types'

const STORAGE_KEY = 'okojitsu:finder'
const LEVEL_SHORT: Record<string, string> = { beginner: 'Beg', intermediate: 'Int', advanced: 'Adv', 'all-levels': 'All' }

type Saved = { position: FinderPositionId | null; problem: string | null }

function readSaved(storageKey: string | null): Saved {
  if (!storageKey) return { position: null, problem: null }
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null') as Saved | null
    if (saved && (saved.position === null || FINDER_POSITIONS.some(position => position.id === saved.position))) return saved
  } catch { /* storage unavailable */ }
  return { position: null, problem: null }
}

function writeSaved(storageKey: string | null, saved: Saved) {
  if (!storageKey) return
  try { window.localStorage.setItem(storageKey, JSON.stringify(saved)) } catch { /* storage unavailable */ }
}

/** "Bottom player / Guard player" → "Guard player"; "Top player / Player 1" → "Top player". */
function roleName(role: string) {
  const parts = role.split('/').map(part => part.trim()).filter(part => part && !/^player\s*\d+$/i.test(part))
  return parts[parts.length - 1] || role
}

const noWin = /\b(?:no (?:terminal )?win|continuous|survival|maintenance only|same as)\b/i

/** What the player is trying to do: the win condition, or the task when the round has no win for them. */
function goal(player: PlayerRole) {
  const win = (player.winCondition ?? '').trim()
  const task = (player.objective ?? '').trim()
  return win && !(noWin.test(win) && task && !noWin.test(task)) ? win : task || win
}

const sideRole: Partial<Record<FinderSide, RegExp>> = {
  bottom: /\b(?:bottom|guard player|defend\w*|escap\w*|turtle|seated|supine)\b/i,
  defend: /\b(?:defend\w*|bottom|escap\w*)\b/i,
  top: /\b(?:top|passer|pinner|attack\w*|rider)\b/i,
  attack: /\b(?:attack\w*|top|shooter)\b/i,
}

/** Lists the player whose problem was chosen first. */
function playersFor(game: Game, side: FinderSide) {
  const role = sideRole[side]
  if (!role) return game.players
  return [...game.players].sort((a, b) => Number(role.test(b.role)) - Number(role.test(a.role)))
}

function versionNote(game: Game, side: FinderSide) {
  const player = playersFor(game, side)[0]
  return player ? goal(player) : game.roundOutcome ?? ''
}

/** " (easier and harder)", " (harder)", " (easier)" or nothing, from the levels around the default game. */
function spread(family: FinderFamily, pick: Game) {
  const rank = levelRank(pick.level)
  const easier = family.versions.some(version => levelRank(version.game.level) < rank)
  const harder = family.versions.some(version => levelRank(version.game.level) > rank)
  return easier && harder ? ' (easier and harder)' : harder ? ' (harder)' : easier ? ' (easier)' : ''
}

function LevelTag({ level }: { level: string }) {
  return <span className="finder-level" style={{ '--finder-level': LEVEL_META[level]?.color ?? 'var(--text-muted)' } as React.CSSProperties}>{LEVEL_SHORT[level] ?? level}</span>
}

export default function GameFinder({ index, matchingIds, searching, usageCounts, onOpen, onAdd, addedIds, storageKey = STORAGE_KEY, resultsId = 'finder-results' }: {
  index: FinderIndex
  matchingIds: ReadonlySet<string>
  searching: boolean
  usageCounts: Readonly<Record<string, number>>
  onOpen: (game: Game, family: FinderFamily, trigger: HTMLElement) => void
  onAdd?: (game: Game) => void
  addedIds?: ReadonlySet<string>
  storageKey?: string | null
  resultsId?: string
}) {
  const [saved] = useState(() => readSaved(storageKey))
  const [position, setPosition] = useState<FinderPositionId | null>(saved.position)
  const [problemKey, setProblemKey] = useState<string | null>(saved.problem)
  const [start, setStart] = useState('all')
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => writeSaved(storageKey, { position, problem: problemKey }), [storageKey, position, problemKey])

  const visibleProblems = useMemo(() => {
    const result = new Map<FinderPositionId, FinderProblem[]>()
    for (const [id, problems] of index.problems) {
      result.set(id, problems.flatMap(problem => {
        const families = problem.families.flatMap(family => filterFamily(family, (game) => matchingIds.has(game.id)) ?? [])
        return families.length ? [{ ...problem, families }] : []
      }))
    }
    return result
  }, [index, matchingIds])

  const positionMeta = FINDER_POSITIONS.find(item => item.id === position) ?? null
  const problems = position ? visibleProblems.get(position) ?? [] : []
  const problem = problems.find(item => item.key === problemKey) ?? null

  const startOptions = useMemo(() => {
    if (!problem) return []
    const counts = new Map<string, number>()
    for (const family of problem.families) for (const version of family.versions) {
      for (const label of version.starts) counts.set(label, (counts.get(label) ?? 0) + 1)
    }
    return [...counts].sort((a, b) => b[1] - a[1])
  }, [problem])
  // A start that the search no longer offers falls back to any start.
  const activeStart = startOptions.some(([label]) => label === start) ? start : 'all'

  const choosePosition = (id: FinderPositionId | null) => {
    setPosition(id)
    setProblemKey(null)
    setStart('all')
  }
  const chooseProblem = (key: string | null) => {
    setProblemKey(key)
    setStart('all')
    if (key) window.requestAnimationFrame(() => document.getElementById(resultsId)?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  const toggle = (key: string) => setExpanded(current => {
    const next = new Set(current)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })

  const renderAddButton = (game: Game) => {
    if (!onAdd) return null
    const added = addedIds?.has(game.id) ?? false
    return (
      <button
        type="button"
        className={added ? 'builder-add-btn finder-add-btn is-added' : 'builder-add-btn finder-add-btn'}
        disabled={added}
        aria-label={added ? `${game.title} is in this session` : `Add ${game.title}`}
        onClick={() => onAdd(game)}
      >
        {added ? 'Added' : '+ Add'}
      </button>
    )
  }

  const renderVersions = (family: FinderFamily, excludeId?: string) => {
    const versions = excludeId ? family.versions.filter(version => version.game.id !== excludeId) : family.versions
    const mixedStarts = new Set(family.versions.map(version => mainStart(version.starts))).size > 1
    return <ol className="finder-ladder">
      {versions.map(version => {
        const used = usageCounts[version.game.id] ?? 0
        return (
          <li key={version.game.id} className={onAdd ? 'finder-ladder-row' : undefined}>
            <button type="button" className="finder-ladder-open" onClick={event => onOpen(version.game, family, event.currentTarget)}>
              <LevelTag level={version.game.level} />
              <span className="finder-ladder-title">{version.game.title}</span>
              <span className="finder-ladder-note">{versionNote(version.game, family.side)}</span>
              <span className="finder-ladder-meta">
                {!excludeId && version.game.id === family.representative && hasDefaultGame(family) && <span className="finder-default">default</span>}
                {mixedStarts && mainStart(version.starts) && <span>{mainStart(version.starts)}</span>}
                {used > 0 && <span className="finder-used">used {used}×</span>}
              </span>
            </button>
            {renderAddButton(version.game)}
          </li>
        )
      })}
    </ol>
  }

  // Close variants lead with one default game; different games are listed side by side.
  const renderFamily = (family: FinderFamily) => {
    const choice = family.versions.length > 1 && !hasDefaultGame(family)
    const pick = family.versions.find(version => version.game.id === family.representative)?.game ?? family.versions[0].game
    const [low, high] = levelSpan(family)
    const open = expanded.has(family.key)
    const others = family.versions.length - 1
    const used = usageCounts[pick.id] ?? 0
    const pickButton = (
      <button type="button" className="finder-pick" onClick={event => onOpen(pick, family, event.currentTarget)}>
        {others > 0 && <span className="finder-pick-label">Run this one</span>}
        <span className="finder-pick-title">{pick.title}</span>
        <LevelTag level={pick.level} />
        {used > 0 && <span className="finder-used">used {used}×</span>}
        <span className="finder-pick-open" aria-hidden="true">Open →</span>
      </button>
    )
    return (
      <article className="finder-family" key={family.key}>
        <header className="finder-family-head">
          <h3>{family.title}</h3>
          <span>
            {family.versions.length} {choice ? 'different games' : family.versions.length === 1 ? 'version' : 'versions'}
            {' · '}{LEVEL_META[low]?.label ?? low}{high !== low && <> → {LEVEL_META[high]?.label ?? high}</>}
          </span>
        </header>
        {choice ? <>
          <p className="finder-choice-note">Pick one: these games share a goal but play differently.</p>
          {renderVersions(family)}
        </> : <>
          {onAdd ? <div className="finder-pick-row">{pickButton}{renderAddButton(pick)}</div> : pickButton}
          <dl className="finder-rules">
            <div><dt>Start</dt><dd>{pick.startingPosition}</dd></div>
            {playersFor(pick, family.side).slice(0, 2).map((player, playerIndex) => goal(player) && (
              <div key={playerIndex}><dt>{roleName(player.role)}</dt><dd>{goal(player)}</dd></div>
            ))}
          </dl>
          {others > 0 && (
            <button type="button" className="finder-more" aria-expanded={open} onClick={() => toggle(family.key)}>
              {open ? 'Hide the other versions' : `${others} other ${others === 1 ? 'version' : 'versions'}${spread(family, pick)}`}
            </button>
          )}
          {open && renderVersions(family, pick.id)}
        </>}
      </article>
    )
  }

  const renderFamilySet = (families: FinderFamily[]) => {
    // A handful of single games reads better as full cards than as a list.
    const few = families.length <= 3
    const grouped = families.filter(family => few || family.versions.length > 1)
    const singles = families.filter(family => !few && family.versions.length === 1)
    return <>
      {grouped.map(renderFamily)}
      {singles.length > 0 && (
        <section className="finder-singles" aria-label="Single games">
          <h3>{grouped.length ? 'More single games' : 'Single games'} <span>{singles.length}</span></h3>
          {singles.map(family => <div key={family.key}>{renderVersions(family)}</div>)}
        </section>
      )}
    </>
  }

  // A problem's own games come first; games borrowed from the other side follow under their own heading.
  const renderFamilies = (families: FinderFamily[]) => {
    const own = families.filter(family => !family.mirror)
    const borrowed = families.filter(family => family.mirror)
    if (!own.length || !borrowed.length) return renderFamilySet(families)
    const other = positionMeta?.sides.find(side => side.id !== borrowed[0].side)?.label ?? 'Other player'
    return <>
      {renderFamilySet(own)}
      <h3 className="finder-borrowed">{other}&apos;s games <span>{sideLabel(borrowed[0].side).toLowerCase()} task first · {borrowed.length}</span></h3>
      {renderFamilySet(borrowed)}
    </>
  }

  const sideLabel = (side: FinderSide) => positionMeta?.sides.find(item => item.id === side)?.label ?? ''
  const problemsBySide = positionMeta ? positionMeta.sides.map(side => ({ side, items: problems.filter(item => item.side === side.id) })).filter(group => group.items.length) : []
  // A position whose games are all filtered out by the search or filters is greyed out.
  const hasGames = (id: FinderPositionId) => (visibleProblems.get(id) ?? []).length > 0

  // Search without a position: families from every position, grouped where they live.
  if (searching && !position) {
    // Search lists each family once, where it lives; borrowed copies are left out.
    const hits = FINDER_POSITIONS.flatMap(item => (visibleProblems.get(item.id) ?? [])
      .map(entry => ({ position: item, problem: entry, families: entry.families.filter(family => !family.mirror) }))
      .filter(entry => entry.families.length))
    const total = hits.reduce((sum, hit) => sum + hit.families.reduce((count, family) => count + family.versions.length, 0), 0)
    return (
      <section className="finder" aria-label="Find a game">
        <p className="finder-summary">{total ? `${total} ${total === 1 ? 'game matches' : 'games match'} the search.` : 'No games match the search.'}</p>
        {hits.map(hit => (
          <section className="finder-hit" key={`${hit.position.id}|${hit.problem.key}`}>
            <h2 className="finder-hit-head">
              <button type="button" onClick={() => { setPosition(hit.position.id); setProblemKey(hit.problem.key) }}>{hit.position.label}</button>
              <span aria-hidden="true">›</span> {hit.problem.label}
            </h2>
            {renderFamilies(hit.families)}
          </section>
        ))}
      </section>
    )
  }

  return (
    <section className="finder" aria-label="Find a game">
      {!position ? (
        <>
          <p className="finder-lead">Where does the round start?</p>
          <div className="finder-positions">
            {FINDER_POSITIONS.map(item => (
              <button key={item.id} type="button" className="finder-position" disabled={!hasGames(item.id)} onClick={() => choosePosition(item.id)}>
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="finder-position-bar" role="group" aria-label="Position">
            <button type="button" className="finder-all" onClick={() => choosePosition(null)}>All positions</button>
            {FINDER_POSITIONS.map(item => (
              <button key={item.id} type="button" aria-pressed={item.id === position} disabled={!hasGames(item.id)} onClick={() => choosePosition(item.id)}>{item.label}</button>
            ))}
          </div>
          {problem ? (
            <div className="finder-body">
              <nav className="finder-problems" aria-label={`${positionMeta?.label} problems`}>
                {problemsBySide.map(({ side, items }) => (
                  <div className="finder-side" key={side.id}>
                    {positionMeta && positionMeta.sides.length > 1 && <h2>{side.label}</h2>}
                    <ul>
                      {items.map(item => (
                        <li key={item.key}>
                          <button type="button" aria-pressed={item.key === problemKey} onClick={() => chooseProblem(item.key === problemKey ? null : item.key)}>
                            <span>{item.label}</span><small>{item.families.length}</small>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </nav>
              <div className="finder-results" id={resultsId}>
                {(() => {
                  const families = problem.families.flatMap(family => activeStart === 'all' ? family : filterFamily(family, (_, starts) => starts.includes(activeStart)) ?? [])
                  const games = families.reduce((sum, family) => sum + family.versions.length, 0)
                  return <>
                    <header className="finder-results-head">
                      <div>
                        <button type="button" className="finder-back" onClick={() => chooseProblem(null)}>All {positionMeta?.label.toLowerCase()} problems</button>
                        <h2>{problem.label}</h2>
                        <p>{positionMeta?.label}{positionMeta && positionMeta.sides.length > 1 && <> · {sideLabel(problem.side)}</>} · {games} {games === 1 ? 'game' : 'games'}</p>
                      </div>
                      {startOptions.length > 1 && (
                        <label className="finder-start">
                          <span>Start</span>
                          <select value={activeStart} onChange={event => setStart(event.target.value)}>
                            <option value="all">Any start</option>
                            {startOptions.map(([label, count]) => <option key={label} value={label}>{label} ({count})</option>)}
                          </select>
                        </label>
                      )}
                    </header>
                    {problem.families.some(family => family.mirror) && <p className="finder-note">{problem.mirror ? 'These games are' : 'Some of these games are'} written from the other player&apos;s task. Here you play the {sideLabel(problem.side).toLowerCase()}, so that player&apos;s task is listed first.</p>}
                    {renderFamilies(families)}
                  </>
                })()}
              </div>
            </div>
          ) : (
            <div className="finder-overview">
              {problemsBySide.length > 0 ? <>
                <p className="finder-lead">What can&apos;t they solve yet?</p>
                <div className={problemsBySide.length > 1 ? 'finder-overview-columns' : 'finder-overview-single'}>
                  {problemsBySide.map(({ side, items }) => (
                    <section key={side.id}>
                      {positionMeta && positionMeta.sides.length > 1 && <h2>{side.label}</h2>}
                      <div className={problemsBySide.length === 1 ? 'finder-overview-grid' : undefined}>
                        {items.map(item => (
                          <button type="button" className="finder-overview-row" key={item.key} onClick={() => chooseProblem(item.key)}>
                            <span className="finder-overview-head">
                              <strong>{item.label}</strong>
                              <small>{item.families.length}</small>
                            </span>
                            <span className="finder-overview-preview">{item.families.slice(0, 4).map(family => family.title).join(' · ')}{item.families.length > 4 && ` · +${item.families.length - 4} more`}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              </> : (
                <p className="finder-summary">No {positionMeta?.label.toLowerCase()} games match these filters.</p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
