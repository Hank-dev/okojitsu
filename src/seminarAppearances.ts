import {
  buildSeminarGameIndex,
  buildSeminarSearchTextByGameId,
  type Seminar,
  type SeminarGameAppearance,
} from './seminars'

type SeminarIndexCache = {
  appearances: ReadonlyMap<string, SeminarGameAppearance[]>
  searchTextByGameId: ReadonlyMap<string, string>
}

let cached: SeminarIndexCache | null = null
let pending: Promise<SeminarIndexCache> | null = null

export function getCachedSeminarAppearances(): ReadonlyMap<string, SeminarGameAppearance[]> | null {
  return cached?.appearances ?? null
}

export function getCachedSeminarSearchText(): ReadonlyMap<string, string> | null {
  return cached?.searchTextByGameId ?? null
}

/** Lazily loads seminars.json once so initial Home/Theory/Coaching bundles stay lean. */
export function loadSeminarIndex(): Promise<SeminarIndexCache> {
  if (cached) return Promise.resolve(cached)
  if (!pending) {
    pending = import('./data/seminars.json')
      .then(mod => {
        const seminars = (mod.default ?? mod) as Seminar[]
        const appearances = buildSeminarGameIndex(seminars)
        const searchTextByGameId = buildSeminarSearchTextByGameId(appearances)
        cached = { appearances, searchTextByGameId }
        return cached
      })
      .catch(error => {
        pending = null
        throw error
      })
  }
  return pending
}
