import { PINNING_GROUPS } from './pinningGroups'
import type { Game } from './types'

export const PINNING_OBJECTIVES = Object.keys(PINNING_GROUPS)
export const PINNING_START_LABELS = [
  'Mount',
  'Side control',
  'North–south',
  'Chest-to-back',
  'Turtle or grounded ride',
  'Chest-to-chest, alignment open',
  'Side-facing hip grip',
  'Seated opponent',
  'Mixed starts',
  'Other or unspecified start',
] as const
export const MOUNT_START = PINNING_START_LABELS[0]
export const MOUNT_GRIP_LABELS = ['Underhooks', 'Wrist control', 'No established grip', 'Other or unspecified grip'] as const

const seedIndex = new Map<string, { objective: string; variation: string }>()
for (const [objective, variations] of Object.entries(PINNING_GROUPS)) {
  for (const [variation, ids] of Object.entries(variations)) {
    for (const id of ids) seedIndex.set(id, { objective, variation })
  }
}

// Custom games use their stated top-player goal. Preserve manual tags as a fallback.
export function getPinningObjective(game: Game): string | undefined {
  const indexed = seedIndex.get(game.id)
  if (indexed) return indexed.objective
  const top = game.players[0]
  const goal = [top?.objective, top?.winCondition, game.roundOutcome?.split(/\b(?:bottom|defender|defending player)\b/i)[0]].join(' ')
  if (/\b(?:submit|submission|tap|strangle)\b/i.test(goal.replace(/\bsubmission (?:setup|threat|position)\b/gi, ''))) return 'Finish a submission'
  if (/\b(?:figure[ -]four|head[ -]and[ -]arm|precursor|arm[ -]?lock|submission (?:setup|threat))\b/i.test(goal)) return 'Build or hold a submission setup'
  if (/\b(?:break[ -]?down|hips? (?:down|to (?:the )?mat)|stop (?:the )?stand[ -]?up)\b/i.test(goal)) return 'Break down a base'
  if (/\b(?:transition|advance|move between)\b[^.!?]{0,45}\b(?:pins?|mount|side control|back control)/i.test(goal)) return 'Advance through pins'
  if (/\b(?:maintain|hold|keep)\b[^.!?]{0,35}\b(?:pin|underhooks?|chest contact)\b|\bstay on top\b/i.test(goal)) return 'Hold a pin'
  if (/\b(?:pin|under (?:the |both |one )?elbows?|cover (?:the )?hips)\b/i.test(goal)) return 'Build or complete a pin'
  return undefined
}

export function getPinningVariations(game: Game, objective: string): readonly string[] {
  const indexed = seedIndex.get(game.id)
  if (indexed?.objective === objective) return [indexed.variation]
  if (objective !== 'Build or hold a submission setup') return []
  const top = game.players[0]
  const goal = [top?.objective, top?.winCondition, game.title].join(' ')
  if (/\bfigure[ -]four\b/i.test(goal)) return ['Figure-four grip']
  if (/\bhead[ -]and[ -]arm\b/i.test(goal)) return ['Head-and-arm or chest-to-back']
  if (/\brear strangle\b/i.test(goal)) return ['Rear strangle setup']
  return ['Arm-lock or a choice of setups']
}

const startRules = [
  [MOUNT_START, /(?<!back )\bmount(?:ed)?\b/i, /^(?:mount\b|.*\bfrom mount\b)/i],
  ['Side control', /\bside[ -]control\b|\bperpendicular\b(?![^.]*north)/i, /^side control\b/i],
  ['North–south', /\bnorth[\s–-]south\b/i, /\b(?:from|and) north[\s–-]south\b/i],
  ['Chest-to-back', /\bchest[ -]to[ -]back\b|\bback (?:mount|control)\b|\b(?:on|behind) (?:the |their |partner's )?back with hooks\b|\bon partner's back\b/i, /\bfrom (?:the )?back\b/i],
  ['Turtle or grounded ride', /\ball fours\b|\bturtle\b|\breferee position\b|\bgrounded\b|\bbased up\b/i, /\briding bottom position\b/i],
  ['Side-facing hip grip', /\b(?:on (?:their |the |one |his |her )?side|side[ -]facing)\b.*\b(?:hip|waist)|\b(?:hip|waist).*\bon (?:their |the |one |his |her )?side\b/i, /\b(?:hips to shoulders|complet(?:e|ing) (?:the )?(?:full )?pin from side|segmentation game - clearing hands to shoulders)\b/i],
  ['Chest-to-chest, alignment open', /\bchest[ -]to[ -]chest\b/i, /\bchest[ -]to[ -]chest start\b/i],
  ['Seated opponent', /\b(?:partner|opponent) starts seated\b/i, /\bseated opponent\b/i],
] as const

export function getPinningStarts(game: Game): readonly string[] {
  if (game.category !== 'pinning') return []
  const setup = game.startingPosition.split(/\b(?:first goal|first task|bottom player wins|top player wins|then works? to)\b/i)[0]
  const starts = startRules.filter(([, pattern, title]) => pattern.test(setup) || title.test(game.title)).map(([label]) => label)
  const alternates = /\b(?:various|any (?:alignment|orientation)|alternat\w+|var(?:y|ies) each|or chest[ -]to[ -]back)\b/i.test(setup)
  const specific = starts.filter(start => start !== 'Chest-to-chest, alignment open' || starts.length === 1 || (alternates && !starts.includes(MOUNT_START) && !starts.includes('Side control')))
  if (alternates || specific.length > 1) return [...specific, 'Mixed starts']
  return specific.length ? specific : ['Other or unspecified start']
}

export function getMountGrip(game: Game): typeof MOUNT_GRIP_LABELS[number] {
  const setup = game.startingPosition
  if (/\bwrist(?:s| control| pin)\b/i.test(setup)) return 'Wrist control'
  if (/\b(?:no|without) (?:established |initial )?(?:grips?|underhooks?|connected hands|under[ -]elbow|connections?)\b|\belbows (?:tucked|against)\b/i.test(setup) || /\bno grips\b/i.test(game.title)) return 'No established grip'
  if (/\bunderhooks?\b|\bunder(?:neath)? (?:one |both |an? |the |partner's |bottom player's )*(?:elbows?|arm)\b/i.test(setup)) return 'Underhooks'
  return 'Other or unspecified grip'
}
