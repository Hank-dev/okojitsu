import type { Game, SessionGame, SessionPlan } from './types.ts'
import { resolveSessionGame } from './sessionGameVariations'

export type SessionTimelineItem = SessionGame & {
  index: number
  startMinute: number
  endMinute: number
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
      .map(sessionGame => resolveSessionGame(sessionGame, gameById)?.title ?? '')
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
  return session.games.map((game, index) => {
    const duration = Math.max(0, Number.isFinite(game.duration) ? game.duration : 0)
    const item = {
      ...game,
      index,
      startMinute: currentMinute,
      endMinute: currentMinute + duration,
    }
    currentMinute = item.endMinute
    return item
  })
}

export function reorderSessionGames(games: SessionGame[], fromIndex: number, toIndex: number): SessionGame[] {
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex) || fromIndex < 0 || toIndex < 0 || fromIndex >= games.length || toIndex >= games.length || fromIndex === toIndex) return games

  const reordered = [...games]
  const [movedGame] = reordered.splice(fromIndex, 1)
  reordered.splice(toIndex, 0, movedGame)
  return reordered
}

export function resolveActiveSession(sessions: SessionPlan[], activeId: string): SessionPlan | undefined {
  return sessions.find(session => session.id === activeId) ?? sessions[0]
}
