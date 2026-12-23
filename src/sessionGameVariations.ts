import type { Game, SessionGame } from './types.ts'
import { normalizeGameTitles } from './gameTitles'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedTaskFocus, getPresentedTaskObjective, getSourceDocumentRationale } from './sourceDocumentPresentation'

/** Catalogue ID for a stored session slot. This library still has every game its own sessions replaced elsewhere, such as Seated Handfight. */
export function sessionCatalogueGameId(id: string): string {
  return id
}

export function resolveSessionGame(slot: SessionGame, games: ReadonlyMap<string, Game>): Game | undefined {
  if (slot.kind === 'technique') return undefined
  const id = sessionCatalogueGameId(slot.gameId)
  if (slot.variation) return normalizeGameTitles(slot.variation)
  const libraryGame = games.get(id)
  return slot.snapshot ? normalizeGameTitles(slot.snapshot) : libraryGame
}

export function cloneSessionGame(slot: SessionGame): SessionGame {
  return { ...slot, ...(slot.variation ? { variation: structuredClone(slot.variation) } : {}), ...(slot.snapshot ? { snapshot: structuredClone(slot.snapshot) } : {}) }
}

/** Session slots keep only an ID, so games outside the library carry their own copy into the Class Builder. */
export function embedArchivedGames(slots: readonly SessionGame[], libraryIds: ReadonlySet<string>, archived: ReadonlyMap<string, Game>): SessionGame[] {
  return slots.map(slot => {
    const game = slot.kind === 'technique' || slot.variation || slot.snapshot || libraryIds.has(slot.gameId) ? undefined : archived.get(slot.gameId)
    return game ? { ...slot, variation: createSessionGameVariation(game) } : slot
  })
}

/** Capture the instructions coaches actually see, before detaching from seed overlays. */
export function createSessionGameVariation(game: Game): Game {
  return {
    ...structuredClone(game),
    id: `session-variation-${crypto.randomUUID()}`,
    progression: null,
    instructionsEdited: true,
    constraints: [...getPresentedSharedConstraints(game)],
    taskFocus: getPresentedGameTaskFocus(game),
    designRationale: getSourceDocumentRationale(game),
    players: game.players.map((player, index) => ({
      ...structuredClone(player),
      objective: getPresentedTaskObjective(game, index),
      winCondition: player.winCondition.trim() || getPresentedTaskObjective(game, index),
      taskFocus: [...getPresentedTaskFocus(game, index)],
    })),
  }
}

export function replaceSessionVariationWithGame(slots: SessionGame[], sourceId: string, game: Game): SessionGame[] {
  return slots.map(slot => {
    if (slot.gameId !== sourceId) return slot
    const { variation: _variation, snapshot: _snapshot, ...rest } = slot
    return { ...rest, gameId: game.id }
  })
}

export function createLibraryGameFromVariation(variation: Game): Game {
  return { ...structuredClone(variation), id: `custom-variation-${crypto.randomUUID()}`, progression: null,
    level: variation.level,
  }
}

/** Change only fields exposed by the session editor; preserve the source identity and taxonomy. */
export function updateLibraryGameFromVariation(source: Game, variation: Game): Game {
  return { ...structuredClone(source), title: variation.title, level: variation.level, type: variation.type,
    startingPosition: variation.startingPosition, players: structuredClone(variation.players),
    constraints: [...variation.constraints], taskFocus: [...(variation.taskFocus ?? [])],
    designRationale: variation.designRationale ?? '', instructionsEdited: true,
    roundOutcome: variation.roundOutcome, progressionNotes: variation.progressionNotes,
  }
}

/** JSON key order is not a content revision. */
export function sameGameContent(left: Game, right: Game): boolean {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical)
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]))
    return value
  }
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right))
}
