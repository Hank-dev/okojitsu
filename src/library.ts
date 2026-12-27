import type { Game, SessionPlan, Skill } from './types'
import { RETIRED_SEED_GAMES } from './retiredGames'
import { sessionCatalogueGameId } from './sessionGameVariations'
import { normalizeGameTitles } from './gameTitles'
import { BEGINNER_FRIENDLY_LABEL, isBeginnerFriendly } from './beginnerFriendly'
import formerGameTitles from './data/formerGameTitles.json'
import {
  getPresentedGameTaskFocus,
  getPresentedSharedConstraints,
  getPresentedTaskFocus,
  getPresentedTaskObjective,
  getSourceDocumentRationale,
} from './sourceDocumentPresentation'

const FORMER_TITLES: Readonly<Record<string, string>> = formerGameTitles

export interface LibraryFilters {
  category?: string
  level: string
  type: string
  skill: string
  query: string
}

export const DEFAULT_LIBRARY_FILTERS: LibraryFilters = { level: 'all', type: 'all', skill: 'all', query: '' }

export function mergeGamesWithOverrides(
  seedGames: Game[],
  customGames: Game[],
  deletedSeedGameIds: string[] = [],
): Game[] {
  const deletedIds = new Set(deletedSeedGameIds)
  const customById = new Map(customGames.map(game => [game.id, game]))
  const merged = seedGames
    .filter(game => !deletedIds.has(game.id))
    .map(game => customById.get(game.id) ?? game)
  const seedIds = new Set(seedGames.map(game => game.id))

  // Do not let historical D1 taxonomy overrides resurrect seed games retired via RETIRED_SEED_GAMES.
  return [...merged, ...customGames.filter(game => !seedIds.has(game.id) && !Object.hasOwn(RETIRED_SEED_GAMES, game.id))].map(normalizeGameTitles)
}

/** Combine active library games with Eco Savant's distinct retired seed games (respecting deleted seed IDs). */
export function mergeSavantGames(
  activeGames: readonly Game[],
  savantRetiredGames: readonly Game[],
  deletedSeedGameIds: readonly string[] = [],
): Game[] {
  const deletedIds = new Set(deletedSeedGameIds)
  const existingIds = new Set(activeGames.map(game => game.id))
  return [
    ...activeGames,
    ...savantRetiredGames.filter(game => !existingIds.has(game.id) && !deletedIds.has(game.id)),
  ]
}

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

function getNormalizedExtraMap(extraSearchText?: ReadonlyMap<string, string> | null): ReadonlyMap<string, string> | null {
  if (!extraSearchText) return null
  const cached = normalizedExtraMapCache.get(extraSearchText)
  if (cached) return cached
  const normalized = new Map<string, string>()
  for (const [id, text] of extraSearchText) {
    if (text) normalized.set(id, normalizeSearchText(text))
  }
  normalizedExtraMapCache.set(extraSearchText, normalized)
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

function tokenizeQuery(query: string): string[] {
  const trimmed = query.trim()
  if (!trimmed) return []
  return normalizeSearchText(trimmed).split(/\s+/).filter(Boolean)
}

function gameMatchesTokens(game: Game, tokens: readonly string[], normalizedExtra?: string): boolean {
  if (!tokens.length) return true
  const base = gameSearchHaystack(game)
  if (!normalizedExtra) {
    for (let i = 0; i < tokens.length; i++) if (!base.includes(tokens[i])) return false
    return true
  }
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (!base.includes(token) && !normalizedExtra.includes(token)) return false
  }
  return true
}

export function gameMatchesSearch(game: Game, query: string, extraText?: string): boolean {
  const tokens = tokenizeQuery(query)
  if (!tokens.length) return true
  return gameMatchesTokens(game, tokens, extraText ? normalizeSearchText(extraText) : undefined)
}

export function filterGames(
  games: Game[],
  filters: LibraryFilters,
  extraSearchText?: ReadonlyMap<string, string> | null,
): Game[] {
  const hasCategory = filters.category !== undefined && filters.category !== 'all'
  const hasLevel = filters.level !== 'all'
  const hasType = filters.type !== 'all'
  const hasSkill = filters.skill !== 'all'
  const tokens = tokenizeQuery(filters.query)
  if (!hasCategory && !hasLevel && !hasType && !hasSkill && tokens.length === 0) return games
  const normExtra = tokens.length > 0 ? getNormalizedExtraMap(extraSearchText) : null
  const skill = filters.skill as Skill
  return games.filter(game =>
    (!hasCategory || game.category === filters.category) &&
    (!hasLevel || game.level === filters.level) &&
    (!hasType || game.type === filters.type) &&
    (!hasSkill || game.skills.includes(skill)) &&
    gameMatchesTokens(game, tokens, normExtra?.get(game.id))
  )
}

export function countGameUsage(sessions: SessionPlan[]): Record<string, number> {
  return sessions.reduce<Record<string, number>>((counts, session) => {
    for (const game of session.games) {
      const id = sessionCatalogueGameId(game.gameId)
      counts[id] = (counts[id] ?? 0) + 1
    }
    return counts
  }, {})
}

/** Counts usage only in real club sessions (excludes pre-loaded `seed-*` template sessions). */
export function countRealSessionUsage(sessions: SessionPlan[]): Record<string, number> {
  return countGameUsage(sessions.filter(session => !session.id.startsWith('seed-')))
}
