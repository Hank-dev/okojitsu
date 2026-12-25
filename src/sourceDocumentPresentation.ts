import type { Game } from './types'

const TASK_FOCUS_BY_PLAYER: Readonly<Record<string, Readonly<Record<number, readonly string[]>>>> = {
  'pj-adcc-simulation': {
    0: ['Pacing, risk management, staying disciplined with hand fighting when tired'],
  },
  'seminar-segmentation-to-pin': {
    0: [
      "Remove partner's hands",
      'Get under or behind the elbows',
      'Connect to shoulders and cover hips to win',
    ],
  },
  'greg-single-leg-finish': {
    0: ['Focus on lifting the ankle as high as possible or double leg control'],
  },
  'bteam-stay-under-elbows-submit': {
    0: ['Stay under at least one elbow at all times — even a head counts'],
  },
  'woj-control-no-submit': {
    0: ['Focus on control only.'],
  },
  'alllevels-leg-entanglements': {
    0: [
      'Stay as close to partner as possible, maintain hip attachment',
      'Search for access to both legs as a precursor to heel exposure',
      "Capture the partner's toes with arm/body",
    ],
  },
  'alllevels-arm-figure-four': {
    0: [
      "Keep hips as close to partner's shoulder as possible at all times",
      'Separate the arm from everything it can touch (body, other arm, leg)',
      'Once separated: chain threats continuously (twisting lock → straight lock → strangle) — no lag time between threats',
    ],
  },
}

const TASK_OBJECTIVE_BY_PLAYER: Readonly<Record<string, Readonly<Record<number, string>>>> = {
  'pj-adcc-simulation': {
    0: 'Score via ADCC rules (takedowns, guard passes, back takes, sweeps). Submission ends the match.',
  },
  'greg-single-leg-finish': {
    0: 'Takedown (hip or knee touching the mat for 3 seconds)',
  },
  'seminar-segmentation-to-pin': {
    0: 'Chest-to-chest or chest-to-back contact · Get under both elbows with connected hands · Cover the hips',
    1: 'Get both legs back in front, or roll top player over, or stand up',
  },
  'woj-control-no-submit': {
    0: 'Try to establish and hold the Woj lock position without finishing the submission.',
  },
  'bteam-stay-under-elbows-submit': {
    0: 'Submit partner — but only while under at least one elbow. All submissions must be executed from underneath the elbow.',
  },
  'alllevels-leg-entanglements': {
    0: 'Finish a leg submission OR come up to take the back',
  },
  'alllevels-arm-figure-four': {
    0: 'Submit OR take the back',
  },
}

const SOURCE_DOCUMENT_RATIONALE_OVERRIDES: Readonly<Record<string, string>> = {
  'just-stand-up-guard-standup': 'This emerged live during the session. The design forces the top player to also monitor and prevent the stand-up, not just focus on passing. Naturally surfaces concepts like controlling the bottom leg.',
}

export function getSourceDocumentTaskFocus(gameId: string, playerIndex: number): readonly string[] {
  return TASK_FOCUS_BY_PLAYER[gameId]?.[playerIndex] ?? []
}

export function getPresentedGameTaskFocus(game: Game): string[] {
  if (game.instructionsEdited) return [...(game.taskFocus ?? [])]
  return Array.from(new Set((game.taskFocus ?? []).map(focus => focus.trim()).filter(Boolean)))
}

export function getPresentedTaskFocus(game: Game, playerIndex: number): string[] {
  if (game.instructionsEdited) return [...(game.players[playerIndex]?.taskFocus ?? [])]
  return Array.from(new Set([
    ...getSourceDocumentTaskFocus(game.id, playerIndex),
    ...(game.players[playerIndex]?.taskFocus ?? []),
  ].map(focus => focus.trim()).filter(Boolean)))
}

export function getPresentedTaskObjective(game: Game, playerIndex: number): string {
  if (game.instructionsEdited) return game.players[playerIndex]?.objective?.trim() ?? ''
  return TASK_OBJECTIVE_BY_PLAYER[game.id]?.[playerIndex]
    ?? game.players[playerIndex]?.objective?.trim()
    ?? ''
}

/** What the player should focus on to win. Empty when the win condition says it all; older games also have lines in `taskFocus`. */
export function getTaskFocusLines(game: Game, playerIndex: number): string[] {
  return Array.from(new Set([getPresentedTaskObjective(game, playerIndex), ...getPresentedTaskFocus(game, playerIndex)].filter(Boolean)))
}

/** How the player wins, or '' when there is nothing to add: older games repeat the task here or only name the round type. */
export function getPresentedWinCondition(game: Game, playerIndex: number): string {
  const win = game.players[playerIndex]?.winCondition?.trim() ?? ''
  if (win === getPresentedTaskObjective(game, playerIndex) || win === game.players[playerIndex]?.objective?.trim()) return ''
  return /^(?:no (?:terminal )?win\b|continuous\b)/i.test(win) ? '' : win
}

function withoutLifecycleLabel(constraint: string): string {
  const trimmed = constraint.trim()
  if (/^(?:the game is )?continuous(?: task| objective| game)?[.;]?$/i.test(trimmed)) return ''
  if (/^terminal(?: task| objective| game)?[.;]?$/i.test(trimmed)) return ''
  if (/^the game is continuous; there is no terminal (?:score|win condition)\.?$/i.test(trimmed)) return ''

  const withoutPrefix = trimmed.replace(/^(?:continuous|terminal)\s*[—–:-]\s*/i, '')
  if (/^no (?:win|terminal|win condition)\b/i.test(withoutPrefix)) return ''
  return withoutPrefix
}

function isGenericWinnerResetOrRoleFlip(constraint: string): boolean {
  const normalized = constraint.trim().replace(/[.]+$/, '')
  const hasOutcome = /\b(?:win|wins|winner|score|point|success|escape|fall)\b/i.test(normalized)
  const changesRoles = /\b(?:switch|swap|change)\b[^.;]*\b(?:roles?|positions?|top\s*(?:\/|to)\s*bottom)\b/i.test(normalized)
    || /\b(?:roles?|positions?|top\s*(?:\/|to)\s*bottom)\b[^.;]*\b(?:switch|swap|change)\b/i.test(normalized)
    || /\bflip(?:-flop)?\b/i.test(normalized)

  if (hasOutcome && changesRoles) return true
  if (/^switch when\b/i.test(normalized)) return true
  return /^(?:resets?\s*:\s*)?(?:start again|reset|restart)\b[^.;]*\b(?:someone wins|either player (?:wins|reaches)|a win|each win)\b/i.test(normalized)
}

export function getPresentedSharedConstraints(game: Game): string[] {
  // Explicit coach rules in adjustments and their library copies are authoritative.
  if (game.instructionsEdited || game.id.startsWith('session-variation-') || game.id.startsWith('custom-variation-')) return [...game.constraints]
  const playerConstraints = new Set(game.players.flatMap(player => player.constraints.map(constraint => constraint.trim())))
  return game.constraints
    .map(withoutLifecycleLabel)
    .filter(constraint => (
      constraint.length > 0
      && !playerConstraints.has(constraint)
      && !isGenericWinnerResetOrRoleFlip(constraint)
    ))
}

export function getSourceDocumentRationale(game: Game): string | undefined {
  if (game.instructionsEdited) return game.designRationale?.trim() || undefined
  const override = SOURCE_DOCUMENT_RATIONALE_OVERRIDES[game.id]
  if (override) return override
  return game.designRationale?.trim() || undefined
}
