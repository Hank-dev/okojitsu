import type { Game } from './types'
import type { SeminarGameBlock } from './seminars'

/** A recorded Standard Jiu-Jitsu class and the games it ran, in teaching order. */
export interface StandardSession {
  id: string
  title: string
  series: string
  source: string
  sourceUrl?: string
  gameIds: string[]
}

export interface StandardSessionsData {
  sessions: StandardSession[]
  /** Games that exist only inside a session: they are in neither the library nor the review list. */
  games: Game[]
}

/** Where a session game lives, so a coach can tell what is already in use. */
export type StandardGameStatus = 'library' | 'candidate' | 'session'

export const STANDARD_GAME_STATUS_LABEL: Record<StandardGameStatus, string> = {
  library: 'In library',
  candidate: 'Under review',
  session: 'Session only',
}

export function standardGameStatus(id: string, libraryIds: ReadonlySet<string>, candidateIds: ReadonlySet<string>): StandardGameStatus {
  if (libraryIds.has(id)) return 'library'
  if (candidateIds.has(id)) return 'candidate'
  return 'session'
}

/** Present a session's games with the seminar block helpers (search, cards, outline). */
export function standardSessionBlocks(session: StandardSession): SeminarGameBlock[] {
  return session.gameIds.map((gameId, index) => ({ id: `${session.id}-${index + 1}`, kind: 'game', gameNumber: index + 1, gameId }))
}

/** Series in first-seen order, with how many sessions each holds. */
export function standardSeries(sessions: StandardSession[]): [string, number][] {
  const counts = new Map<string, number>()
  for (const session of sessions) counts.set(session.series, (counts.get(session.series) ?? 0) + 1)
  return [...counts.entries()]
}
