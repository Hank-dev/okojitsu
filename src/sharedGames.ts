import { normalizeGameTitles } from './gameTitles'
import type { CategoryMeta, Game, PlayerRole, Progression } from './types'

/** The library: seed games, with the club's own versions in their place, followed by the club's own games. */
export function mergeGamesWithOverrides(seedGames: Game[], customGames: Game[], deletedSeedGameIds: string[] = []): Game[] {
  const deletedIds = new Set(deletedSeedGameIds)
  const customById = new Map(customGames.map(game => [game.id, game]))
  const seedIds = new Set(seedGames.map(game => game.id))
  return [
    ...seedGames.filter(game => !deletedIds.has(game.id)).map(game => customById.get(game.id) ?? game),
    ...customGames.filter(game => !seedIds.has(game.id)),
  ].map(normalizeGameTitles)
}

const SKILLS: ReadonlySet<string> = new Set(['connection', 'distance', 'destabilize', 'segment', 'isolate', 'immobilize'])
// subcategory and subcategories are old labels that saved games and categories may still have. Nothing reads them.
const GAME_KEYS: ReadonlySet<string> = new Set([
  'id', 'title', 'category', 'subcategory', 'subcategories', 'source', 'level', 'type',
  'startingPosition', 'players', 'constraints', 'taskFocus', 'designRationale',
  'roundOutcome', 'progressionNotes', 'instructionsEdited', 'tags', 'skills', 'progression', 'sourceUrl',
])
const PLAYER_KEYS: ReadonlySet<string> = new Set(['role', 'objective', 'winCondition', 'winType', 'constraints', 'taskFocus'])
const PROGRESSION_KEYS: ReadonlySet<string> = new Set(['chain', 'chainLabel', 'step', 'totalSteps', 'prevId', 'nextId'])
const CATEGORY_KEYS: ReadonlySet<string> = new Set(['label', 'emoji', 'color', 'description', 'image', 'subcategories'])

const MAX_SHORT_TEXT = 300
const MAX_LONG_TEXT = 10_000
const MAX_LIST_ITEMS = 64
const MAX_PLAYERS = 8

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: ReadonlySet<string>): boolean {
  return Object.keys(value).every(key => allowed.has(key))
}

function isNonEmptyString(value: unknown, maxLength = MAX_SHORT_TEXT): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength
}

function isBoundedString(value: unknown, maxLength = MAX_LONG_TEXT): value is string {
  return typeof value === 'string' && value.length <= maxLength
}

function isStringArray(value: unknown, maxItems = MAX_LIST_ITEMS, maxItemLength = MAX_LONG_TEXT): value is string[] {
  return Array.isArray(value) && value.length <= maxItems && value.every(item => typeof item === 'string' && item.length <= maxItemLength)
}

export function isSafeHttpUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true
  if (trimmed.length > 2048) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

function isPlayerRole(value: unknown): value is PlayerRole {
  return isRecord(value)
    && hasOnlyKeys(value, PLAYER_KEYS)
    && isNonEmptyString(value.role)
    && isBoundedString(value.objective)
    && isBoundedString(value.winCondition)
    && (value.winType === undefined || value.winType === 'terminal' || value.winType === 'continuous')
    && isStringArray(value.constraints)
    && (value.taskFocus === undefined || isStringArray(value.taskFocus))
}

function isProgression(value: unknown): value is Progression | null {
  if (value === null) return true
  return isRecord(value)
    && hasOnlyKeys(value, PROGRESSION_KEYS)
    && isNonEmptyString(value.chain)
    && isNonEmptyString(value.chainLabel)
    && typeof value.step === 'number'
    && Number.isFinite(value.step)
    && typeof value.totalSteps === 'number'
    && Number.isFinite(value.totalSteps)
    && (value.prevId === null || isBoundedString(value.prevId, MAX_SHORT_TEXT))
    && (value.nextId === null || isBoundedString(value.nextId, MAX_SHORT_TEXT))
}

export function isGame(value: unknown): value is Game {
  if (!isRecord(value) || !hasOnlyKeys(value, GAME_KEYS)) return false

  return isNonEmptyString(value.id)
    && isNonEmptyString(value.title)
    && isBoundedString(value.category, MAX_SHORT_TEXT) // '' = no category
    && (value.subcategory === undefined || isBoundedString(value.subcategory, MAX_SHORT_TEXT))
    && (value.subcategories === undefined || isStringArray(value.subcategories, MAX_LIST_ITEMS, MAX_SHORT_TEXT))
    && isBoundedString(value.source, MAX_SHORT_TEXT)
    && isNonEmptyString(value.level)
    && isNonEmptyString(value.type)
    && isBoundedString(value.startingPosition)
    && Array.isArray(value.players)
    && value.players.length > 0
    && value.players.length <= MAX_PLAYERS
    && value.players.every(isPlayerRole)
    && isStringArray(value.constraints)
    && (value.taskFocus === undefined || isStringArray(value.taskFocus))
    && (value.designRationale === undefined || isBoundedString(value.designRationale))
    && (value.roundOutcome === undefined || isBoundedString(value.roundOutcome))
    && (value.progressionNotes === undefined || isBoundedString(value.progressionNotes))
    && (value.instructionsEdited === undefined || typeof value.instructionsEdited === 'boolean')
    && isStringArray(value.tags, MAX_LIST_ITEMS, MAX_SHORT_TEXT)
    && Array.isArray(value.skills)
    && value.skills.length <= SKILLS.size
    && value.skills.every(skill => typeof skill === 'string' && SKILLS.has(skill))
    && isProgression(value.progression)
    && (value.sourceUrl === undefined || value.sourceUrl === null || (typeof value.sourceUrl === 'string' && isSafeHttpUrl(value.sourceUrl)))
}

export function getIncompleteGameFields(game: Game): string[] {
  const fields: string[] = []
  if (!game.title.trim()) fields.push('Title')
  if (!game.startingPosition.trim()) fields.push('Starting position')
  if (!game.players.length) fields.push('At least one player task')
  game.players.forEach((player, index) => {
    if (!player.role.trim()) fields.push(`Player ${index + 1} role`)
    if (!player.winCondition.trim() && !player.objective.trim()) fields.push(`Player ${index + 1} win condition`)
  })
  return fields
}

export function isCategoryMeta(value: unknown): value is CategoryMeta {
  return isRecord(value)
    && hasOnlyKeys(value, CATEGORY_KEYS)
    && isNonEmptyString(value.label)
    && isNonEmptyString(value.emoji, 32)
    && isNonEmptyString(value.color, 64)
    && isBoundedString(value.description, 1000)
    && (value.image === undefined || isBoundedString(value.image, 512))
    && (value.subcategories === undefined || isStringArray(value.subcategories, MAX_LIST_ITEMS, MAX_SHORT_TEXT))
}

export function isCategoryKey(value: unknown): value is string {
  return isNonEmptyString(value, 100) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
}

export function parseGamePayload(value: string): Game | null {
  try {
    const parsed: unknown = JSON.parse(value)
    return isGame(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function parseCategoryPayload(value: string): CategoryMeta | null {
  try {
    const parsed: unknown = JSON.parse(value)
    return isCategoryMeta(parsed) ? parsed : null
  } catch {
    return null
  }
}
