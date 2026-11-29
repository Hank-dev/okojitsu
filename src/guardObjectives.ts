import { getManualGameSubcategories } from './gameSubcategories'
import { GUARD_GROUPS } from './guardGroups'
import type { Game } from './types'

export const GUARD = 'guard'
export const GUARD_OBJECTIVES = Object.keys(GUARD_GROUPS)

const startLabels = {
  supineFree: 'Supine open guard',
  supineInside: 'Supine with both feet inside',
  singleLeg: 'Single-leg hook or reverse half guard',
  seatedFree: 'Seated open guard',
  seatedConnected: 'Seated with an inside hook or leg grip',
  butterfly: 'Butterfly, both seated or even inside hooks',
  closed: 'Closed guard',
  kneeShield: 'Knee-shield half guard',
  half: 'Half guard without a specified knee shield',
  kGuard: 'K-guard, De La Riva or reverse X',
  octopus: 'Octopus guard',
  pastLegs: 'Passer at the hips or past the knee line',
  groundClinch: 'Grounded clinch, dogfight or crab ride',
  armGrip: 'Arm grip or shoulder trap already set',
  standing: 'Both standing',
  scramble: 'Ankle-hold or cross-leg scramble',
  mixed: 'Mixed or coach-selected start',
} as const

const otherStart = 'Other or unspecified start'
export const GUARD_START_LABELS = [...Object.values(startLabels), otherStart]

type GuardStart = keyof typeof startLabels

const reviewedGroups = new Map<string, { objective: string; variation: string; starts: readonly string[] }>()
const groups: Record<string, Record<string, Record<string, readonly GuardStart[]>>> = GUARD_GROUPS
for (const [objective, variations] of Object.entries(groups)) {
  for (const [variation, games] of Object.entries(variations)) {
    for (const [id, starts] of Object.entries(games)) {
      reviewedGroups.set(id, { objective, variation, starts: starts.map(start => startLabels[start]) })
    }
  }
}

export function getGuardObjectives(game: Game): string[] {
  if (game.category !== GUARD) return []
  const manual = getManualGameSubcategories(game)
  const explicitObjectives = manual.filter(label => Object.hasOwn(GUARD_GROUPS, label))
  if (explicitObjectives.length) return explicitObjectives
  const reviewed = reviewedGroups.get(game.id)
  return reviewed ? [reviewed.objective] : manual
}

export function getGuardVariations(game: Game, objective: string): readonly string[] {
  const reviewed = reviewedGroups.get(game.id)
  return reviewed && objective === reviewed.objective && getGuardObjectives(game).includes(objective)
    ? [reviewed.variation]
    : []
}

const startRules = [
  ['closed', /\bclos(?:e|ed) guard\b/i],
  ['kneeShield', /\bknee[ -]shield\b/i],
  ['half', /\bhalf[ -]guard\b(?![^.!?]*\bknee[ -]shield\b)/i],
  ['kGuard', /\b(?:k[ -]guard|de la riva|reverse x)\b/i],
  ['octopus', /\boctopus guard\b/i],
  ['butterfly', /\b(?:butterfly guard|both (?:players )?(?:are )?seated)\b/i],
  ['singleLeg', /\b(?:cross[ -]hook|single[ -]leg hook|reverse half[ -]guard)\b/i],
  ['pastLegs', /\bpast (?:the |their )?(?:knee line|legs)\b|\bchest[ -]to[ -]chest\b/i],
  ['groundClinch', /\b(?:crab ride|dogfight|on all fours|grounded clinch)\b/i],
  ['standing', /\bboth (?:players )?(?:are |start )?standing\b/i],
] as const

export function getGuardStarts(game: Game): readonly string[] {
  if (game.category !== GUARD) return []
  const reviewed = reviewedGroups.get(game.id)
  if (reviewed) return reviewed.starts

  const setup = game.startingPosition.split(/\b(?:then|wins? by|the goal is|works? to)\b/i)[0]
  const starts = new Set<GuardStart>(startRules.filter(([, pattern]) => pattern.test(setup)).map(([key]) => key))
  if (starts.has('kneeShield') && !/\b(?:without|no) (?:a )?knee[ -]shield\b/i.test(setup)) starts.delete('half')
  if (/\b(?:without|no) (?:a )?knee[ -]shield\b/i.test(setup)) {
    starts.delete('kneeShield')
    if (/\bhalf[ -]guard\b/i.test(setup)) starts.add('half')
  }
  if (starts.size) return [...starts].map(start => startLabels[start])
  if (/\bseated\b/i.test(setup)) return [startLabels.seatedFree]
  if (/\b(?:supine|belly[ -]up|on (?:their |the )?back)\b/i.test(setup)) {
    return [/\bboth (?:feet|hooks) (?:are |to the )?inside\b/i.test(setup) ? startLabels.supineInside : startLabels.supineFree]
  }
  return [otherStart]
}
