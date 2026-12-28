import type { Game, SessionPlan } from './types'
import { resolveSessionGame } from './sessionGameVariations'
import { FORMER_TITLES } from './data/formerTitles'
import { BEGINNER_FRIENDLY_LABEL, isBeginnerFriendly } from './beginnerFriendly'
import {
  getPresentedGameTaskFocus,
  getPresentedSharedConstraints,
  getPresentedTaskFocus,
  getPresentedTaskObjective,
  getSourceDocumentRationale,
} from './sourceDocumentPresentation'

/** Other names coaches may search for. They stay out of the game text, which uses one name per position. */
const POSITION_SEARCH_NAMES: ReadonlyArray<readonly [position: RegExp, names: string]> = [
  [/\bstraight (?:entanglement|(?:or|to) outside entanglement)\b/i, 'straight ashi SLX single leg X standard entanglement'],
  [/\boutside entanglement\b/i, 'outside ashi'],
  [/\bcross entanglement\b/i, 'cross ashi saddle 411'],
  [/\binside entanglement\b/i, 'inside ashi'],
  [/\bleg drag\b/i, 'cross lead leg'],
  [/\bone hand and one knee\b/i, 'quadpod'],
  [/\b(?:false|heel hook) grip\b/i, 'false grip heel hook grip'],
]

const searchHaystackCache = new WeakMap<Game, string>()
const normalizedExtraMapCache = new WeakMap<ReadonlyMap<string, string>, Map<string, string>>()

function normalizeSearchText(value: string): string {
  return value.toLowerCase().replace(/[-–—]/g, ' ')
}

function getNormalizedExtraMap(extraSearchText: ReadonlyMap<string, string>): ReadonlyMap<string, string> {
  let normalized = normalizedExtraMapCache.get(extraSearchText)
  if (!normalized) {
    normalized = new Map(Array.from(extraSearchText, ([id, text]) => [id, normalizeSearchText(text)]))
    normalizedExtraMapCache.set(extraSearchText, normalized)
  }
  return normalized
}

function gameSearchHaystack(game: Game): string {
  const cached = searchHaystackCache.get(game)
  if (cached !== undefined) return cached
  const parts: string[] = [
    game.title,
    FORMER_TITLES[game.id] ?? '',
    game.source,
    game.startingPosition,
    getSourceDocumentRationale(game) ?? game.designRationale ?? '',
    game.roundOutcome ?? '',
    game.progressionNotes ?? '',
    ...getPresentedSharedConstraints(game),
    ...game.constraints,
    ...getPresentedGameTaskFocus(game),
    isBeginnerFriendly(game) ? BEGINNER_FRIENDLY_LABEL : '',
  ]
  for (let i = 0; i < game.players.length; i += 1) {
    const player = game.players[i]
    parts.push(
      player.role,
      getPresentedTaskObjective(game, i),
      player.objective,
      player.winCondition,
      ...player.constraints,
      ...getPresentedTaskFocus(game, i),
    )
  }
  const text = parts.filter(Boolean).join(' ')
  const haystack = normalizeSearchText([text, ...POSITION_SEARCH_NAMES.filter(([position]) => position.test(text)).map(([, names]) => names)].join(' '))
  searchHaystackCache.set(game, haystack)
  return haystack
}

/** The games that contain every word of the query, in their own text or in the extra text for them. */
export function searchGames(games: Game[], query: string, extraSearchText?: ReadonlyMap<string, string> | null): Game[] {
  const words = normalizeSearchText(query).split(/\s+/).filter(Boolean)
  if (!words.length) return games
  const extra = extraSearchText ? getNormalizedExtraMap(extraSearchText) : null
  return games.filter(game => {
    const text = gameSearchHaystack(game)
    const more = extra?.get(game.id)
    return words.every(word => text.includes(word) || more?.includes(word))
  })
}

/** The sessions whose title, level, focus, notes, techniques or games contain the query. */
export function filterSessions(sessions: SessionPlan[], games: Game[], query: string): SessionPlan[] {
  const normalizedQuery = query.trim().toLowerCase()
  if (!normalizedQuery) return sessions

  const gameById = new Map(games.map(game => [game.id, game]))
  return sessions.filter(session => [
    session.title,
    session.level,
    session.focus,
    session.notes,
    ...session.games.flatMap(slot => {
      if (slot.kind === 'technique') return [slot.title, slot.text]
      const game = resolveSessionGame(slot, gameById)
      return game ? [game.title, FORMER_TITLES[game.id]] : []
    }),
  ].filter(Boolean).join(' ').toLowerCase().includes(normalizedQuery))
}

/** How often each game is used in the club's own sessions, not counting the `seed-*` template sessions. */
export function countRealSessionUsage(sessions: SessionPlan[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const session of sessions) {
    if (session.id.startsWith('seed-')) continue
    for (const { gameId } of session.games) {
      counts[gameId] = (counts[gameId] ?? 0) + 1
    }
  }
  return counts
}
