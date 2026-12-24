import type { Game, SessionGame, SessionPlan } from './types'
import { getPresentedSharedConstraints, getPresentedTaskObjective, getPresentedWinCondition } from './sourceDocumentPresentation'

export type SeminarBlockFilter = 'all' | 'games' | 'notes'

export interface SeminarNoteBlock {
  id: string
  kind: 'note'
  label: string
  title: string
  timestampSeconds?: number
  body: string[]
  takeaways?: string[]
  quote?: string
}

export interface SeminarGameBlock {
  id: string
  kind: 'game'
  gameNumber: number
  gameId: string
  label?: string
  title?: string
  timestampSeconds?: number
  setupNote?: string
  coachCues?: string[]
}

export interface SeminarQaBlock {
  id: string
  kind: 'qa'
  topic: string
  question: string
  timestampSeconds?: number
  answer: string[]
  takeaways?: string[]
}

export type SeminarBlock = SeminarNoteBlock | SeminarGameBlock | SeminarQaBlock

export interface SeminarRelatedLink {
  label: string
  url: string
}

export interface Seminar {
  id: string
  title: string
  coach: string
  location?: string
  date?: string
  duration: string
  sourceUrl: string
  videoId?: string
  summary: string
  themes: string[]
  relatedLinks?: SeminarRelatedLink[]
  blocks: SeminarBlock[]
}

export function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  const pad = (value: number) => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`
}

export function seminarVideoUrl(seminar: Pick<Seminar, 'sourceUrl' | 'videoId'>, timestampSeconds?: number): string {
  if (typeof timestampSeconds === 'number' && Number.isFinite(timestampSeconds) && timestampSeconds >= 0) {
    if (seminar.videoId) {
      return `https://www.youtube.com/watch?v=${encodeURIComponent(seminar.videoId)}&t=${Math.floor(timestampSeconds)}s`
    }
    try {
      const url = new URL(seminar.sourceUrl)
      url.searchParams.set('t', `${Math.floor(timestampSeconds)}s`)
      return url.toString()
    } catch {
      return seminar.sourceUrl
    }
  }
  return seminar.sourceUrl
}

export function countSeminarBlocks(seminar: Seminar) {
  let games = 0
  let notes = 0
  let qa = 0
  for (const block of seminar.blocks) {
    if (block.kind === 'game') games += 1
    else if (block.kind === 'note') notes += 1
    else qa += 1
  }
  return { total: seminar.blocks.length, games, notes, qa }
}

export function getSeminarGameBlocks(seminar: Seminar): SeminarGameBlock[] {
  return seminar.blocks.filter((block): block is SeminarGameBlock => block.kind === 'game')
}

export function resolveSeminarGames(seminar: Seminar, gameById: ReadonlyMap<string, Game>): (Game | undefined)[] {
  return getSeminarGameBlocks(seminar).map(block => gameById.get(block.gameId))
}

export interface SeminarGameAppearance {
  seminarId: string
  seminarTitle: string
  coach: string
  blockId: string
  gameNumber: number
  label?: string
  timestampSeconds?: number
  timestampLabel?: string
  videoUrl: string
  setupNote?: string
  coachCues: string[]
}

export interface SeminarSearchGroup {
  seminar: Seminar
  blocks: SeminarBlock[]
}

function normalizeSearchText(value: string): string {
  return value.toLowerCase().replace(/[-–—]/g, ' ')
}

function tokenizeQuery(query: string): string[] {
  return normalizeSearchText(query).trim().split(/\s+/).filter(Boolean)
}

function blockSearchText(block: SeminarBlock, gameById: ReadonlyMap<string, Game>): string {
  if (block.kind === 'note') {
    return [block.label, block.title, ...block.body, ...(block.takeaways ?? []), block.quote ?? ''].join(' ')
  }
  if (block.kind === 'qa') {
    return [block.topic, block.question, ...block.answer, ...(block.takeaways ?? [])].join(' ')
  }
  const game = gameById.get(block.gameId)
  const playerText = game
    ? game.players.flatMap((player, index) => [
        player.role,
        getPresentedTaskObjective(game, index),
        getPresentedWinCondition(game, index),
        ...player.constraints,
      ])
    : []
  const sharedConstraints = game ? getPresentedSharedConstraints(game) : []
  return [
    `game ${block.gameNumber}`,
    block.label ?? '',
    block.title ?? '',
    block.setupNote ?? '',
    ...(block.coachCues ?? []),
    game?.title ?? '',
    game?.startingPosition ?? '',
    game?.roundOutcome ?? '',
    ...playerText,
    ...sharedConstraints,
  ].join(' ')
}

export function filterSeminarBlocks(
  blocks: SeminarBlock[],
  filter: SeminarBlockFilter,
  query: string,
  gameById: ReadonlyMap<string, Game>,
  seminarContextText = '',
): SeminarBlock[] {
  const byKind = blocks.filter(block => {
    if (filter === 'games') return block.kind === 'game'
    if (filter === 'notes') return block.kind === 'note' || block.kind === 'qa'
    return true
  })
  const tokens = tokenizeQuery(query)
  if (!tokens.length) return byKind
  const normalizedContext = seminarContextText ? normalizeSearchText(seminarContextText) : ''
  return byKind.filter(block => {
    const haystack = normalizedContext
      ? `${normalizedContext} ${normalizeSearchText(blockSearchText(block, gameById))}`
      : normalizeSearchText(blockSearchText(block, gameById))
    return tokens.every(token => haystack.includes(token))
  })
}

export function searchAllSeminars(
  seminars: readonly Seminar[],
  filter: SeminarBlockFilter,
  query: string,
  gameById: ReadonlyMap<string, Game>,
): SeminarSearchGroup[] {
  if (!tokenizeQuery(query).length) return []
  const groups: SeminarSearchGroup[] = []
  for (const seminar of seminars) {
    const context = [seminar.title, seminar.coach, seminar.location ?? '', ...seminar.themes].join(' ')
    const blocks = filterSeminarBlocks(seminar.blocks, filter, query, gameById, context)
    if (blocks.length > 0) groups.push({ seminar, blocks })
  }
  return groups
}

export function buildSeminarGameIndex(seminars: readonly Seminar[]): ReadonlyMap<string, SeminarGameAppearance[]> {
  const index = new Map<string, SeminarGameAppearance[]>()
  for (const seminar of seminars) {
    for (const block of seminar.blocks) {
      if (block.kind !== 'game') continue
      const entry: SeminarGameAppearance = {
        seminarId: seminar.id,
        seminarTitle: seminar.title,
        coach: seminar.coach,
        blockId: block.id,
        gameNumber: block.gameNumber,
        label: block.label,
        timestampSeconds: block.timestampSeconds,
        timestampLabel: typeof block.timestampSeconds === 'number' ? formatTimestamp(block.timestampSeconds) : undefined,
        videoUrl: seminarVideoUrl(seminar, block.timestampSeconds),
        setupNote: block.setupNote,
        coachCues: block.coachCues ?? [],
      }
      const list = index.get(block.gameId)
      if (list) list.push(entry)
      else index.set(block.gameId, [entry])
    }
  }
  return index
}

export function buildSeminarSearchTextByGameId(
  appearances: ReadonlyMap<string, SeminarGameAppearance[]>,
): ReadonlyMap<string, string> {
  const searchByGameId = new Map<string, string>()
  for (const [gameId, items] of appearances) {
    const text = items
      .flatMap(item => [
        item.coach,
        item.seminarTitle,
        item.label ?? '',
        item.setupNote ?? '',
        ...item.coachCues,
      ])
      .filter(Boolean)
      .join(' ')
    if (text) searchByGameId.set(gameId, text)
  }
  return searchByGameId
}

export function buildSessionPlanFromSeminar(
  seminar: Seminar,
  gameById: ReadonlyMap<string, Game>,
  date = new Date().toISOString().slice(0, 10),
): SessionPlan {
  const gameBlocks = getSeminarGameBlocks(seminar)
  const slots: SessionGame[] = []
  for (const block of gameBlocks) {
    const game = gameById.get(block.gameId)
    if (!game) continue
    const notes = [block.setupNote, ...(block.coachCues ?? [])].filter(Boolean).join(' ')
    slots.push({
      gameId: game.id,
      duration: 8,
      ...(notes ? { notes } : {}),
    })
  }
  const totalDuration = slots.reduce((sum, slot) => sum + slot.duration, 0)
  return {
    id: `seminar-${seminar.id}`,
    title: `${seminar.title} — Class Plan`,
    date,
    duration: totalDuration || 60,
    level: 'intermediate',
    focus: seminar.themes.slice(0, 3).join(' · ') || seminar.title,
    games: slots,
    notes: `${seminar.coach} — ${seminar.title} (${seminar.sourceUrl})\n\n${seminar.summary}`,
  }
}
