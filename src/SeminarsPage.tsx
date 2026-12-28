import { useEffect, useMemo, useState } from 'react'
import seminarsData from './data/seminars.json'
import type { CategoryMetaMap, Game, SessionPlan } from './types'
import { BEGINNER_FRIENDLY_LABEL, isBeginnerFriendly } from './beginnerFriendly'
import type { SessionGameContext } from './GameDetail'
import { DetailLines, GameRules } from './GameRules'
import { usePositionNames } from './AshiNames'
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

const seminars = seminarsData as Seminar[]

const coaches = [...new Set(seminars.map(seminar => seminar.coach))]

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

type Props = {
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

/** What the instructor adds, set as a row like the rules of a game. */
function InstructorRow({ label, lines }: { label: string; lines: readonly string[] | undefined }) {
  if (!lines?.length) return null
  return <dl className="detail-rules"><div><dt>{label}</dt><dd><DetailLines lines={lines} /></dd></div></dl>
}

function NoteBlockCard({ block, seminar }: { block: SeminarNoteBlock; seminar: Seminar }) {
  return (
    <article id={`seminar-block-${block.id}`} className="seminar-block seminar-note-block">
      <h2 className="seminar-block-title">{block.title}</h2>
      <p className="seminar-block-meta">
        <span>{block.label}</span>
        <TimestampLink seminar={seminar} seconds={block.timestampSeconds} />
      </p>
      <div className="seminar-prose">
        {block.body.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        {block.quote && <blockquote>“{block.quote}”<cite>{seminar.coach}</cite></blockquote>}
      </div>
      <InstructorRow label="Takeaways" lines={block.takeaways} />
    </article>
  )
}

type BlockCardProps<Block> = {
  block: Block
  seminar: Seminar
  gameById: ReadonlyMap<string, Game>
  categoryMeta: CategoryMetaMap
  onOpenGame: Props['onOpenGame']
}

function GameBlockCard({ block, seminar, gameById, categoryMeta, onOpenGame }: BlockCardProps<SeminarGameBlock>) {
  const names = usePositionNames()
  const storedGame = gameById.get(block.gameId)
  const game = storedGame && withPositionNames(storedGame, names)
  const category = game ? (categoryMeta[game.category] ?? categoryMeta.submissions) : undefined
  // The game window steps through all games of the seminar.
  const openGame = (opened: Game) => onOpenGame(opened, { games: resolveSeminarGames(seminar, gameById), index: getSeminarGameBlocks(seminar).indexOf(block), label: 'Seminar' })

  return (
    <article id={`seminar-block-${block.id}`} className="seminar-block seminar-game-block">
      <h2 className="seminar-block-title">{block.title || game?.title || block.gameId}</h2>
      <p className="seminar-block-meta">
        <span>Game {block.gameNumber}</span>
        {block.label && <span>{block.label}</span>}
        {category && <span>{category.label}</span>}
        {game && isBeginnerFriendly(game) && <span>{BEGINNER_FRIENDLY_LABEL}</span>}
        <TimestampLink seminar={seminar} seconds={block.timestampSeconds} />
        {storedGame && <button type="button" className="seminar-link" onClick={() => openGame(storedGame)}>Open full game →</button>}
      </p>
      {game && storedGame
        ? <GameRules game={game} storedGame={storedGame} />
        : <p className="seminar-missing-game" role="status">This game ({block.gameId}) is not currently in the active library.</p>}
      <InstructorRow label="Coach cues" lines={block.coachCues} />
    </article>
  )
}

function QaBlockCard({ block, seminar }: { block: SeminarQaBlock; seminar: Seminar }) {
  return (
    <article id={`seminar-block-${block.id}`} className="seminar-block seminar-qa-block">
      <h3 className="seminar-block-title">{block.question}</h3>
      <p className="seminar-block-meta">
        <span>Q&amp;A</span>
        <span>{block.topic}</span>
        <TimestampLink seminar={seminar} seconds={block.timestampSeconds} />
      </p>
      <div className="seminar-prose">
        {block.answer.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      </div>
      <InstructorRow label="Key points" lines={block.takeaways} />
    </article>
  )
}

function BlockCard({ block, ...props }: BlockCardProps<SeminarBlock>) {
  if (block.kind === 'note') return <NoteBlockCard block={block} seminar={props.seminar} />
  if (block.kind === 'qa') return <QaBlockCard block={block} seminar={props.seminar} />
  return <GameBlockCard block={block} {...props} />
}

function outlineLabel(block: SeminarBlock, gameById: ReadonlyMap<string, Game>): string {
  if (block.kind === 'game') return block.title || gameById.get(block.gameId)?.title || `Game ${block.gameNumber}`
  if (block.kind === 'note') return block.title
  return block.question
}

export default function SeminarsPage({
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
  const [activeId, setActiveId] = useState(initialSeminarId)
  useEffect(() => {
    if (!initialSeminarId) return
    const target = seminars.find(seminar => seminar.id === initialSeminarId)
    if (!target) return
    setActiveId(current => current === target.id ? current : target.id)
    setCoachFilter(current => current !== 'all' && current !== target.coach ? 'all' : current)
  }, [initialSeminarId])
  const [filter, setFilter] = useState<SeminarBlockFilter>('all')
  const [query, setQuery] = useState('')
  const [searchScope, setSearchScope] = useState<'all' | 'current'>('all')
  const [railOpen, setRailOpen] = useState(false)
  const [pendingBlockId, setPendingBlockId] = useState<string | null>(null)

  const filteredSeminars = useMemo(
    () => coachFilter === 'all' ? seminars : seminars.filter(seminar => seminar.coach === coachFilter),
    [coachFilter],
  )

  const active = filteredSeminars.find(seminar => seminar.id === activeId) ?? filteredSeminars[0]
  const gameById = useMemo(() => new Map(games.map(game => [game.id, game])), [games])
  const hasGames = countSeminarBlocks(active).games > 0
  const hasQuery = query.trim().length > 0
  const isCrossSeminarSearch = hasQuery && searchScope === 'all'
  const visibleBlocks = useMemo(
    () => filterSeminarBlocks(active.blocks, filter, query, gameById),
    [active, filter, query, gameById],
  )
  // The open seminar first, then the others in their usual order.
  const crossSeminarGroups = useMemo(
    () => searchAllSeminars(filteredSeminars, filter, query, gameById)
      .sort((left, right) => Number(right.seminar === active) - Number(left.seminar === active)),
    [filteredSeminars, filter, query, gameById, active],
  )
  const totalCrossSeminarMatches = crossSeminarGroups.reduce((sum, group) => sum + group.blocks.length, 0)
  const blockCardProps = { gameById, categoryMeta, onOpenGame }

  useEffect(() => {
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

  const selectSeminar = (id: string, targetBlockId?: string) => {
    setActiveId(id)
    setFilter('all')
    setQuery('')
    setRailOpen(false)
    onSeminarRouteChange?.(id)
    setPendingBlockId(targetBlockId ?? null)
    if (!targetBlockId) window.scrollTo({ top: 0 })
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

  // The questions after the last game get a heading of their own.
  const lastGameIndex = filter === 'all' ? visibleBlocks.findLastIndex(block => block.kind === 'game') : -1
  const postSessionQaIndex = lastGameIndex < 0 ? -1 : visibleBlocks.findIndex((block, index) => index > lastGameIndex && block.kind === 'qa')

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
          <small>Seminars and outline</small>
          <strong>{active.title}</strong>
        </span>
        <svg width="14" height="14" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
      </button>

      <div className="seminars-workspace">
        <aside id="seminars-rail-panel" className={`seminars-rail ${railOpen ? 'is-open' : ''}`} aria-label="Seminars and outline">
          <div className="seminars-rail-section">
            <p className="seminars-rail-title">Seminars</p>
            {coaches.length > 1 && (
              <div className="seminar-coach-filter" role="group" aria-label="Filter seminars by coach">
                <button type="button" aria-pressed={coachFilter === 'all'} onClick={() => setCoachFilter('all')}>
                  All
                </button>
                {coaches.map(coach => (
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
                    {coach.split(' ')[0]}
                  </button>
                ))}
              </div>
            )}
            <div className="seminars-list">
              {filteredSeminars.map(seminar => {
                const matchCount = crossSeminarGroups.find(group => group.seminar === seminar)?.blocks.length ?? 0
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
                      {seminar.coach} · {seminar.duration}
                      {matchCount > 0 && (
                        <> · {plural(matchCount, 'match', 'matches')}</>
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <nav className="seminars-rail-section seminars-outline" aria-label="Seminar outline">
            <p className="seminars-rail-title">In this seminar</p>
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
                        ? block.gameNumber
                        : block.kind === 'qa'
                          ? 'Q&A'
                          : 'Note'}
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
              <h1>{active.title}</h1>
              <p className="seminar-meta">{[active.coach, active.location, active.duration].filter(Boolean).join(' · ')}</p>
              <p className="seminar-summary">{active.summary}</p>
              {active.themes.length > 0 && <p className="seminar-themes">Topics: {active.themes.join(' · ')}</p>}
              {active.relatedLinks && active.relatedLinks.length > 0 && (
                <div className="seminar-related-links">
                  {active.relatedLinks.map(link => (
                    <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="seminar-link">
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
              {canPlan && hasGames && (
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
                Full flow
              </button>
              <button type="button" aria-pressed={filter === 'games'} onClick={() => setFilter('games')}>
                Games
              </button>
              <button type="button" aria-pressed={filter === 'notes'} onClick={() => setFilter('notes')}>
                Notes &amp; Q&amp;A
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
                  {crossSeminarGroups.map(group => (
                      <section key={group.seminar.id} className="seminar-cross-group" aria-label={group.seminar.title}>
                        <header className="seminar-cross-group-head">
                          <div>
                            <h2>{group.seminar.title}</h2>
                            <span>{group.seminar.coach} · {plural(group.blocks.length, 'match', 'matches')}</span>
                          </div>
                          <button type="button" className="seminar-link" onClick={() => selectSeminar(group.seminar.id)}>
                            Open full seminar →
                          </button>
                        </header>
                        {group.blocks.map(block => (
                          <div key={`${group.seminar.id}-${block.id}`} className="seminar-stream-entry">
                            <BlockCard block={block} seminar={group.seminar} {...blockCardProps} />
                            <button
                              type="button"
                              className="seminar-link seminar-cross-jump"
                              onClick={() => selectSeminar(group.seminar.id, block.id)}
                            >
                              View in {group.seminar.title} →
                            </button>
                          </div>
                        ))}
                      </section>
                  ))}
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
                      <h2>Questions &amp; Answers</h2>
                    </div>
                  )}
                  <BlockCard block={block} seminar={active} {...blockCardProps} />
                </div>
              ))}
            </div>
          ) : (
            <div className="seminar-no-results">
              <strong>No blocks match “{query}” in this seminar</strong>
              <p>
                {totalCrossSeminarMatches > 0
                  ? `${plural(totalCrossSeminarMatches, 'match', 'matches')} found across other seminars.`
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
