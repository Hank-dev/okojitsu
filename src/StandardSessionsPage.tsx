import { useMemo, useState } from 'react'
import type { CategoryMetaMap, Game } from './types'
import type { SessionGameContext } from './GameDetail'
import { normalizeLegacyGame } from './gameCatalogue'
import { filterSeminarBlocks } from './seminars'
import {
  STANDARD_GAME_STATUS_LABEL,
  standardGameStatus,
  standardSeries,
  standardSessionBlocks,
  type StandardSessionsData,
} from './standardSessions'
import { GameBlockCard } from './SeminarsPage'
import standardSessionsData from './data/standard-sessions.json'
import './seminars.css'

const DATA = standardSessionsData as unknown as StandardSessionsData
const SESSION_ONLY_GAMES = DATA.games.map(normalizeLegacyGame)

type Props = {
  libraryGames: Game[]
  candidateGames: Game[]
  categoryMeta: CategoryMetaMap
  /** Only admins see which games are under review; others see them as session-only. */
  showReviewStatus: boolean
  onOpenGame: (game: Game, context?: SessionGameContext) => void
}

export default function StandardSessionsPage({ libraryGames, candidateGames, categoryMeta, showReviewStatus, onOpenGame }: Props) {
  const sessions = DATA.sessions
  const [seriesFilter, setSeriesFilter] = useState('all')
  const [activeId, setActiveId] = useState(sessions[0]?.id ?? '')
  const [query, setQuery] = useState('')
  const [railOpen, setRailOpen] = useState(false)

  const series = useMemo(() => standardSeries(sessions), [sessions])
  const filteredSessions = seriesFilter === 'all' ? sessions : sessions.filter(session => session.series === seriesFilter)
  const active = filteredSessions.find(session => session.id === activeId) ?? filteredSessions[0] ?? sessions[0]

  const libraryIds = useMemo(() => new Set(libraryGames.map(game => game.id)), [libraryGames])
  const candidateIds = useMemo(
    () => new Set(showReviewStatus ? candidateGames.map(game => game.id) : []),
    [candidateGames, showReviewStatus],
  )
  // The library wins over the review list, which wins over the session-only copy.
  const gameById = useMemo(
    () => new Map([...SESSION_ONLY_GAMES, ...candidateGames, ...libraryGames].map(game => [game.id, game])),
    [candidateGames, libraryGames],
  )

  const blocks = useMemo(() => active ? standardSessionBlocks(active) : [], [active])
  const sessionGames = useMemo(() => blocks.map(block => gameById.get(block.gameId)), [blocks, gameById])
  const visibleBlocks = useMemo(() => filterSeminarBlocks(blocks, 'games', query, gameById), [blocks, query, gameById])

  if (!active) {
    return (
      <div className="seminars-empty">
        <p className="seminar-eyebrow">Standard sessions</p>
        <h1>No sessions yet</h1>
      </div>
    )
  }

  const selectSession = (id: string) => {
    setActiveId(id)
    setQuery('')
    setRailOpen(false)
    window.scrollTo({ top: 0 })
  }
  const statusCounts = blocks.reduce<Record<string, number>>((counts, block) => {
    const status = standardGameStatus(block.gameId, libraryIds, candidateIds)
    counts[status] = (counts[status] ?? 0) + 1
    return counts
  }, {})

  return (
    <div className="seminars-page">
      <button
        type="button"
        className="seminars-mobile-toggle"
        aria-expanded={railOpen}
        aria-controls="standard-sessions-rail"
        onClick={() => setRailOpen(open => !open)}
      >
        <span>
          <small>{sessions.length} Standard sessions · selector</small>
          <strong>{active.title}</strong>
        </span>
        <span aria-hidden="true">{railOpen ? '▲' : '▼'}</span>
      </button>

      <div className="seminars-workspace">
        <aside id="standard-sessions-rail" className={`seminars-rail ${railOpen ? 'is-open' : ''}`} aria-label="Standard sessions">
          <div className="seminars-rail-section">
            <p className="seminar-eyebrow">Sessions from Standard ({filteredSessions.length})</p>
            <div className="seminar-coach-filter" role="group" aria-label="Filter sessions by class type">
              <button type="button" aria-pressed={seriesFilter === 'all'} onClick={() => setSeriesFilter('all')}>
                All ({sessions.length})
              </button>
              {series.map(([name, count]) => (
                <button key={name} type="button" aria-pressed={seriesFilter === name} onClick={() => setSeriesFilter(name)}>
                  {name} ({count})
                </button>
              ))}
            </div>
            <div className="seminars-list">
              {filteredSessions.map(session => (
                <button
                  key={session.id}
                  type="button"
                  className="seminar-selector"
                  aria-current={session.id === active.id ? 'page' : undefined}
                  onClick={() => selectSession(session.id)}
                >
                  <strong>{session.title}</strong>
                  <span>{session.series} · {session.gameIds.length} {session.gameIds.length === 1 ? 'game' : 'games'}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        <main className="seminars-main">
          <header className="seminar-header">
            <div className="seminar-header-copy">
              <p className="seminar-eyebrow">Session from Standard</p>
              <h1>{active.title}</h1>
              <div className="seminar-meta-row">
                <span>{active.series}</span>
                <span>{blocks.length} {blocks.length === 1 ? 'game' : 'games'}</span>
                {(['library', 'candidate', 'session'] as const).filter(status => statusCounts[status]).map(status => (
                  <span key={status}>{statusCounts[status]} {STANDARD_GAME_STATUS_LABEL[status].toLowerCase()}</span>
                ))}
              </div>
              <p className="seminar-summary">Source: {active.source}</p>
            </div>
            {active.sourceUrl && (
              <div className="seminar-header-actions">
                <a href={active.sourceUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
                  Watch class ↗
                </a>
              </div>
            )}
          </header>

          <div className="seminar-toolbar" role="region" aria-label="Search this session">
            <label className="seminar-search">
              <span>Search this session</span>
              <input
                type="search"
                value={query}
                onChange={event => setQuery(event.target.value)}
                placeholder="Search games, positions, constraints…"
              />
            </label>
          </div>

          {visibleBlocks.length > 0 ? (
            <div className="seminar-stream">
              {visibleBlocks.map(block => {
                if (block.kind !== 'game') return null
                const game = gameById.get(block.gameId)
                const status = standardGameStatus(block.gameId, libraryIds, candidateIds)
                return (
                  <div key={block.id} className="seminar-stream-entry">
                    <GameBlockCard
                      block={block}
                      seminar={{ sourceUrl: active.sourceUrl ?? '' }}
                      game={game}
                      categoryMeta={categoryMeta}
                      status={{ label: STANDARD_GAME_STATUS_LABEL[status], tone: status }}
                      onOpen={() => {
                        if (game) onOpenGame(game, { games: sessionGames, index: block.gameNumber - 1, label: 'Standard session' })
                      }}
                    />
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="seminar-no-results">
              <strong>No games match “{query}”</strong>
              <button type="button" className="btn btn-secondary" onClick={() => setQuery('')}>Reset search</button>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
