import type { Game } from './types'

/** Games are stored with the ecological name of a leg position ("straight entanglement"). `ashi` shows the short name, `eco` also explains the position. */
export type PositionNames = 'ashi' | 'eco'

const DESCRIPTIONS: Readonly<Record<string, string>> = {
  straight: 'a foot and a knee on the hip',
  outside: 'both feet outside the hip',
  inside: 'both feet between the knees and the caught leg reaped hard across',
  cross: 'the caught leg crossed over the body and both feet between the knees',
  'double trouble': 'cross entanglement with control of the second leg',
}

/** Stored wording that only helps next to the explanations, and what the ashi version says instead. */
const ASHI_WORDING: readonly (readonly [stored: string, ashi: string])[] = [
  ['Get to cross entanglement and control their second leg, in any order.', 'Get to cross entanglement and control their second leg.'],
]

const KIND = '(?:straight|outside|inside|cross)'
/** One position or a list of them: "outside entanglement", "a straight or outside entanglement". */
const POSITION = new RegExp(`\\b(${KIND}(?:, ${KIND})*(?:,? or ${KIND})?) (?:entanglement|ashi)\\b(?! \\()|\\bdouble trouble\\b(?! \\()`, 'gi')

function renameText(text: string, names: PositionNames, explained: Set<string>): string {
  const wording = names === 'ashi' ? ASHI_WORDING.reduce((result, [stored, ashi]) => result.replace(stored, ashi), text) : text
  return wording.replace(POSITION, (match: string, kinds: string | undefined) => {
    if (names === 'ashi') return kinds ? `${kinds} ashi` : match
    const found = kinds ? kinds.toLowerCase().split(/, or |, | or /) : ['double trouble']
    const name = kinds ? `${kinds} entanglement` : match
    if (found.every(kind => explained.has(kind))) return name
    for (const kind of found) explained.add(kind)
    const descriptions = found.map(kind => DESCRIPTIONS[kind])
    const last = descriptions.pop()
    return `${name} (${descriptions.length ? `${descriptions.join(', ')}, or ${last}` : last})`
  })
}

const cache: Record<PositionNames, WeakMap<Game, Game>> = { ashi: new WeakMap(), eco: new WeakMap() }

/** The game with its leg positions named one way, for display only. Titles always keep the ashi name. Each position is explained the first time it is mentioned. */
export function withPositionNames(game: Game, names: PositionNames): Game {
  const known = cache[names].get(game)
  if (known) return known
  const explained = new Set<string>()
  const rename = (text: string) => renameText(text, names, explained)
  const optional = (text: string | undefined) => text && rename(text)
  // Same order as on the page, so the explanation comes where the coach reads the name first.
  const shown: Game = {
    ...game,
    startingPosition: rename(game.startingPosition),
    players: game.players.map(player => {
      const winCondition = rename(player.winCondition)
      const objective = player.objective === player.winCondition ? winCondition : rename(player.objective)
      return { ...player, winCondition, objective, ...(player.taskFocus && { taskFocus: player.taskFocus.map(rename) }), constraints: player.constraints.map(rename) }
    }),
    constraints: game.constraints.map(rename),
    ...(game.taskFocus && { taskFocus: game.taskFocus.map(rename) }),
    ...(game.roundOutcome && { roundOutcome: optional(game.roundOutcome) }),
    ...(game.progressionNotes && { progressionNotes: optional(game.progressionNotes) }),
    ...(game.designRationale && { designRationale: optional(game.designRationale) }),
  }
  cache[names].set(game, shown)
  return shown
}

/** Whether the two ways of naming positions give this game different text. */
export function hasPositionNames(game: Game): boolean {
  return JSON.stringify(withPositionNames(game, 'ashi')) !== JSON.stringify(withPositionNames(game, 'eco'))
}
