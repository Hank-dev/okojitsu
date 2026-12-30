/** How a class went, written after it by a coach who can edit the class. Never part of the public session list. */
export type Verdict = 'again' | 'change' | 'drop'

export const VERDICT_LABELS: Record<Verdict, string> = { again: 'Use again', change: 'Change', drop: 'Drop' }

export interface ClassReviewText {
  note: string
  /** Game id → what to do with the game next time. Games without an answer are left out. */
  games: Record<string, Verdict>
}

export interface ClassReview extends ClassReviewText {
  sessionId: string
  updatedAt: string
}

export const MAX_REVIEW_NOTE = 2_000
const MAX_REVIEW_GAMES = 100
const MAX_GAME_ID = 300

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isVerdict = (value: unknown): value is Verdict => typeof value === 'string' && Object.hasOwn(VERDICT_LABELS, value)

export function isClassReviewText(value: unknown): value is ClassReviewText {
  if (!isRecord(value) || typeof value.note !== 'string' || value.note.length > MAX_REVIEW_NOTE || !isRecord(value.games)) return false
  const games = Object.entries(value.games)
  return games.length <= MAX_REVIEW_GAMES && games.every(([id, verdict]) => id.length > 0 && id.length <= MAX_GAME_ID && isVerdict(verdict))
}

export const isEmptyReview = ({ note, games }: ClassReviewText) => !note.trim() && Object.keys(games).length === 0

/** `replaces` is the `updatedAt` of the review that the coach saw, or null when there was none. */
export type SaveReview = (text: ClassReviewText, replaces: string | null) => Promise<void>
