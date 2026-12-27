import { FORMER_TITLES } from './data/formerTitles'
import type { ArchiveGame } from './finderIndex'
import { loadOnce } from './pageLoad'
import type { Game } from './types'

/** The games of the full archive. The build puts them in one file (vite.config.ts). */
export const loadArchive = loadOnce(async (): Promise<ArchiveGame[]> => {
  const response = await fetch('/archive/all.json')
  if (!response.ok) throw new Error('Unable to load the full archive.')
  const archive = await response.json() as ArchiveGame[]
  for (const { game, formerTitle } of archive) if (formerTitle) FORMER_TITLES[game.id] = formerTitle
  return archive
})

const requests = new Map<string, Promise<Game | null>>()

async function fetchArchivedGame(id: string): Promise<Game | null> {
  const response = await fetch(`/archive/${encodeURIComponent(id)}.json`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Unable to load an older game. Please try again.')
  const { game, formerTitle } = await response.json() as { game: Game; formerTitle?: string }
  if (formerTitle) FORMER_TITLES[id] = formerTitle
  return game
}

/** A game outside the library, for seminars and older sessions; null when there is none. The build writes one file per game (vite.config.ts). */
export function loadArchivedGame(id: string): Promise<Game | null> {
  if (id.startsWith('custom-')) return Promise.resolve(null)
  let request = requests.get(id)
  if (!request) {
    request = fetchArchivedGame(id)
    requests.set(id, request)
    request.catch(() => requests.delete(id)) // so that it can be tried again
  }
  return request
}
