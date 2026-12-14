import type { Game } from '../types'

// Lazily loads and normalizes seed games on the server without pulling UI-only
// finder curation modules (finderCuration.ts / guardGroups.ts) into Worker cold starts.

type SeedIndex = {
  games: Game[]
  byId: Map<string, Game>
}

let cachedIndexPromise: Promise<SeedIndex> | null = null

async function loadSeedIndex(): Promise<SeedIndex> {
  if (!cachedIndexPromise) {
    cachedIndexPromise = (async () => {
      const [
        { default: gamesData },
        { RETIRED_SEED_GAMES },
        { inferGameSubcategory, normalizeGameTaxonomy },
        { normalizeGameTitles },
      ] = await Promise.all([
        import('../data/games.json'),
        import('../retiredGames'),
        import('../gameSubcategories'),
        import('../gameTitles'),
      ])

      const games: Game[] = []
      const byId = new Map<string, Game>()
      for (const raw of gamesData as Game[]) {
        if (Object.hasOwn(RETIRED_SEED_GAMES, raw.id)) continue
        const taxonomy = normalizeGameTaxonomy(raw)
        const normalized = normalizeGameTitles({
          ...taxonomy,
          subcategory: taxonomy.subcategory === undefined
            ? inferGameSubcategory(taxonomy)
            : taxonomy.subcategory.trim(),
        })
        games.push(normalized)
        byId.set(normalized.id, normalized)
      }
      return { games, byId }
    })()
  }
  return cachedIndexPromise
}

export async function getSeedGames(): Promise<Game[]> {
  return (await loadSeedIndex()).games
}

export async function getSeedGameById(id: string): Promise<Game | undefined> {
  return (await loadSeedIndex()).byId.get(id)
}

export async function isSeedGameId(id: string): Promise<boolean> {
  return (await loadSeedIndex()).byId.has(id)
}
