import { getManualGameSubcategories } from './gameSubcategories'
import { PASSING_GROUPS, REVIEWED_PASSING_STARTS } from './passingGroups'
import type { Game } from './types'

export const PASSING = 'guard-passing'
export const PASSING_OBJECTIVES = Object.keys(PASSING_GROUPS)

const startLabels = {
  supine: 'Supine open guard',
  seated: 'Seated guard or shin-to-shin',
  stacked: 'Stacked or folded legs',
  inside: 'Inside knee line or headquarters',
  outside: 'Outside knee line',
  under: 'Under the legs or behind the feet',
  kneeling: 'Both knees down in front',
  closed: 'Closed guard',
  shield: 'Knee shield or reverse De La Riva',
  half: 'Half guard without a knee shield',
  hips: 'Past the knees or connected at the hips',
  dogfight: 'Dogfight or turtle',
  grip: 'Wrist grip, open guard setup',
  open: 'Open or chosen start',
} satisfies Record<keyof typeof REVIEWED_PASSING_STARTS, string>

const otherStart = 'Other or unspecified start'
export const PASSING_START_LABELS = [...Object.values(startLabels), otherStart]

const reviewedGroups = new Map<string, { objective: string; variation: string }>()
for (const [objective, variations] of Object.entries(PASSING_GROUPS)) {
  for (const [variation, ids] of Object.entries(variations)) {
    for (const id of ids) reviewedGroups.set(id, { objective, variation })
  }
}

const reviewedStarts = new Map<string, string[]>()
for (const key of Object.keys(REVIEWED_PASSING_STARTS) as Array<keyof typeof REVIEWED_PASSING_STARTS>) {
  for (const id of REVIEWED_PASSING_STARTS[key]) {
    const existing = reviewedStarts.get(id) ?? []
    reviewedStarts.set(id, [...existing, startLabels[key]])
  }
}

export function getPassingObjectives(game: Game): string[] {
  if (game.category !== PASSING) return []
  const manual = getManualGameSubcategories(game)
  const explicitObjectives = manual.filter(label => Object.hasOwn(PASSING_GROUPS, label))
  if (explicitObjectives.length) return explicitObjectives
  const reviewed = reviewedGroups.get(game.id)
  return reviewed ? [reviewed.objective] : manual
}

export function getPassingVariations(game: Game, objective: string): readonly string[] {
  const reviewed = reviewedGroups.get(game.id)
  return reviewed && objective === reviewed.objective && getPassingObjectives(game).includes(objective)
    ? [reviewed.variation]
    : []
}

const startRules = [
  [startLabels.seated, /\b(?:seated|shin[ -]to[ -]shin)\b/i],
  [startLabels.stacked, /\b(?:stacked|stack position|legs folded|folded legs)\b/i],
  [startLabels.inside, /\bheadquarters\b|\b(?:leg|knee) (?:in the middle|between|inside)\b/i],
  [startLabels.outside, /\boutside\b[^.!?]{0,30}\b(?:knee|leg)s?\b/i],
  [startLabels.under, /\b(?:double unders|under the legs|behind (?:the |their |partner's )?(?:knees|feet|ankles))\b/i],
  [startLabels.closed, /\bclosed guard\b/i],
  [startLabels.shield, /\b(?:knee shield|reverse de la riva)\b/i],
  [startLabels.kneeling, /\b(?:double knees down|both knees down)\b/i],
  [startLabels.hips, /\bpast (?:the |their )?knees\b|\b(?:locked|connected) around (?:the |their )?(?:hips|waist)\b/i],
  [startLabels.dogfight, /\b(?:dogfight|turtle|all fours)\b/i],
] as const

export function getPassingStarts(game: Game): readonly string[] {
  if (game.category !== PASSING) return []
  const reviewed = reviewedStarts.get(game.id)
  if (reviewed) return reviewed
  const setup = game.startingPosition.split(/\b(?:then|wins? by|the goal is|works? to)\b/i)[0]
  const starts: string[] = startRules.filter(([, pattern]) => pattern.test(setup)).map(([label]) => label)
  if (/\bhalf guard\b/i.test(setup) && !starts.includes(startLabels.shield)) starts.push(startLabels.half)
  if (starts.length) return starts
  if (/\b(?:supine|belly up|lying on (?:their |the )?back)\b/i.test(setup)) return [startLabels.supine]
  return [otherStart]
}
