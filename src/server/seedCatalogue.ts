import type { Game } from '../types'

// Lazily loads and normalizes seed games on the server without pulling UI-only
// finder curation modules (finderCuration.ts / guardGroups.ts) into Worker cold starts.

type SeedIndex = {
  games: Game[]
  byId: Map<string, Game>
  allSeedIds: Set<string>
}

let cachedIndexPromise: Promise<SeedIndex> | null = null
let cachedRetiredIdsPromise: Promise<ReadonlySet<string>> | null = null

/** Loads only the retired seed ID map without pulling games.json into Worker memory. */
export async function getRetiredSeedGameIds(): Promise<ReadonlySet<string>> {
  if (!cachedRetiredIdsPromise) {
    cachedRetiredIdsPromise = import('../retiredGames').then(({ RETIRED_SEED_GAMES }) => new Set(Object.keys(RETIRED_SEED_GAMES)))
  }
  return cachedRetiredIdsPromise
}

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
      const allSeedIds = new Set<string>()
      for (const raw of gamesData as Game[]) {
        allSeedIds.add(raw.id)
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
      return { games, byId, allSeedIds }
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

export async function isAnySeedGameId(id: string): Promise<boolean> {
  return (await loadSeedIndex()).allSeedIds.has(id)
}
