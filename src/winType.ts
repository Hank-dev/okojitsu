import type { Game, WinType } from './types'

/** The two choices in the game forms. */
export const WIN_TYPE_LABELS: Readonly<Record<WinType, string>> = { terminal: 'Terminal: wins by …', continuous: 'Continuous: task …' }

/** The label of a primary line: "Wins by" (terminal) or "Task" (continuous). */
export function winLabel(type: WinType | null): string {
  return type === 'continuous' ? 'Task' : 'Wins by'
}

/** Label and line for compact cards. Continuous tasks use imperative wording ("Task: Stay behind..."); terminal -ing lines read as one sentence ("Wins by standing up."). */
export function winSentence(type: WinType | null, text: string): { label: string; text: string } {
  if (type === 'continuous') return { label: 'Task:', text }
  return /^[A-Z][a-z]*ing\b/.test(text)
    ? { label: 'Wins by', text: text[0].toLowerCase() + text.slice(1) }
    : { label: 'Wins by:', text }
}

/** How this player wins: by reaching something, or by keeping something up. Older games only say it for the whole round or in the text. */
export function getWinType(game: Game, playerIndex: number): WinType | null {
  const player = game.players[playerIndex]
  if (!player) return null
  if (player.winType) return player.winType
  const win = (player.winCondition ?? '').trim()
  if (game.type === 'continuous' || /^(?:no (?:terminal )?win|continuous)\b|\buntil the round ends\b/i.test(win)) return 'continuous'
  return game.type === 'terminal' && win ? 'terminal' : null
}

/** Sets one player's win type and keeps the round type in step: mixed when the players differ. */
export function withWinType(game: Game, playerIndex: number, winType: WinType | null): Game {
  const types = game.players.map((_, index) => index === playerIndex ? winType : getWinType(game, index))
  return {
    ...game,
    type: types[0] && types.every(type => type === types[0]) ? types[0] : 'mixed',
    players: game.players.map(({ winType: _old, ...player }, index) => types[index] ? { ...player, winType: types[index] } : player),
  }
}
