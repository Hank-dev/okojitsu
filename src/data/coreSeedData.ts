import { SEED_GAMES } from './seedCatalogueData'
import { SIMPLIFIED_SECTIONS } from '../finderCuration'
import seminarsData from './seminars.json'
import { ARCHIVED_SEED_GAMES } from './archivedSeedData'
import { findRemovedSeriesGames } from '../seriesSteps'
import type { Game } from '../types'

// Replaced at Vite build time with a lean pre-normalized ~174-game JSON bundle
// covering every Simplified playbook entry and every Seminar breakdown game.
const coreIds = new Set<string>()
for (const section of SIMPLIFIED_SECTIONS) {
  for (const item of section.items) {
    if (item.kind === 'series') {
      for (const id of item.stepIds) coreIds.add(id)
    } else {
      coreIds.add(item.gameId)
      if (item.preferIds) for (const id of item.preferIds) coreIds.add(id)
    }
  }
}
for (const seminar of seminarsData as Array<{ blocks?: Array<{ kind?: string; gameId?: string }> }>) {
  for (const block of seminar.blocks ?? []) {
    if (block.kind === 'game' && block.gameId) coreIds.add(block.gameId)
  }
}

export const CORE_SEED_GAMES: Game[] = SEED_GAMES.filter(game => coreIds.has(game.id))

/** Games outside the library that still show as steps in a series. */
export const REMOVED_SERIES_GAMES: Game[] = findRemovedSeriesGames(SEED_GAMES, ARCHIVED_SEED_GAMES)
