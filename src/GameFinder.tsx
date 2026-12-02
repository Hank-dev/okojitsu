import { useEffect, useMemo, useState } from 'react'
import {
  COMMON_THREADS, FINDER_POSITIONS, GAME_SCOPES, ROUND_SHAPES,
  filterFamily, hasDefaultGame, levelRank, levelSpan, mainStart,
  type CommonThreadId, type FinderFamily, type FinderIndex, type FinderPositionId,
  type FinderProblem, type FinderSide, type FinderVersion, type GameScope, type RoundShape,
} from './gameFinder'
import type { Game, PlayerRole } from './types'
import { LEVEL_META } from './types'

const STORAGE_KEY = 'okojitsu:finder'
const LEVEL_SHORT: Record<string, string> = { beginner: 'Beg', intermediate: 'Int', advanced: 'Adv', 'all-levels': 'All' }
const SHAPE_SHORT: Record<RoundShape, string> = { 'cont-term': 'Cont/Term', terminal: 'Terminal', 'cont-cont': 'Cont/Cont' }
const SCOPE_SHORT: Record<GameScope, string> = { general: 'General', narrow: 'Narrow', expanded: 'Expanded', 'self-scaled': 'Scaled' }

type FinderMode = 'engagement' | 'thread'
type Saved = { mode?: FinderMode; position: FinderPositionId | null; problem: string | null; thread?: CommonThreadId | null }

function readSaved(storageKey: string | null): Required<Saved> {
  const empty: Required<Saved> = { mode: 'engagement', position: null, problem: null, thread: null }
  if (!storageKey) return empty
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null') as Saved | null
    if (!saved) return empty
    const mode: FinderMode = saved.mode === 'thread' ? 'thread' : 'engagement'
    const position = saved.position && FINDER_POSITIONS.some(item => item.id === saved.position) ? saved.position : null
    const problem = position ? saved.problem ?? null : null
    const thread = saved.thread && COMMON_THREADS.some(item => item.id === saved.thread) ? saved.thread : null
    return { mode, position, problem, thread }
  } catch { /* storage unavailable */ }
  return empty
}

function writeSaved(storageKey: string | null, saved: Required<Saved>) {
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
  defend: /\b(?:defend\w*|escap\w*)\b/i,
  top: /\b(?:top|passer|pinner|attack\w*|rider|shooter)\b/i,
  attack: /\b(?:attack\w*|shooter|entangl\w*)\b/i,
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

function PracticeTags({ version }: { version: FinderVersion }) {
  return (
    <span className="finder-practice-tags">
      {version.roundShape !== 'terminal' && <span className="finder-tag finder-tag-shape">{SHAPE_SHORT[version.roundShape]}</span>}
      <span className="finder-tag">{SCOPE_SHORT[version.scope]}</span>
    </span>
  )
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
  const [mode, setMode] = useState<FinderMode>(saved.mode)
  const [position, setPosition] = useState<FinderPositionId | null>(saved.position)
  const [problemKey, setProblemKey] = useState<string | null>(saved.problem)
  const [threadId, setThreadId] = useState<CommonThreadId | null>(saved.thread)
  const [alignment, setAlignment] = useState('all')
  const [subfocus, setSubfocus] = useState('all')
  const [roundShape, setRoundShape] = useState<RoundShape | 'all'>('all')
  const [scope, setScope] = useState<GameScope | 'all'>('all')
  const [start, setStart] = useState('all')
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [expandedCompact, setExpandedCompact] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => writeSaved(storageKey, { mode, position, problem: problemKey, thread: threadId }), [storageKey, mode, position, problemKey, threadId])

  const resetLocalFilters = () => {
    setAlignment('all')
    setSubfocus('all')
    setRoundShape('all')
    setScope('all')
    setStart('all')
  }

  const visibleProblems = useMemo(() => {
    const result = new Map<FinderPositionId, FinderProblem[]>()
    for (const [id, problems] of index.problems) {
      result.set(id, problems.flatMap(problem => {
        const families = problem.families.flatMap(family => filterFamily(family, game => matchingIds.has(game.id)) ?? [])
        return families.length ? [{ ...problem, families }] : []
      }))
    }
    return result
  }, [index, matchingIds])

  const visibleThreads = useMemo(() => {
    const result = new Map<CommonThreadId, { engagement: typeof FINDER_POSITIONS[number]; families: FinderFamily[] }[]>()
    for (const [id, groups] of index.threads) {
      result.set(id, groups.flatMap(group => {
        const families = group.families.flatMap(family => filterFamily(family, game => matchingIds.has(game.id)) ?? [])
        return families.length ? [{ engagement: group.engagement, families }] : []
      }))
    }
    return result
  }, [index, matchingIds])

  const positionMeta = FINDER_POSITIONS.find(item => item.id === position) ?? null
  const problems = position ? visibleProblems.get(position) ?? [] : []
  const problem = problems.find(item => item.key === problemKey) ?? null
  const threadMeta = COMMON_THREADS.find(item => item.id === threadId) ?? null
  const threadGroups = threadId ? visibleThreads.get(threadId) ?? [] : []

  // Collect available alignment / start / roundShape / scope options from the active problem or thread.
  const activePool: FinderFamily[] = mode === 'thread'
    ? threadGroups.flatMap(group => group.families)
    : problem?.families ?? []

  const alignmentOptions = useMemo(() => {
    if (mode !== 'engagement' || !problem) return []
    const order = positionMeta?.alignments ?? []
    const counts = new Map<string, number>()
    for (const family of problem.families) for (const version of family.versions) {
      if (version.alignment) counts.set(version.alignment, (counts.get(version.alignment) ?? 0) + 1)
    }
    return [...counts].sort((a, b) => {
      const ia = order.indexOf(a[0])
      const ib = order.indexOf(b[0])
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || b[1] - a[1]
    })
  }, [mode, problem, positionMeta])

  const subfocusOptions = useMemo(() => {
    if (mode !== 'engagement' || !problem) return []
    const counts = new Map<string, number>()
    for (const family of problem.families) for (const version of family.versions) {
      if (version.subfocus) counts.set(version.subfocus, (counts.get(version.subfocus) ?? 0) + 1)
    }
    return [...counts].sort((a, b) => b[1] - a[1])
  }, [mode, problem])

  const shapeOptions = useMemo(() => {
    const present = new Set<RoundShape>()
    for (const family of activePool) for (const version of family.versions) present.add(version.roundShape)
    return ROUND_SHAPES.filter(item => present.has(item.id))
  }, [activePool])

  const scopeOptions = useMemo(() => {
    const present = new Set<GameScope>()
    for (const family of activePool) for (const version of family.versions) present.add(version.scope)
    return GAME_SCOPES.filter(item => present.has(item.id))
  }, [activePool])

  const startOptions = useMemo(() => {
    if (mode !== 'engagement' || !problem) return []
    const counts = new Map<string, number>()
    for (const family of problem.families) for (const version of family.versions) {
      if (alignment !== 'all' && version.alignment !== alignment) continue
      for (const label of version.starts) counts.set(label, (counts.get(label) ?? 0) + 1)
    }
    return [...counts].sort((a, b) => b[1] - a[1])
  }, [mode, problem, alignment])

  const activeAlignment = alignmentOptions.some(([label]) => label === alignment) ? alignment : 'all'
  const activeSubfocus = subfocusOptions.some(([label]) => label === subfocus) ? subfocus : 'all'
  const activeShape = shapeOptions.some(item => item.id === roundShape) ? roundShape : 'all'
  const activeScope = scopeOptions.some(item => item.id === scope) ? scope : 'all'
  const activeStart = startOptions.some(([label]) => label === start) ? start : 'all'

  const matchesPracticeFilters = (_game: Game, starts: readonly string[], version: FinderVersion) =>
    (activeAlignment === 'all' || version.alignment === activeAlignment)
    && (activeSubfocus === 'all' || version.subfocus === activeSubfocus)
    && (activeShape === 'all' || version.roundShape === activeShape)
    && (activeScope === 'all' || version.scope === activeScope)
    && (activeStart === 'all' || starts.includes(activeStart))

  const hasPracticeFilters = activeAlignment !== 'all' || activeSubfocus !== 'all' || activeShape !== 'all' || activeScope !== 'all' || activeStart !== 'all'

  const chooseMode = (next: FinderMode) => {
    setMode(next)
    resetLocalFilters()
  }
  const choosePosition = (id: FinderPositionId | null) => {
    setMode('engagement')
    setPosition(id)
    setProblemKey(null)
    resetLocalFilters()
  }
  const chooseProblem = (key: string | null) => {
    setProblemKey(key)
    resetLocalFilters()
    if (key) window.requestAnimationFrame(() => document.getElementById(resultsId)?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  const chooseThread = (id: CommonThreadId | null) => {
    setMode('thread')
    setThreadId(id)
    resetLocalFilters()
    if (id) window.requestAnimationFrame(() => document.getElementById(resultsId)?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  const toggle = (key: string) => setExpanded(current => {
    const next = new Set(current)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  const toggleCompact = (key: string) => setExpandedCompact(current => {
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
                {version.roundShape !== 'terminal' && <span className="finder-tag finder-tag-shape">{SHAPE_SHORT[version.roundShape]}</span>}
                <span className="finder-tag">{SCOPE_SHORT[version.scope]}</span>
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

  const renderFamily = (family: FinderFamily) => {
    const choice = family.versions.length > 1 && !hasDefaultGame(family)
    const pickVersion = family.versions.find(version => version.game.id === family.representative) ?? family.versions[0]
    const pick = pickVersion.game
    const [low, high] = levelSpan(family)
    const open = expanded.has(family.key)
    const others = family.versions.length - 1
    const used = usageCounts[pick.id] ?? 0
    const pickButton = (
      <button type="button" className="finder-pick" onClick={event => onOpen(pick, family, event.currentTarget)}>
        {others > 0 && <span className="finder-pick-label">Run this one</span>}
        <span className="finder-pick-title">{pick.title}</span>
        <LevelTag level={pick.level} />
        <PracticeTags version={pickVersion} />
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

  const renderCompactFamily = (family: FinderFamily) => {
    if (expandedCompact.has(family.key)) return renderFamily(family)
    const pickVersion = family.versions.find(version => version.game.id === family.representative) ?? family.versions[0]
    const pick = pickVersion.game
    const used = usageCounts[pick.id] ?? 0
    return (
      <div className="finder-compact-row" key={family.key}>
        <button type="button" className="finder-compact-open" onClick={event => onOpen(pick, family, event.currentTarget)}>
          <LevelTag level={pick.level} />
          <span className="finder-compact-title">{family.title}</span>
          <span className="finder-compact-pick">{pick.title !== family.title ? pick.title : versionNote(pick, family.side)}</span>
          <span className="finder-ladder-meta">
            <PracticeTags version={pickVersion} />
            <span>{family.versions.length} {family.versions.length === 1 ? 'game' : 'versions'}</span>
            {used > 0 && <span className="finder-used">used {used}×</span>}
          </span>
        </button>
        <button type="button" className="finder-compact-expand" onClick={() => toggleCompact(family.key)}>Expand</button>
        {renderAddButton(pick)}
      </div>
    )
  }

  const renderFamilySet = (families: FinderFamily[]) => {
    const few = families.length <= 3
    const grouped = families.filter(family => few || family.versions.length > 1)
    const singles = families.filter(family => !few && family.versions.length === 1)
    const featured = grouped.length > 5 ? grouped.slice(0, 4) : grouped
    const rest = grouped.length > 5 ? grouped.slice(4) : []
    return <>
      {featured.map(renderFamily)}
      {rest.length > 0 && (
        <section className="finder-singles finder-more-families" aria-label="More game families">
          <h3>More families <span>{rest.length}</span></h3>
          <div className="finder-compact-list">
            {rest.map(renderCompactFamily)}
          </div>
        </section>
      )}
      {singles.length > 0 && (
        <section className="finder-singles" aria-label="Single games">
          <h3>{grouped.length ? 'More single games' : 'Single games'} <span>{singles.length}</span></h3>
          {singles.map(family => <div key={family.key}>{renderVersions(family)}</div>)}
        </section>
      )}
    </>
  }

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

  const renderPracticeControls = () => {
    const showAlignments = alignmentOptions.length > 1
    const showSubfocus = subfocusOptions.length > 1
    const showShapes = shapeOptions.length > 1
    const showScopes = scopeOptions.length > 1
    const showStarts = startOptions.length > 1
    if (!showAlignments && !showSubfocus && !showShapes && !showScopes && !showStarts) return null
    return (
      <div className="finder-controls" aria-label="Practice design filters">
        {showSubfocus && (
          <div className="finder-control-group" role="group" aria-label="Focus">
            <span className="finder-control-label">Focus</span>
            <div className="finder-pills">
              <button type="button" aria-pressed={activeSubfocus === 'all'} onClick={() => setSubfocus('all')}>All</button>
              {subfocusOptions.map(([label]) => (
                <button key={label} type="button" aria-pressed={activeSubfocus === label} onClick={() => setSubfocus(label)}>{label}</button>
              ))}
            </div>
          </div>
        )}
        {showAlignments && (
          <div className="finder-control-group" role="group" aria-label="Alignment">
            <span className="finder-control-label">Alignment</span>
            <div className="finder-pills">
              <button type="button" aria-pressed={activeAlignment === 'all'} onClick={() => { setAlignment('all'); setStart('all') }}>All</button>
              {alignmentOptions.map(([label]) => (
                <button key={label} type="button" aria-pressed={activeAlignment === label} onClick={() => { setAlignment(label); setStart('all') }}>{label}</button>
              ))}
            </div>
          </div>
        )}
        {showShapes && (
          <div className="finder-control-group" role="group" aria-label="Round shape">
            <span className="finder-control-label">Round</span>
            <div className="finder-pills">
              <button type="button" aria-pressed={activeShape === 'all'} onClick={() => setRoundShape('all')}>Any</button>
              {shapeOptions.map(item => (
                <button key={item.id} type="button" title={item.hint} aria-pressed={activeShape === item.id} onClick={() => setRoundShape(item.id)}>{item.short}</button>
              ))}
            </div>
          </div>
        )}
        {showScopes && (
          <div className="finder-control-group" role="group" aria-label="Constraint scope">
            <span className="finder-control-label">Scope</span>
            <div className="finder-pills">
              <button type="button" aria-pressed={activeScope === 'all'} onClick={() => setScope('all')}>Any</button>
              {scopeOptions.map(item => (
                <button key={item.id} type="button" title={item.hint} aria-pressed={activeScope === item.id} onClick={() => setScope(item.id)}>{item.short}</button>
              ))}
            </div>
          </div>
        )}
        {showStarts && (
          <label className="finder-start">
            <span>Start</span>
            <select value={activeStart} onChange={event => setStart(event.target.value)}>
              <option value="all">Any start</option>
              {startOptions.map(([label, count]) => <option key={label} value={label}>{label} ({count})</option>)}
            </select>
          </label>
        )}
        {hasPracticeFilters && (
          <button type="button" className="finder-control-reset" onClick={resetLocalFilters}>Reset</button>
        )}
      </div>
    )
  }

  const sideLabel = (side: FinderSide) => positionMeta?.sides.find(item => item.id === side)?.label ?? ''
  const problemsBySide = positionMeta ? positionMeta.sides.map(side => ({ side, items: problems.filter(item => item.side === side.id) })).filter(group => group.items.length) : []
  const hasGames = (id: FinderPositionId) => (visibleProblems.get(id) ?? []).length > 0
  const hasThreadGames = (id: CommonThreadId) => (visibleThreads.get(id) ?? []).length > 0

  // Search without a selected engagement or thread: families across every engagement.
  if (searching && ((mode === 'engagement' && !position) || (mode === 'thread' && !threadId))) {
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
              <button type="button" onClick={() => { setMode('engagement'); setPosition(hit.position.id); setProblemKey(hit.problem.key) }}>{hit.position.label}</button>
              <span aria-hidden="true">›</span> {hit.problem.label}
            </h2>
            {renderFamilies(hit.families)}
          </section>
        ))}
      </section>
    )
  }

  const lensBar = (
    <div className="finder-lens-bar" role="group" aria-label="Finder lens">
      <button type="button" aria-pressed={mode === 'engagement'} onClick={() => chooseMode('engagement')}>By engagement</button>
      <button type="button" aria-pressed={mode === 'thread'} onClick={() => chooseMode('thread')}>By common thread</button>
    </div>
  )

  if (mode === 'thread') {
    return (
      <section className="finder" aria-label="Find a game">
        {lensBar}
        {!threadId ? (
          <>
            <p className="finder-lead">Pick one invariant thread to run across Standing, Guarded and Pinning</p>
            <div className="finder-positions finder-threads">
              {COMMON_THREADS.map(item => (
                <button key={item.id} type="button" className="finder-position" disabled={!hasThreadGames(item.id)} onClick={() => chooseThread(item.id)}>
                  <strong>{item.label}</strong>
                  <span>{item.hint}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="finder-position-bar" role="group" aria-label="Common thread">
              <button type="button" className="finder-all" onClick={() => chooseThread(null)}>All threads</button>
              {COMMON_THREADS.map(item => (
                <button key={item.id} type="button" aria-pressed={item.id === threadId} disabled={!hasThreadGames(item.id)} onClick={() => chooseThread(item.id)}>{item.label}</button>
              ))}
            </div>
            <div className="finder-results finder-thread-results" id={resultsId}>
              {(() => {
                const filteredGroups = threadGroups.map(group => ({
                  engagement: group.engagement,
                  families: group.families.flatMap(family => filterFamily(family, matchesPracticeFilters) ?? []),
                })).filter(group => group.families.length > 0)
                const total = filteredGroups.reduce((sum, group) => sum + group.families.reduce((n, f) => n + f.versions.length, 0), 0)
                return <>
                  <header className="finder-results-head">
                    <div>
                      <button type="button" className="finder-back" onClick={() => chooseThread(null)}>All common threads</button>
                      <h2>{threadMeta?.label}</h2>
                      <p>{threadMeta?.hint} · {total} {total === 1 ? 'game' : 'games'}</p>
                    </div>
                  </header>
                  {renderPracticeControls()}
                  {filteredGroups.length > 0 ? filteredGroups.map(group => (
                    <section className="finder-thread-group" key={group.engagement.id}>
                      <h3 className="finder-thread-heading">
                        <button type="button" onClick={() => choosePosition(group.engagement.id)}>{group.engagement.label}</button>
                        <span>{group.families.reduce((sum, f) => sum + f.versions.length, 0)} games</span>
                      </h3>
                      {renderFamilySet(group.families)}
                    </section>
                  )) : (
                    <p className="finder-summary">No games in this thread match those practice filters.</p>
                  )}
                </>
              })()}
            </div>
          </>
        )}
      </section>
    )
  }

  return (
    <section className="finder" aria-label="Find a game">
      {lensBar}
      {!position ? (
        <>
          <p className="finder-lead">Which engagement are you training?</p>
          <div className="finder-positions finder-engagements">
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
          <div className="finder-position-bar" role="group" aria-label="Engagement">
            <button type="button" className="finder-all" onClick={() => choosePosition(null)}>All engagements</button>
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
                            <span>{item.label}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </nav>
              <div className="finder-results" id={resultsId}>
                {(() => {
                  const families = problem.families.flatMap(family => filterFamily(family, matchesPracticeFilters) ?? [])
                  const games = families.reduce((sum, family) => sum + family.versions.length, 0)
                  return <>
                    <header className="finder-results-head">
                      <div>
                        <button type="button" className="finder-back" onClick={() => chooseProblem(null)}>All {positionMeta?.label.toLowerCase()} problems</button>
                        <h2>{problem.label}</h2>
                        <p>{positionMeta?.label}{positionMeta && positionMeta.sides.length > 1 && <> · {sideLabel(problem.side)}</>} · {games} {games === 1 ? 'game' : 'games'}</p>
                      </div>
                    </header>
                    {renderPracticeControls()}
                    {problem.families.some(family => family.mirror) && <p className="finder-note">{problem.mirror ? 'These games are' : 'Some of these games are'} written from the other player&apos;s task. Here you play the {sideLabel(problem.side).toLowerCase()}, so that player&apos;s task is listed first.</p>}
                    {families.length > 0 ? renderFamilies(families) : (
                      <p className="finder-summary">No games in this problem match those practice filters.</p>
                    )}
                  </>
                })()}
              </div>
            </div>
          ) : (
            <div className="finder-overview">
              {problemsBySide.length > 0 ? <>
                <p className="finder-lead">What key problem are you exposing them to?</p>
                <div className={problemsBySide.length > 1 ? 'finder-overview-columns' : 'finder-overview-single'}>
                  {problemsBySide.map(({ side, items }) => (
                    <section key={side.id}>
                      {positionMeta && positionMeta.sides.length > 1 && <h2>{side.label}</h2>}
                      <div className={problemsBySide.length === 1 ? 'finder-overview-grid' : undefined}>
                        {items.map(item => (
                          <button type="button" className="finder-overview-row" key={item.key} onClick={() => chooseProblem(item.key)}>
                            <strong>{item.label}</strong>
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
