import type { Game, SessionGame, SessionPlan } from './types.ts'
import { FORMER_TITLES } from './gameTitles'
import { resolveSessionGame } from './sessionGameVariations'

export type SessionTimelineItem = SessionGame & {
  index: number
  gameIndex: number
  startMinute: number
  endMinute: number
  parallelGame?: SessionGame
}

export type SessionBlock = { game: SessionGame; parallelGame?: SessionGame }

export function groupSessionGames(games: SessionGame[]): SessionBlock[] {
  const blocks: SessionBlock[] = []
  for (const game of games) {
    const previous = blocks.at(-1)
    if (game.parallelWithPrevious && previous) previous.parallelGame = game
    else blocks.push({ game })
  }
  return blocks
}

function blockDuration(game: SessionGame, parallelGame?: SessionGame) {
  return Math.max(0, Number.isFinite(game.duration) ? game.duration : 0, parallelGame?.duration ?? 0)
}

export function sessionDuration(games: SessionGame[]) {
  return groupSessionGames(games).reduce((total, { game, parallelGame }) => total + blockDuration(game, parallelGame), 0)
}

export function canPairSessionGames(game: SessionGame | undefined, next: SessionGame | undefined, afterNext?: SessionGame) {
  return Boolean(game && next && game.kind !== 'technique' && next.kind !== 'technique'
    && !game.parallelWithPrevious && !next.parallelWithPrevious && !afterNext?.parallelWithPrevious)
}

export function unpairSessionGame(game: SessionGame): SessionGame {
  const { parallelWithPrevious: _parallel, ...single } = game
  return single
}

export function removeSessionGame(games: SessionGame[], gameId: string) {
  const index = games.findIndex(game => game.gameId === gameId)
  if (index < 0) return games
  return games.flatMap((game, at) => {
    if (at === index) return []
    return at === index + 1 && game.parallelWithPrevious ? [unpairSessionGame(game)] : [game]
  })
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
function isValidDateOnly(value: string) {
  if (!DATE_ONLY_PATTERN.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function dateTimestamp(value: string) {
  if (DATE_ONLY_PATTERN.test(value) && !isValidDateOnly(value)) return Number.NEGATIVE_INFINITY
  const timestamp = Date.parse(DATE_ONLY_PATTERN.test(value) ? `${value}T00:00:00Z` : value)
  return Number.isFinite(timestamp) ? timestamp : Number.NEGATIVE_INFINITY
}

export function sortSessionsByDateDescending(sessions: SessionPlan[]): SessionPlan[] {
  return [...sessions].sort((left, right) =>
    dateTimestamp(right.date) - dateTimestamp(left.date)
    || left.title.localeCompare(right.title)
    || left.id.localeCompare(right.id),
  )
}

export function filterSessions(sessions: SessionPlan[], games: Game[], query: string): SessionPlan[] {
  const normalizedQuery = query.trim().toLowerCase()
  if (!normalizedQuery) return sessions

  const gameById = new Map(games.map(game => [game.id, game]))
  return sessions.filter(session => {
    const referencedGameTitles = session.games
      .flatMap(sessionGame => {
        const game = resolveSessionGame(sessionGame, gameById)
        return game ? [game.title, FORMER_TITLES[game.id] ?? ''] : []
      })
      .join(' ')
    const searchableText = [
      session.title,
      session.level,
      session.focus,
      session.notes,
      ...session.games.flatMap(item => item.kind === 'technique' ? [item.title ?? '', item.text ?? ''] : []),
      referencedGameTitles,
    ].join(' ').toLowerCase()
    return searchableText.includes(normalizedQuery)
  })
}

export function buildSessionTimeline(session: SessionPlan): SessionTimelineItem[] {
  let currentMinute = 0
  let gameIndex = 0
  return groupSessionGames(session.games).map(({ game, parallelGame }, index) => {
    const item = {
      ...game,
      ...(parallelGame ? { parallelGame } : {}),
      index,
      gameIndex,
      startMinute: currentMinute,
      endMinute: currentMinute + blockDuration(game, parallelGame),
    }
    currentMinute = item.endMinute
    gameIndex += parallelGame ? 2 : 1
    return item
  })
}

export function reorderSessionGames(games: SessionGame[], fromIndex: number, toIndex: number): SessionGame[] {
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex) || fromIndex < 0 || toIndex < 0 || fromIndex >= games.length || toIndex >= games.length || fromIndex === toIndex) return games

  const reordered = groupSessionGames(games)
  const fromBlock = reordered.findIndex(({ game, parallelGame }) => game === games[fromIndex] || parallelGame === games[fromIndex])
  const toBlock = reordered.findIndex(({ game, parallelGame }) => game === games[toIndex] || parallelGame === games[toIndex])
  if (fromBlock === toBlock) return games
  const [movedBlock] = reordered.splice(fromBlock, 1)
  reordered.splice(toBlock, 0, movedBlock)
  return reordered.flatMap(({ game, parallelGame }) => parallelGame ? [game, parallelGame] : [game])
}

export function resolveActiveSession(sessions: SessionPlan[], activeId: string): SessionPlan | undefined {
  return sessions.find(session => session.id === activeId) ?? sessions[0]
}

export type LaunchpadSession = {
  session: SessionPlan
  kind: 'today' | 'upcoming' | 'latest'
}

function localTodayIso(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Picks the highest-priority session for the Home coach launchpad:
 * prefers real club sessions over seed templates, prioritizing today's class,
 * then the soonest upcoming class, otherwise the most recent past class.
 */
export function selectLaunchpadSession(
  sessions: readonly SessionPlan[],
  todayIso = localTodayIso(),
): LaunchpadSession | null {
  if (!sessions.length) return null
  const clubSessions = sessions.filter(session => !session.id.startsWith('seed-'))
  const pool = clubSessions.length > 0 ? clubSessions : [...sessions]
  const sorted = sortSessionsByDateDescending(pool)

  const todayMatch = sorted.find(session => session.date.slice(0, 10) === todayIso)
  if (todayMatch) return { session: todayMatch, kind: 'today' }

  const upcoming = sorted
    .filter(session => isValidDateOnly(session.date.slice(0, 10)) && session.date.slice(0, 10) > todayIso)
    .sort((left, right) => left.date.slice(0, 10).localeCompare(right.date.slice(0, 10)) || left.title.localeCompare(right.title))
  if (upcoming.length > 0) return { session: upcoming[0], kind: 'upcoming' }

  return { session: sorted[0], kind: 'latest' }
}
