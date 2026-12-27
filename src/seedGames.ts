import { normalizeGameTitles } from './gameTitles'
import { normalizeLegacyGame } from './legacyCategories'
import { ARCHIVE_GAMES, RETIRED_SEED_GAMES } from './retiredGames'
import { findRemovedSeriesGames } from './seriesSteps'
import type { Game } from './types'

/**
 * Splits games.json into the library and the games kept out of it. Among those, some still show as steps in a series, and
 * the full archive shows a selection.
 * The site does this once, when it is built (vite.config.ts); tests do it as they run.
 */
export function splitSeedGames(raw: readonly Game[]) {
  const games = raw.map(game => normalizeGameTitles(normalizeLegacyGame(game)))
  const library = games.filter(game => !Object.hasOwn(RETIRED_SEED_GAMES, game.id))
  const archived = games.filter(game => Object.hasOwn(RETIRED_SEED_GAMES, game.id))
  const archiveIds = new Set(ARCHIVE_GAMES)
  return {
    library,
    archived,
    removedSeriesGames: findRemovedSeriesGames(library, archived),
    archive: archived.filter(game => archiveIds.has(game.id)),
  }
}
