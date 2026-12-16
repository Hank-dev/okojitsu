import gamesData from './data/games.json'
import { normalizeLegacyGame } from './gameCatalogue'
import { handLockFamilies } from './wrestlingHandLocks'
import {
  rearWaistOffBalanceGames,
  reviewedWrestlingGoals,
  singleLegHoldGameIds,
  WRESTLING_CONNECTION_GOAL,
  wrestlingFamilies,
} from './wrestlingCatalogue'
import type { Game } from './types'

export { rearWaistOffBalanceGames, reviewedWrestlingGoals, WRESTLING_CONNECTION_GOAL, wrestlingFamilies }

const archivedListings = [
  ['standard-jj-0654-over-under-hand-fight-to-connection', 'standard-jj-0663-over-under-to-close-hand-connection'],
  ['standard-jj-0728-2v1-hand-fight-to-underhook', 'standard-jj-0093-hand-fight-to-underhook-game'],
  ['standard-jj-0622-hand-fight-with-win-conditions-underhook-or-leg-pick', 'standard-jj-0021-hand-fight-with-progression-game'],
  ['greg-bteam-stay-connected', 'standard-jj-0303-alternating-connection-points-game'],
  ['standard-jj-0823-head-or-hand-conditions-to-head-leg-connection-week-26-refresh', 'standard-jj-0829-head-hand-condition-to-connection-game'],
  ['standard-jj-0823-head-or-hand-conditions-to-head-leg-connection-week-26-refresh', 'standard-jj-0835-head-leg-connection-game-standing'],
]

function gameplay(game: Game) {
  return JSON.stringify([
    game.category, game.type, game.startingPosition, game.roundOutcome ?? '', game.constraints,
    game.players.map(player => [player.role, player.objective, player.winCondition, player.constraints]),
  ])
}

type ArchiveRules = {
  singleLegHoldRules: { id: string; rules: string }[]
  reviewedListings: { originalId: string; duplicateId: string; originalRules: string; duplicateRules: string }[]
}

let cachedArchiveRules: ArchiveRules | null = null

function getArchiveRules(): ArchiveRules {
  if (cachedArchiveRules) return cachedArchiveRules
  const seedById = new Map((gamesData as Game[]).map(normalizeLegacyGame).map(game => [game.id, game]))
  cachedArchiveRules = {
    singleLegHoldRules: singleLegHoldGameIds.flatMap(id => {
      const game = seedById.get(id)
      return game ? [{ id, rules: gameplay(game) }] : []
    }),
    reviewedListings: archivedListings.flatMap(([originalId, duplicateId]) => {
      const original = seedById.get(originalId)
      const duplicate = seedById.get(duplicateId)
      return original && duplicate ? [{
        originalId, duplicateId, originalRules: gameplay(original), duplicateRules: gameplay(duplicate),
      }] : []
    }),
  }
  return cachedArchiveRules
}

// Restore a listing when its preferred game falls outside the filters or either ruleset is edited.
export function hideArchivedWrestlingDuplicates(games: Game[], search: string): Game[] {
  const { singleLegHoldRules, reviewedListings } = getArchiveRules()
  const query = search.trim().toLowerCase()
  const matching = new Map(games.map(game => [game.id, game]))
  const matchingHolds = singleLegHoldRules.flatMap(({ id, rules }) => {
    const game = matching.get(id)
    return game && gameplay(game) === rules ? [game] : []
  })
  const preferredHold = matchingHolds.find(game => game.title.toLowerCase() === query) ?? matchingHolds[0]
  const hiddenIds = new Set<string>()
  for (const game of matchingHolds) {
    if (game !== preferredHold) hiddenIds.add(game.id)
  }
  if (!query) {
    for (const { originalId, duplicateId, originalRules, duplicateRules } of reviewedListings) {
      const original = matching.get(originalId)
      const duplicate = matching.get(duplicateId)
      if (original && duplicate && gameplay(original) === originalRules && gameplay(duplicate) === duplicateRules) {
        hiddenIds.add(duplicateId)
      }
    }
  }
  return hiddenIds.size ? games.filter(game => !hiddenIds.has(game.id)) : games
}

type WrestlingBrowseRow = { game: Game; family?: { title: string; variants: Game[] } }

export function groupWrestlingGames(games: readonly Game[], groupsFirst = false): WrestlingBrowseRow[] {
  const byId = new Map(games.map(game => [game.id, game]))
  const memberIds = new Set<string>()
  const familiesByDefault = new Map<string, NonNullable<WrestlingBrowseRow['family']>>()
  for (const { title, gameIds } of [...handLockFamilies, ...wrestlingFamilies]) {
    const matches = gameIds.flatMap(id => {
      const game = byId.get(id)
      return game?.category === 'standing' ? [game] : []
    })
    const [game, ...variants] = matches
    if (!game) continue
    matches.forEach(match => memberIds.add(match.id))
    familiesByDefault.set(game.id, { title, variants })
  }
  const rows: WrestlingBrowseRow[] = games.flatMap(game => {
    const family = familiesByDefault.get(game.id)
    if (family) return [{ game, family }]
    return memberIds.has(game.id) ? [] : [{ game }]
  })
  return groupsFirst ? rows.sort((a, b) => Number(Boolean(b.family)) - Number(Boolean(a.family))) : rows
}
