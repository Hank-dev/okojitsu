import { useEffect, useMemo, useState } from 'react'
import seminarsData from './data/seminars.json'
import type { CategoryMetaMap, Game, SessionPlan } from './types'
import { BEGINNER_FRIENDLY_LABEL, isBeginnerFriendly } from './beginnerFriendly'
import type { SessionGameContext } from './GameDetail'
import {
  getPresentedSharedConstraints,
  getPresentedWinCondition,
  getTaskFocusLines,
} from './sourceDocumentPresentation'
import { getWinType, winLabel } from './winType'
import { AshiNamesToggle, usePositionNames } from './AshiNames'
import { withPositionNames } from './positionNames'
import {
  buildSessionPlanFromSeminar,
  countSeminarBlocks,
  filterSeminarBlocks,
  formatTimestamp,
  getSeminarGameBlocks,
  resolveSeminarGames,
  searchAllSeminars,
  seminarVideoUrl,
  type Seminar,
  type SeminarBlock,
  type SeminarBlockFilter,
  type SeminarGameBlock,
  type SeminarNoteBlock,
  type SeminarQaBlock,
} from './seminars'
import './seminars.css'

type Props = {
  seminars?: Seminar[]
  games: Game[]
  categoryMeta: CategoryMetaMap
  canPlan: boolean
  onOpenGame: (game: Game, context?: SessionGameContext) => void
  onBuildClass: (session: SessionPlan) => void
  initialSeminarId?: string
  initialBlockId?: string
  onBlockConsumed?: () => void
  onSeminarRouteChange?: (seminarId: string) => void
}

function TimestampLink({ seminar, seconds }: { seminar: Seminar; seconds?: number }) {
  if (typeof seconds !== 'number') return null
  return (
    <a
      href={seminarVideoUrl(seminar, seconds)}
      target="_blank"
      rel="noopener noreferrer"
      className="seminar-timestamp"
      title={`Watch at ${formatTimestamp(seconds)} on YouTube`}
    >
      {formatTimestamp(seconds)} ↗
    </a>
  )
}

function NoteBlockCard({ block, seminar }: { block: SeminarNoteBlock; seminar: Seminar }) {
  return (
    <article id={`seminar-block-${block.id}`} className="seminar-block seminar-note-block">
      <header className="seminar-block-meta">
        <span className="seminar-block-kicker is-note">{block.label}</span>
        <TimestampLink seminar={seminar} seconds={block.timestampSeconds} />
      </header>
      <h2 className="seminar-block-title">{block.title}</h2>
      <div className="seminar-prose">
        {block.body.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      </div>
      {block.quote && (
        <blockquote className="seminar-quote">
          “{block.quote}”
          <cite>{seminar.coach}</cite>
        </blockquote>
      )}
      {block.takeaways && block.takeaways.length > 0 && (
        <div className="seminar-takeaways">
          <span className="seminar-detail-label">Instructor takeaways</span>
          <ul>
            {block.takeaways.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        </div>
      )}
    </article>
  )
}

function GameBlockCard({
  block,
  seminar,
  game: storedGame,
  categoryMeta,
  onOpen,
}: {
  block: SeminarGameBlock
  seminar: Seminar
  game?: Game
  categoryMeta: CategoryMetaMap
  onOpen: () => void
}) {
  const names = usePositionNames()
  const game = storedGame && withPositionNames(storedGame, names)
  const category = game ? (categoryMeta[game.category] ?? categoryMeta.submissions) : undefined
  const sharedConstraints = game ? getPresentedSharedConstraints(game) : []
  const displayTitle = block.title || game?.title || block.gameId

  return (
    <article id={`seminar-block-${block.id}`} className="seminar-block seminar-game-block">
      <header className="seminar-block-meta">
        <div className="seminar-game-meta-left">
          <span className="seminar-block-kicker is-game">Game {String(block.gameNumber).padStart(2, '0')}</span>
          {block.label && <span className="seminar-game-sublabel">{block.label}</span>}
          {game && isBeginnerFriendly(game) && <span className="badge badge-level-beginner">{BEGINNER_FRIENDLY_LABEL}</span>}
          {category && <span className="seminar-game-category" style={{ color: category.color }}>{category.label}</span>}
        </div>
        <div className="seminar-game-meta-right">
          <TimestampLink seminar={seminar} seconds={block.timestampSeconds} />
          {game && (
            <button type="button" className="seminar-open-game-btn" onClick={onOpen}>
              Open full game →
            </button>
          )}
        </div>
      </header>

      <h2 className="seminar-block-title">{displayTitle}</h2>

      {game ? (
        <>
          <div className="seminar-game-start">
            <span className="seminar-detail-label">Starting position</span>
            <p>{game.startingPosition || 'Not provided.'}</p>
            <AshiNamesToggle games={[storedGame!]} />
          </div>

          <div className="seminar-player-grid">
            {game.players.map((player, index) => {
              const taskFocus = getTaskFocusLines(game, index)
              const winCondition = getPresentedWinCondition(game, index)
              const winType = getWinType(game, index)
              return (
                <section key={index} className={`seminar-player seminar-player-${index + 1}`}>
                  <div className="seminar-player-role">{player.role || `Player ${index + 1}`}</div>
                  {(winCondition || winType === 'continuous') && (
                    <div className="seminar-player-objective seminar-player-win">
                      <span className="seminar-detail-label">{winLabel(winType)}</span>
                      <p>{winCondition || 'Keep the task going.'}</p>
                    </div>
                  )}
                  {taskFocus.length > 0 && (
                    <div className="seminar-player-objective">
                      <span className="seminar-detail-label">Focus</span>
                      {taskFocus.length === 1
                        ? <p>{taskFocus[0]}</p>
                        : <ul>{taskFocus.map((focus, focusIndex) => <li key={focusIndex}>{focus}</li>)}</ul>}
                    </div>
                  )}
                  {player.constraints.length > 0 && (
                    <div className="seminar-player-constraints">
                      <span className="seminar-detail-label">Constraints</span>
                      <ul>
                        {player.constraints.map((constraint, constraintIndex) => (
                          <li key={constraintIndex}>{constraint}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )
            })}
          </div>

          {game.roundOutcome && (
            <div className="seminar-game-extra">
              <span className="seminar-detail-label">Win &amp; reset</span>
              <p>{game.roundOutcome}</p>
            </div>
          )}

          {sharedConstraints.length > 0 && (
            <div className="seminar-game-constraints">
              <span className="seminar-detail-label">Shared constraints</span>
              <ul>
                {sharedConstraints.map((constraint, index) => <li key={index}>{constraint}</li>)}
              </ul>
            </div>
          )}
        </>
      ) : (
        <p className="seminar-missing-game" role="status">
          This game ({block.gameId}) is not currently in the active library.
        </p>
      )}

      {block.coachCues && block.coachCues.length > 0 && (
        <div className="seminar-coach-cues">
          <span className="seminar-detail-label">Coach cues from this seminar</span>
          <ul>
            {block.coachCues.map((cue, index) => <li key={index}>{cue}</li>)}
          </ul>
        </div>
      )}
    </article>
  )
}

function QaBlockCard({ block, seminar }: { block: SeminarQaBlock; seminar: Seminar }) {
  return (
    <article id={`seminar-block-${block.id}`} className="seminar-block seminar-qa-block">
      <header className="seminar-block-meta">
        <span className="seminar-block-kicker is-qa">Q&amp;A · {block.topic}</span>
        <TimestampLink seminar={seminar} seconds={block.timestampSeconds} />
      </header>
      <h3 className="seminar-qa-question">{block.question}</h3>
      <div className="seminar-prose">
        {block.answer.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      </div>
      {block.takeaways && block.takeaways.length > 0 && (
        <div className="seminar-takeaways">
          <span className="seminar-detail-label">Key points</span>
          <ul>
            {block.takeaways.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        </div>
      )}
    </article>
  )
}

function outlineLabel(block: SeminarBlock, gameById: ReadonlyMap<string, Game>): string {
  if (block.kind === 'game') return block.title || gameById.get(block.gameId)?.title || `Game ${block.gameNumber}`
  if (block.kind === 'note') return block.title
  return block.question
}

const DEFAULT_SEMINARS = seminarsData as Seminar[]

export default function SeminarsPage({
  seminars = DEFAULT_SEMINARS,
  games,
  categoryMeta,
  canPlan,
  onOpenGame,
  onBuildClass,
  initialSeminarId,
  initialBlockId,
  onBlockConsumed,
  onSeminarRouteChange,
}: Props) {
  const [coachFilter, setCoachFilter] = useState<string>('all')
  const [activeId, setActiveId] = useState(() =>
    initialSeminarId && seminars.some(seminar => seminar.id === initialSeminarId)
      ? initialSeminarId
      : (seminars[0]?.id ?? ''),
  )
  useEffect(() => {
    if (!initialSeminarId) return
    const target = seminars.find(seminar => seminar.id === initialSeminarId)
    if (!target) return
    setActiveId(current => current === target.id ? current : target.id)
    setCoachFilter(current => current !== 'all' && current !== target.coach ? 'all' : current)
  }, [initialSeminarId, seminars])
  const [filter, setFilter] = useState<SeminarBlockFilter>('all')
  const [query, setQuery] = useState('')
  const [searchScope, setSearchScope] = useState<'all' | 'current'>('all')
  const [railOpen, setRailOpen] = useState(false)
  const [pendingBlockId, setPendingBlockId] = useState<string | null>(null)

  const coaches = useMemo(() => {
    const countsByCoach = new Map<string, number>()
    for (const seminar of seminars) {
      countsByCoach.set(seminar.coach, (countsByCoach.get(seminar.coach) ?? 0) + 1)
    }
    return [...countsByCoach.entries()]
  }, [seminars])

  const filteredSeminars = useMemo(
    () => coachFilter === 'all' ? seminars : seminars.filter(seminar => seminar.coach === coachFilter),
    [seminars, coachFilter],
  )

  const active = filteredSeminars.find(seminar => seminar.id === activeId) ?? filteredSeminars[0] ?? seminars[0]
  const gameById = useMemo(() => new Map(games.map(game => [game.id, game])), [games])

  const counts = useMemo(() => active ? countSeminarBlocks(active) : { total: 0, games: 0, notes: 0, qa: 0 }, [active])
  const seminarGameBlocks = useMemo(() => active ? getSeminarGameBlocks(active) : [], [active])
  const seminarGames = useMemo(() => active ? resolveSeminarGames(active, gameById) : [], [active, gameById])
  const gameIndexByBlockId = useMemo(
    () => new Map(seminarGameBlocks.map((block, index) => [block.id, index])),
    [seminarGameBlocks],
  )
  const noteNumberByBlockId = useMemo(() => {
    const map = new Map<string, number>()
    let count = 0
    for (const block of active?.blocks ?? []) {
      if (block.kind === 'note') map.set(block.id, ++count)
    }
    return map
  }, [active])
  const hasQuery = query.trim().length > 0
  const isCrossSeminarSearch = hasQuery && searchScope === 'all'
  const visibleBlocks = useMemo(
    () => active ? filterSeminarBlocks(active.blocks, filter, query, gameById) : [],
    [active, filter, query, gameById],
  )
  const crossSeminarGroups = useMemo(() => {
    if (!hasQuery) return []
    const groups = searchAllSeminars(filteredSeminars, filter, query, gameById)
    if (!active) return groups
    return [...groups].sort((left, right) => {
      if (left.seminar.id === active.id) return -1
      if (right.seminar.id === active.id) return 1
      return 0
    })
  }, [hasQuery, filteredSeminars, filter, query, gameById, active])
  const crossSeminarMatchCounts = useMemo(
    () => new Map(crossSeminarGroups.map(group => [group.seminar.id, group.blocks.length])),
    [crossSeminarGroups],
  )
  const totalCrossSeminarMatches = useMemo(
    () => crossSeminarGroups.reduce((sum, group) => sum + group.blocks.length, 0),
    [crossSeminarGroups],
  )

  useEffect(() => {
    if (!active || typeof window === 'undefined') return
    const hashTarget = window.location.hash.startsWith('#seminar-block-')
      ? decodeURIComponent(window.location.hash.slice(1))
      : null
    const targetBlock = pendingBlockId ?? initialBlockId ?? null
    const elementId = targetBlock ? `seminar-block-${targetBlock}` : hashTarget
    if (!elementId) return
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      if (pendingBlockId) setPendingBlockId(null)
      if (initialBlockId) onBlockConsumed?.()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [active, pendingBlockId, initialBlockId, onBlockConsumed])

  if (!active) {
    return (
      <div className="seminars-empty">
        <p className="seminar-eyebrow">Seminar breakdowns</p>
        <h1>No seminars yet</h1>
        <p>Add a seminar transcript breakdown to browse its games and coaching notes here.</p>
      </div>
    )
  }

  const selectSeminar = (id: string, targetBlockId?: string) => {
    setActiveId(id)
    setFilter('all')
    setQuery('')
    setRailOpen(false)
    onSeminarRouteChange?.(id)
    if (targetBlockId) {
      setPendingBlockId(targetBlockId)
    } else {
      setPendingBlockId(null)
      window.scrollTo({ top: 0 })
    }
  }

  const jumpToBlock = (block: SeminarBlock) => {
    const needsReset =
      (filter === 'games' && block.kind !== 'game') ||
      (filter === 'notes' && block.kind === 'game') ||
      query.trim().length > 0
    if (needsReset) {
      setFilter('all')
      setQuery('')
    }
    setRailOpen(false)
    window.requestAnimationFrame(() => {
      const element = document.getElementById(`seminar-block-${block.id}`)
      element?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  const lastGameIndex = filter === 'all'
    ? visibleBlocks.reduce((last, block, idx) => block.kind === 'game' ? idx : last, -1)
    : -1
  const postSessionQaIndex = lastGameIndex >= 0
    ? visibleBlocks.findIndex((block, idx) => idx > lastGameIndex && block.kind === 'qa')
    : -1

  return (
    <div className="seminars-page">
      <button
        type="button"
        className="seminars-mobile-toggle"
        aria-expanded={railOpen}
        aria-controls="seminars-rail-panel"
        onClick={() => setRailOpen(open => !open)}
      >
        <span>
          <small>{seminars.length} {seminars.length === 1 ? 'seminar' : 'seminars'} · outline &amp; selector</small>
          <strong>{active.title}</strong>
        </span>
        <span aria-hidden="true">{railOpen ? '▲' : '▼'}</span>
      </button>

      <div className="seminars-workspace">
        <aside id="seminars-rail-panel" className={`seminars-rail ${railOpen ? 'is-open' : ''}`} aria-label="Seminars and outline">
          <div className="seminars-rail-section">
            <p className="seminar-eyebrow">Seminars ({filteredSeminars.length})</p>
            {coaches.length > 1 && (
              <div className="seminar-coach-filter" role="group" aria-label="Filter seminars by coach">
                <button type="button" aria-pressed={coachFilter === 'all'} onClick={() => setCoachFilter('all')}>
                  All ({seminars.length})
                </button>
                {coaches.map(([coach, count]) => (
                  <button
                    key={coach}
                    type="button"
                    aria-pressed={coachFilter === coach}
                    onClick={() => {
                      setCoachFilter(coach)
                      const firstMatch = seminars.find(seminar => seminar.coach === coach)
                      if (firstMatch && active.coach !== coach) {
                        setActiveId(firstMatch.id)
                        setFilter('all')
                        setQuery('')
                        onSeminarRouteChange?.(firstMatch.id)
                      }
                    }}
                  >
                    {coach.split(' ')[0]} ({count})
                  </button>
                ))}
              </div>
            )}
            <div className="seminars-list">
              {filteredSeminars.map(seminar => {
                const seminarCounts = countSeminarBlocks(seminar)
                const matchCount = hasQuery ? (crossSeminarMatchCounts.get(seminar.id) ?? 0) : null
                return (
                  <button
                    key={seminar.id}
                    type="button"
                    className={`seminar-selector${isCrossSeminarSearch && matchCount === 0 ? ' is-search-dimmed' : ''}`}
                    aria-current={seminar.id === active.id ? 'page' : undefined}
                    onClick={() => selectSeminar(seminar.id)}
                  >
                    <strong>{seminar.title}</strong>
                    <span>
                      {seminar.coach} · {seminarCounts.games} games · {seminar.duration}
                      {matchCount !== null && matchCount > 0 && (
                        <> · <em className="seminar-selector-matches">{matchCount} {matchCount === 1 ? 'match' : 'matches'}</em></>
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <nav className="seminars-rail-section seminars-outline" aria-label="Seminar outline">
            <p className="seminar-eyebrow">In this seminar</p>
            <ol className="seminar-outline-list">
              {active.blocks.map(block => (
                <li key={block.id}>
                  <button
                    type="button"
                    className={`seminar-outline-item is-${block.kind}`}
                    onClick={() => jumpToBlock(block)}
                  >
                    <span className="seminar-outline-tag">
                      {block.kind === 'game'
                        ? `G${block.gameNumber}`
                        : block.kind === 'qa'
                          ? 'Q&A'
                          : `N${noteNumberByBlockId.get(block.id) ?? 0}`}
                    </span>
                    <span className="seminar-outline-text">{outlineLabel(block, gameById)}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <main className="seminars-main">
          <header className="seminar-header">
            <div className="seminar-header-copy">
              <p className="seminar-eyebrow">Instructor seminar view</p>
              <h1>{active.title}</h1>
              <div className="seminar-meta-row">
                <span>{active.coach}</span>
                {active.location && <span>{active.location}</span>}
                <span>{active.duration}</span>
                <span>{counts.games} {counts.games === 1 ? 'game' : 'games'}</span>
                <span>{counts.notes} coach {counts.notes === 1 ? 'note' : 'notes'}</span>
                {counts.qa > 0 && <span>{counts.qa} Q&amp;A</span>}
              </div>
              <p className="seminar-summary">{active.summary}</p>
              {active.themes.length > 0 && (
                <div className="seminar-themes" aria-label="Seminar themes">
                  {active.themes.map(theme => <span key={theme} className="seminar-theme-tag">{theme}</span>)}
                </div>
              )}
              {active.relatedLinks && active.relatedLinks.length > 0 && (
                <div className="seminar-related-links">
                  {active.relatedLinks.map(link => (
                    <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="source-link">
                      {link.label} ↗
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div className="seminar-header-actions">
              <a href={active.sourceUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
                Watch seminar ↗
              </a>
              {canPlan && counts.games > 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onBuildClass(buildSessionPlanFromSeminar(active, gameById))}
                >
                  Build class from seminar
                </button>
              )}
            </div>
          </header>

          <div className="seminar-toolbar" role="region" aria-label="Filter seminar content">
            <div className="seminar-filter-tabs" role="group" aria-label="Block type filter">
              <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                Full flow ({counts.total})
              </button>
              <button type="button" aria-pressed={filter === 'games'} onClick={() => setFilter('games')}>
                Games ({counts.games})
              </button>
              <button type="button" aria-pressed={filter === 'notes'} onClick={() => setFilter('notes')}>
                Notes &amp; Q&amp;A ({counts.notes + counts.qa})
              </button>
            </div>
            <div className="seminar-search-controls">
              <label className="seminar-search">
                <span>{searchScope === 'all' ? 'Search all seminars' : 'Search this seminar'}</span>
                <input
                  type="search"
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  placeholder={searchScope === 'all' ? 'Search across all seminars…' : 'Search this seminar…'}
                />
              </label>
              <div className="seminar-scope-switch" role="group" aria-label="Search scope">
                <button type="button" aria-pressed={searchScope === 'all'} onClick={() => setSearchScope('all')}>
                  All seminars
                </button>
                <button type="button" aria-pressed={searchScope === 'current'} onClick={() => setSearchScope('current')}>
                  This seminar
                </button>
              </div>
            </div>
          </div>

          {isCrossSeminarSearch ? (
            crossSeminarGroups.length > 0 ? (
              <>
                <div className="seminar-cross-summary" role="status">
                  <span>
                    <strong>{totalCrossSeminarMatches}</strong> {totalCrossSeminarMatches === 1 ? 'match' : 'matches'} across <strong>{crossSeminarGroups.length}</strong> {crossSeminarGroups.length === 1 ? 'seminar' : 'seminars'} for “{query.trim()}”
                  </span>
                  <button type="button" className="btn btn-secondary" onClick={() => setQuery('')}>
                    Clear search
                  </button>
                </div>
                <div className="seminar-stream">
                  {crossSeminarGroups.map(group => {
                    const groupGameBlocks = getSeminarGameBlocks(group.seminar)
                    const groupGames = resolveSeminarGames(group.seminar, gameById)
                    const groupGameIndex = new Map(groupGameBlocks.map((block, idx) => [block.id, idx]))
                    return (
                      <section key={group.seminar.id} className="seminar-cross-group" aria-label={group.seminar.title}>
                        <header className="seminar-cross-group-head">
                          <div>
                            <h2>{group.seminar.title}</h2>
                            <span>{group.seminar.coach} · {group.blocks.length} {group.blocks.length === 1 ? 'match' : 'matches'}</span>
                          </div>
                          <button type="button" className="seminar-open-game-btn" onClick={() => selectSeminar(group.seminar.id)}>
                            Open full seminar →
                          </button>
                        </header>
                        {group.blocks.map(block => (
                          <div key={`${group.seminar.id}-${block.id}`} className="seminar-stream-entry">
                            {block.kind === 'note' && <NoteBlockCard block={block} seminar={group.seminar} />}
                            {block.kind === 'game' && (
                              <GameBlockCard
                                block={block}
                                seminar={group.seminar}
                                game={gameById.get(block.gameId)}
                                categoryMeta={categoryMeta}
                                onOpen={() => {
                                  const resolved = gameById.get(block.gameId)
                                  if (!resolved) return
                                  const gameIndex = groupGameIndex.get(block.id) ?? 0
                                  onOpenGame(resolved, { games: groupGames, index: gameIndex, label: 'Seminar' })
                                }}
                              />
                            )}
                            {block.kind === 'qa' && <QaBlockCard block={block} seminar={group.seminar} />}
                            <button
                              type="button"
                              className="seminar-cross-jump"
                              onClick={() => selectSeminar(group.seminar.id, block.id)}
                            >
                              View in {group.seminar.title} →
                            </button>
                          </div>
                        ))}
                      </section>
                    )
                  })}
                </div>
              </>
            ) : (
              <div className="seminar-no-results">
                <strong>No blocks match “{query.trim()}” across {filteredSeminars.length === seminars.length ? 'all seminars' : `${coachFilter}'s seminars`}</strong>
                <p>Try a different keyword or reset the block type and coach filters.</p>
                <button type="button" className="btn btn-secondary" onClick={() => { setFilter('all'); setCoachFilter('all'); setQuery('') }}>
                  Reset filters
                </button>
              </div>
            )
          ) : visibleBlocks.length > 0 ? (
            <div className="seminar-stream">
              {visibleBlocks.map((block, index) => (
                <div key={block.id} className="seminar-stream-entry">
                  {index === postSessionQaIndex && (
                    <div className="seminar-section-divider" id="seminar-qa-section">
                      <p className="seminar-eyebrow">Post-session discussion</p>
                      <h2>Questions &amp; Answers</h2>
                    </div>
                  )}
                  {block.kind === 'note' && <NoteBlockCard block={block} seminar={active} />}
                  {block.kind === 'game' && (
                    <GameBlockCard
                      block={block}
                      seminar={active}
                      game={gameById.get(block.gameId)}
                      categoryMeta={categoryMeta}
                      onOpen={() => {
                        const resolved = gameById.get(block.gameId)
                        if (!resolved) return
                        const gameIndex = gameIndexByBlockId.get(block.id) ?? 0
                        onOpenGame(resolved, { games: seminarGames, index: gameIndex, label: 'Seminar' })
                      }}
                    />
                  )}
                  {block.kind === 'qa' && <QaBlockCard block={block} seminar={active} />}
                </div>
              ))}
            </div>
          ) : (
            <div className="seminar-no-results">
              <strong>No blocks match “{query}” in this seminar</strong>
              <p>
                {totalCrossSeminarMatches > 0
                  ? `${totalCrossSeminarMatches} ${totalCrossSeminarMatches === 1 ? 'match' : 'matches'} found across other seminars.`
                  : 'Try a different keyword or switch back to the full seminar flow.'}
              </p>
              <div className="seminar-header-actions" style={{ flexDirection: 'row', justifyContent: 'center' }}>
                {totalCrossSeminarMatches > 0 && (
                  <button type="button" className="btn btn-primary" onClick={() => setSearchScope('all')}>
                    Search all seminars ({totalCrossSeminarMatches})
                  </button>
                )}
                <button type="button" className="btn btn-secondary" onClick={() => { setFilter('all'); setQuery('') }}>
                  Reset filters
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
