// Pure logic for the ecological game finder. No React imports.
//
// Games are placed by engagement (Standing · Guarded · Pinning · Legs · Whole Space) and by the problem they
// solve, and grouped into families: the versions of one game, easiest first. The library and the Class Builder
// show them through the subcategories of SIMPLIFIED_SECTIONS.
//
// Every game also has a Common Thread, a Round Shape (Cont/Term, Terminal, Cont/Cont) and a Constraint Scope
// (General, Narrow, Expanded, Self-scaled), which the session generator uses to sequence a class.
import { ARCHIVE_PLACES } from './archivePlaces'
import { FINDER_GROUPS } from './finderGroups'
import { FINDER_PLACES, findPlace, getPickedPlace, placeArea, withPickedPlace, type FinderPlace } from './finderPlace'
import { PRECOMPUTED_SEED_FINDER_META } from './data/seedFinderMeta'
import { isUnmodifiedSeedGame } from './seedRegistry'
import {
  ADVANCED_CURATED_BUNDLES, SIMPLIFIED_SECTIONS, type CuratedAdvancedBundle, type SimplifiedSectionSpec,
} from './finderCuration'
import { K_GUARD_ALIGNMENT, K_GUARD_START, getGuardObjectives, getGuardStarts, getGuardVariations } from './guardObjectives'
import { LEG_LOCKS, getLegLockStart, suggestLegLockGroup } from './legLockTaxonomy'
import { getPassingObjectives, getPassingStarts, getPassingVariations } from './passingObjectives'
import { getPinningObjective, getPinningStarts, getPinningVariations } from './pinningObjectives'
import { getMovedSeries, getSeries, getSeriesPlace, getSeriesSteps, NO_SERIES_PLACES, type GameSeries, type SeriesPlaces } from './seriesPlaces'
import type { Game, PlayerRole } from './types'
import { reviewedWrestlingGoals, wrestlingFamilies } from './wrestlingCatalogue'
import { handLockFamilies } from './wrestlingHandLocks'
import { LOCK_HANDS_OBJECTIVE, WRESTLING_START_GROUPS, getWrestlingObjectives, getWrestlingStarts, getWrestlingVariations } from './wrestlingObjectives'

export type FinderPositionId = 'standing' | 'guarded' | 'pinning-finishing' | 'legs' | 'whole-space'
export type FinderSide = 'any' | 'bottom' | 'top'
export type CommonThreadId =
  | 'connection'
  | 'segmentation'
  | 'destabilization'
  | 'immobilization'
  | 'isolation-finishing'
  | 'regain-states'

export type RoundShape = 'cont-term' | 'terminal' | 'cont-cont'
export type GameScope = 'general' | 'narrow' | 'expanded' | 'self-scaled'

export interface FinderPosition {
  id: FinderPositionId
  label: string
  sides: readonly { id: FinderSide; label: string }[]
}

export interface CommonThreadMeta {
  id: CommonThreadId
  label: string
  hint: string
}

export const FINDER_POSITIONS: readonly FinderPosition[] = [
  {
    id: 'standing',
    label: 'Standing',
    sides: [{ id: 'any', label: 'Either player' }],
  },
  {
    id: 'guarded',
    label: 'Guarded',
    sides: [{ id: 'bottom', label: 'Guard player' }, { id: 'top', label: 'Passer' }],
  },
  {
    id: 'pinning-finishing',
    label: 'Pinning',
    sides: [{ id: 'any', label: 'Either player' }],
  },
  {
    id: 'legs',
    label: 'Legs',
    sides: [{ id: 'any', label: 'Either player' }],
  },
  {
    id: 'whole-space',
    label: 'Whole Space',
    sides: [{ id: 'any', label: 'Either player' }],
  },
]

/** Subcategory choices in library order, under the name of their part of the library. */
export const PLACE_GROUPS: readonly { area: string; label: string; places: readonly FinderPlace[] }[] = FINDER_POSITIONS.flatMap(position => position.sides.map(side => {
  const area = placeArea({ position: position.id, side: side.id })
  return {
    area,
    label: position.sides.length > 1 ? `${position.label}: ${side.label}` : position.label,
    places: FINDER_PLACES.filter(item => placeArea(item) === area),
  }
}))

export const COMMON_THREADS: readonly CommonThreadMeta[] = [
  { id: 'connection', label: 'Connection & Inside Space', hint: 'Make and maintain contact; win inside space before advancing' },
  { id: 'segmentation', label: 'Segmentation (Past Limbs)', hint: 'Clear lines of demarcation — feet → knees → hips, hands → elbows → shoulders' },
  { id: 'destabilization', label: 'Destabilization (Break Base)', hint: 'Remove base points; force hands, knees or hips to the mat; build height' },
  { id: 'immobilization', label: 'Immobilization (Center Mass)', hint: 'Cover hips and shoulders simultaneously; incomplete → complete pin & rides' },
  { id: 'isolation-finishing', label: 'Isolation, Breaking & Strangling', hint: 'Base joint + separation + straighten/twist, or remove defenders to strangle' },
  { id: 'regain-states', label: 'Regain Fightable States', hint: 'Frames, rotation, basing & escapes — deny pins, retain guard, stand up' },
]

export interface FinderPlacement {
  position: FinderPositionId
  side: FinderSide
  problem: string
  /** Reviewed family title; a game without one is a family of its own. */
  family?: string
  starts: readonly string[]
  /** Ecological alignment cluster within Guarded or Pinning. */
  alignment?: string
  /** Cross-engagement Common Thread invariant. */
  thread: CommonThreadId
}

export interface FinderVersion {
  game: Game
  starts: readonly string[]
  alignment?: string
  roundShape: RoundShape
  scope: GameScope
}

const noWin = /\b(?:no (?:terminal )?win|continuous|survival|maintenance only|same as)\b/i
/** Win conditions that only point at options listed in the task, such as "Any of the three." */
const pointsAtTask = /^(?:(?:first to )?(?:either|any of the) (?:option|three|four)|either win condition counts|(?:all|both)(?: three)? conditions (?:must be )?met(?: to win)?|complete (?:all|either|current|on both)\b.*|first to complete objective wins|achieve chosen difficulty level|same (?:finish|objectives) as .+ game)\.?$/i

/** What the player is trying to do: the win condition, or the task when the win condition does not say it. */
export function playerGoal(player: PlayerRole): string {
  const win = (player.winCondition ?? '').trim()
  const task = (player.objective ?? '').trim()
  if (task && pointsAtTask.test(win)) return task
  return win && !(noWin.test(win) && task && !noWin.test(task)) ? win : task || win
}

export interface FinderFamily {
  key: string
  title: string
  position: FinderPositionId
  side: FinderSide
  problem: string
  thread: CommonThreadId
  versions: FinderVersion[]
  /** Mean rule similarity between versions; below DEFAULT_GAME_COHESION they are different games. */
  cohesion: number
}

export const DEFAULT_GAME_COHESION = 0.1
const DIFFERENT_GAMES = new Set([
  'standing|Get behind — from clinch and ties',
  'standing|Attach to one leg',
  'guarded|Use arms or legs to attach to a shoulder',
  'guarded|Put the hips on the mat',
  'guarded|Turn the partner over or get on top',
  'guarded|Choose a wrestle-up, leg entry or shoulder grip',
  'guarded|Reclose guard or find another guard',
  'legs|Even / double seated',
  'legs|Grounded vs standing',
  'legs|Connect hands — other starts',
  'legs|Entanglement or upper-body control',
  'legs|Inside position (no entanglement yet)',
])
const SAME_GAME = new Set(['legs|Continuous round'])

export function hasDefaultGame(family: FinderFamily) {
  if (family.versions.length < 2) return false
  const key = `${family.position}|${family.title}`
  if (SAME_GAME.has(key)) return true
  return !DIFFERENT_GAMES.has(key) && family.cohesion >= DEFAULT_GAME_COHESION
}

export interface FinderIndex {
  /** Every family once. */
  families: FinderFamily[]
}

const VAGUE_START = /^(?:Other|Mixed|Open or)/

function mainStart(starts: readonly string[]) {
  return starts.find(label => !VAGUE_START.test(label)) ?? ''
}

// ---------------------------------------------------------------- practice design classifiers

const NO_WIN_PATTERN = /\b(?:no (?:terminal )?win|continuous|survival|maintenance only)\b/i
const CONTINUOUS_OBJECTIVE = /\bcontinuous\b/i
const SELF_SCALED_FAST = /\b(?:scale|scaling|choose your|tier\s*\d|all[- ]levels scaling)\b/i
const HAS_EASY = /\beasy/i
const SELF_SCALED_EASY = /\beasy.*(?:medium|hard)\b/i
const HAS_MOVE_ON = /move on\b/i
const SELF_SCALED_WIN_MOVE = /\bwin.*move on\b/i
const MULTI_CONDITION = /\band\b.*\b(?:win|cover|connect|control)\b|\bor\b.*\b(?:win|submit|back|mount|sweep)\b/i
const NARROW_FAST = /\b(?:only|cannot|no |must |consecutive|line|inside)\b/i
const HAS_KNEES = /knees\b/i
const NARROW_KNEES = /\bbetween.*knees\b/i
const HAS_ELBOW = /elbow\b/i
const NARROW_ELBOW = /\bunder.*elbow\b/i

const roundShapeCache = new WeakMap<Game, RoundShape>()
const gameScopeCache = new WeakMap<Game, GameScope>()
const placementsCache = new WeakMap<Game, FinderPlacement[]>()
const finderIndexCache = new WeakMap<readonly Game[], { seriesPlaces: SeriesPlaces; index: FinderIndex }>()
const titleCollator = new Intl.Collator()

export type PrecomputedSeedFinderMeta = {
  readonly placements: FinderPlacement[]
  readonly scope: GameScope
  readonly roundShape: RoundShape
}

export function getRoundShape(game: Game): RoundShape {
  const cached = roundShapeCache.get(game)
  if (cached !== undefined) return cached
  if (PRECOMPUTED_SEED_FINDER_META && isUnmodifiedSeedGame(game)) {
    const pre = PRECOMPUTED_SEED_FINDER_META[game.id]
    if (pre) {
      roundShapeCache.set(game, pre.roundShape)
      return pre.roundShape
    }
  }
  let shape: RoundShape
  if (game.type === 'mixed') shape = 'cont-term'
  else if (game.type === 'continuous') shape = 'cont-cont'
  else {
    let contCount = 0
    for (let i = 0; i < game.players.length; i++) {
      const player = game.players[i]
      if (NO_WIN_PATTERN.test(player.winCondition ?? '') || CONTINUOUS_OBJECTIVE.test(player.objective ?? '')) contCount++
    }
    shape = contCount >= 2 ? 'cont-cont' : contCount === 1 ? 'cont-term' : 'terminal'
  }
  roundShapeCache.set(game, shape)
  return shape
}

export function getGameScope(game: Game): GameScope {
  const cached = gameScopeCache.get(game)
  if (cached !== undefined) return cached
  if (PRECOMPUTED_SEED_FINDER_META && isUnmodifiedSeedGame(game)) {
    const pre = PRECOMPUTED_SEED_FINDER_META[game.id]
    if (pre) {
      gameScopeCache.set(game, pre.scope)
      return pre.scope
    }
  }
  const playerParts: string[] = []
  let constraintCount = game.constraints.length
  for (let i = 0; i < game.players.length; i++) {
    const player = game.players[i]
    playerParts.push(`${player.objective} ${player.winCondition}`)
    constraintCount += player.constraints.length
  }
  const all = `${game.title} ${game.startingPosition} ${game.designRationale ?? ''} ${game.constraints.join(' ')} ${playerParts.join(' ')}`
  let scope: GameScope
  if (
    SELF_SCALED_FAST.test(all)
    || (HAS_EASY.test(all) && SELF_SCALED_EASY.test(all))
    || (HAS_MOVE_ON.test(all) && SELF_SCALED_WIN_MOVE.test(all))
  ) {
    scope = 'self-scaled'
  } else if (game.level === 'advanced') {
    scope = 'expanded'
  } else if (game.level !== 'beginner' && MULTI_CONDITION.test(game.players.map(player => player.objective).join(' '))) {
    scope = 'expanded'
  } else if (
    constraintCount >= 2
    || NARROW_FAST.test(all)
    || (HAS_KNEES.test(all) && NARROW_KNEES.test(all))
    || (HAS_ELBOW.test(all) && NARROW_ELBOW.test(all))
  ) {
    scope = 'narrow'
  } else {
    scope = 'general'
  }
  gameScopeCache.set(game, scope)
  return scope
}

const SCOPE_RANK: Record<GameScope, number> = { general: 0, narrow: 1, expanded: 2, 'self-scaled': 3 }

/** Games with no category, or one the finder does not know. Only shown when there are any. */
export const OTHER_GAMES = 'Other games'

// ---------------------------------------------------------------- legacy placement mapping → ecological engagements

const LEGACY_STANDING_ORDER = [
  'Fight for grips and inside position',
  LOCK_HANDS_OBJECTIVE,
  'Keep or break a connection',
  'Score consecutive touches',
  'Off-balance to hands, knees or hips',
  'Get to a leg',
  'Finish a leg attack',
  'Sweep or trip the opponent',
  'Get behind or control from behind',
  'Play an open wrestling round',
] as const

const BREAK_DOWN = 'Break down a base'

type LegacyPos = 'standing' | 'open-guard' | 'closed-guard' | 'half-guard' | 'legs' | 'pins' | 'turtle' | 'back' | 'open'
type LegacySide = 'any' | 'bottom' | 'top' | 'attack' | 'defend'
type ReviewedGroups = Partial<Record<LegacyPos, Partial<Record<LegacySide, Record<string, Record<string, readonly string[]>>>>>>
const reviewedGroups: ReviewedGroups = FINDER_GROUPS as ReviewedGroups
const reviewedPlacements = new Map<string, { position: LegacyPos; side: LegacySide; problem: string; family: string }[]>()
for (const [position, sides] of Object.entries(reviewedGroups) as [LegacyPos, ReviewedGroups[LegacyPos]][]) {
  for (const [side, problems] of Object.entries(sides ?? {}) as [LegacySide, Record<string, Record<string, readonly string[]>>][]) {
    for (const [problem, families] of Object.entries(problems)) {
      for (const [family, ids] of Object.entries(families)) {
        for (const id of ids) {
          reviewedPlacements.set(id, [...(reviewedPlacements.get(id) ?? []), { position, side, problem, family }])
        }
      }
    }
  }
}

const standingFamilyOf = new Map<string, string>()
for (const { title, gameIds } of [...handLockFamilies, ...wrestlingFamilies]) {
  for (const id of gameIds) if (!standingFamilyOf.has(id)) standingFamilyOf.set(id, title)
}
const handLockIds = new Set(handLockFamilies.flatMap(family => family.gameIds))

const guardAlignmentByStart: Record<string, string> = {
  'Closed guard': 'Closed guard',
  [K_GUARD_START]: K_GUARD_ALIGNMENT,
  'Knee-shield half guard': 'Half & Knee shield',
  'Half guard without a specified knee shield': 'Half & Knee shield',
  'Grounded clinch, dogfight or crab ride': 'Half & Knee shield',
}
const passingAlignmentByStart: Record<string, string> = {
  'Closed guard': 'Closed guard',
  'Knee shield or reverse De La Riva': 'Half & Knee shield',
  'Half guard without a knee shield': 'Half & Knee shield',
  'Dogfight or turtle': 'Half & Knee shield',
}

function guardAlignments(starts: readonly string[], byStart: Record<string, string>) {
  const result = new Map<string, string[]>()
  for (const start of starts) {
    const alignment = byStart[start] ?? 'Open / Supine & Seated'
    result.set(alignment, [...(result.get(alignment) ?? []), start])
  }
  if (result.size === 0) result.set('Open / Supine & Seated', [])
  if (result.size > 1 && result.has('Open / Supine & Seated') && !mainStart(result.get('Open / Supine & Seated')!)) {
    result.delete('Open / Supine & Seated')
  }
  return result
}

function standingStartGroups(game: Game) {
  const starts = getWrestlingStarts(game)
  return WRESTLING_START_GROUPS.filter(group => group.starts.some(start => starts.includes(start))).map(group => group.label)
}

/** Reviewed goals for standing games whose wording points to more than one. */
const REVIEWED_STANDING_PROBLEMS: Readonly<Record<string, string>> = {
  'standard-jj-0105-consecutive-touch-hand-fight-game': 'Score consecutive touches',
  'corbe-singapore-snap-or-lift': 'Off-balance to hands, knees or hips',
  'standard-jj-0369-leg-shot-finishing-defender-hands-behind-back': 'Get behind or control from behind',
}

function legacyStandingProblem(game: Game): string {
  const reviewed = REVIEWED_STANDING_PROBLEMS[game.id]
  if (reviewed) return reviewed
  if (handLockIds.has(game.id)) return LOCK_HANDS_OBJECTIVE
  const curated = reviewedWrestlingGoals.get(game.id)
  if (curated) return curated
  const objectives = getWrestlingObjectives(game)
  if (objectives.includes('Play an open wrestling round')) return 'Play an open wrestling round'
  let best = -1
  for (const objective of objectives) {
    best = Math.max(best, LEGACY_STANDING_ORDER.indexOf(objective as typeof LEGACY_STANDING_ORDER[number]))
  }
  return best >= 0 ? LEGACY_STANDING_ORDER[best] : 'Other standing games'
}

function pinStarts(game: Game) {
  return getPinningStarts(game.category === 'pinning' ? game : { ...game, category: 'pinning' })
}

function classifyStanding(game: Game, legacyProb: string, family: string | undefined, starts: readonly string[]): FinderPlacement {
  const text = `${game.title} ${game.startingPosition} ${game.players.map(player => player.objective).join(' ')}`
  switch (legacyProb) {
    case 'Fight for grips and inside position': {
      const defensive = /\b(?:defense|deny|hand[- ]denial|reattack|break connection)\b/i.test(game.id + ' ' + game.title)
      return { position: 'standing', side: 'any', problem: 'Win grips & inside space', family, starts, thread: defensive ? 'regain-states' : 'connection' }
    }
    case 'Score consecutive touches':
      return { position: 'standing', side: 'any', problem: 'Win grips & inside space', family, starts, thread: 'connection' }
    case 'Keep or break a connection': {
      const defensive = /\b(?:defense|deny|hand[- ]denial|reattack|break connection)\b/i.test(game.id + ' ' + game.title)
      return { position: 'standing', side: 'any', problem: 'Win grips & inside space', family, starts, thread: defensive ? 'regain-states' : 'connection' }
    }
    case LOCK_HANDS_OBJECTIVE:
      return { position: 'standing', side: 'any', problem: 'Lock hands around center mass', family, starts, thread: 'segmentation' }
    case 'Off-balance to hands, knees or hips':
    case 'Sweep or trip the opponent':
      return { position: 'standing', side: 'any', problem: 'Destabilize to hands, knees or hips', family, starts, thread: 'destabilization' }
    case 'Get to a leg':
    case 'Finish a leg attack':
      return { position: 'standing', side: 'any', problem: 'Attack & finish legs', family, starts, thread: 'destabilization' }
    case 'Get behind or control from behind':
      return { position: 'standing', side: 'any', problem: 'Get behind & control from behind', family, starts, thread: 'immobilization' }
    case 'Play an open wrestling round':
      return { position: 'whole-space', side: 'any', problem: 'Constrained sparring', family: family ?? 'Open standing rounds', starts, thread: 'destabilization' }
    default: {
      if (/\badcc\b|simulation|full round|open round/i.test(text)) {
        return { position: 'whole-space', side: 'any', problem: 'Constrained sparring', family, starts, thread: 'destabilization' }
      }
      if (/\bsingle[- ]?leg\b|\bdouble[- ]?leg\b/i.test(text)) {
        return { position: 'standing', side: 'any', problem: 'Attack & finish legs', family, starts, thread: 'destabilization' }
      }
      if (/\btakedown\b|to ground/i.test(text)) {
        return { position: 'standing', side: 'any', problem: 'Destabilize to hands, knees or hips', family, starts, thread: 'destabilization' }
      }
      if (/\bdefense\b/i.test(game.title)) {
        return { position: 'standing', side: 'any', problem: 'Win grips & inside space', family, starts, thread: 'regain-states' }
      }
      return { position: 'standing', side: 'any', problem: 'Win grips & inside space', family, starts, thread: 'connection' }
    }
  }
}

function classifyGuardBottom(legacyProb: string, family: string | undefined, starts: readonly string[], alignment: string): FinderPlacement {
  switch (legacyProb) {
    case 'Keep guard under pressure':
    case 'Recover or switch guard':
      return { position: 'guarded', side: 'bottom', problem: 'Keep connection & inside space', family, starts, alignment, thread: 'regain-states' }
    case 'Build inside position and grips':
      return { position: 'guarded', side: 'bottom', problem: 'Keep connection & inside space', family, starts, alignment, thread: 'connection' }
    case 'Force posts or put the passer down':
    case 'Choose or switch attack targets':
      return { position: 'guarded', side: 'bottom', problem: 'Destabilize the passer', family, starts, alignment, thread: 'destabilization' }
    case 'Wrestle up or come on top':
    case 'Get behind or lock around the hips':
      return { position: 'guarded', side: 'bottom', problem: 'Build height & wrestle up', family, starts, alignment, thread: 'destabilization' }
    case 'Connect to the shoulders':
      return { position: 'guarded', side: 'bottom', problem: 'Attach to upper body & attack', family, starts, alignment, thread: 'segmentation' }
    case 'Trap an arm or attack a submission':
      return { position: 'guarded', side: 'bottom', problem: 'Attach to upper body & attack', family, starts, alignment, thread: 'isolation-finishing' }
    case 'Enter or switch leg entanglements':
      return { position: 'legs', side: 'any', problem: 'Enter an entanglement', family: legSkillFamily({ title: family ?? '', players: [], constraints: [] } as unknown as Game, 'Enter an entanglement'), starts, thread: 'isolation-finishing' }
    case 'Play open or transitional rounds':
      return { position: 'whole-space', side: 'any', problem: 'Control across heights', family, starts, thread: 'destabilization' }
    default:
      return { position: 'guarded', side: 'bottom', problem: 'Keep connection & inside space', family, starts, alignment, thread: 'connection' }
  }
}

function classifyGuardTop(legacyProb: string, family: string | undefined, starts: readonly string[], alignment: string): FinderPlacement {
  switch (legacyProb) {
    case 'Stay on top and keep them down':
    case 'Deny the feet or hold the knee line':
    case 'Score passing touches':
    case 'Open guard or free a trapped leg':
      return { position: 'guarded', side: 'top', problem: 'Clear feet & hold the knee line', family, starts, alignment, thread: 'segmentation' }
    case 'Connect past the legs':
    case 'Cover or lock around the hips':
      return { position: 'guarded', side: 'top', problem: 'Advance past legs to hips', family, starts, alignment, thread: 'segmentation' }
    case 'Beat the frames and connect to the upper body':
    case 'Finish and stabilize the pass':
    case 'Build toward a submission or back take':
      return { position: 'guarded', side: 'top', problem: 'Beat frames & complete the pass', family, starts, alignment, thread: 'immobilization' }
    case 'Play a full passing round':
      return { position: 'whole-space', side: 'any', problem: 'Constrained sparring', family, starts, thread: 'segmentation' }
    default:
      return { position: 'guarded', side: 'top', problem: 'Clear feet & hold the knee line', family, starts, alignment, thread: 'segmentation' }
  }
}

/** Bundles every leg-entanglement game by its underlying ecological key skill (never "Open or unspecified rules"). */
function legSkillFamily(game: Game, objective: string): string {
  const title = game.title
  const goals = game.players.map(player => `${player.objective} ${player.winCondition}`).join(' ')
  const text = `${title} ${goals} ${game.constraints.join(' ')}`

  switch (objective) {
    case 'Enter an entanglement': {
      if (/\b(?:cross[- ]?leg|centerline|toggle|both legs|collect)\b/i.test(text)) {
        return 'Cross the centerline & collect legs'
      }
      if (/\b(?:off[- ]?balance|destabili[sz]|lift.*knee|ankle grip|hands? (?:to|on) (?:the )?mat|put.*(?:hip|butt))\b/i.test(text)) {
        return 'Off-balance & lift knees to entangle'
      }
      if (/\b(?:inside position|steal inside|pummel|inside hook|feet (?:to the )?inside|k[- ]?guard|dlr|de la riva|knee[- ]?shield|double butt scoot)\b/i.test(text)) {
        return 'Win inside position to entangle'
      }
      return 'Open entry & re-entangle'
    }
    case 'Keep the entanglement':
    case 'Switch or upgrade the entanglement': {
      if (/\b(?:50[ /-]?50|80[ /-]?20|90[ /-]?10|saddle|woj|upgrade)\b/i.test(title)) {
        return 'Upgrade to dominant ashi (50/50, 90/10, saddle)'
      }
      if (/\b(?:second(?:ary)? leg|both legs|foot separation|three[- ]condition|space fill)\b/i.test(text)) {
        return 'Control the secondary leg & stop escapes'
      }
      if (/\b(?:switch|toggle|transition|straight to cross|cross[- ]?leg|outside|flow|standard to)\b/i.test(title)) {
        return 'Switch straight, cross & outside ashi'
      }
      return 'Hold hip attachment & keep partner down'
    }
    case 'Secure a finishing grip': {
      if (/\b(?:one[- ](?:hand|arm)|single[- ]hand|no releasing|keep both ankle)\b/i.test(text)) {
        return 'Constrained grip control (one hand / ankle hold)'
      }
      if (/\b(?:connect(?:ed|ing)? (?:the )?(?:hands|palms)|palm[- ]to[- ]palm|hand connection|figure[- ]four|lock(?:ing)? hands)\b/i.test(text)) {
        return 'Connect hands on the breaking grip'
      }
      return 'Get the false grip'
    }
    case 'Finish a submission': {
      const hasHeel = /\b(?:heel hook|twist)\b/i.test(text)
      const hasStraight = /\b(?:ankle lock|knee[- ]?bar|straighten)\b/i.test(text)
      if (hasHeel && hasStraight || /\bdilemma\b/i.test(title)) return 'Heel hook & ankle lock dilemmas'
      if (hasStraight) return 'Straight ankle locks & kneebars (straightening)'
      return 'Heel hooks (twisting breaks)'
    }
    case 'Come up or take the back': {
      if (/\b(?:back|rear hip|chest[- ]to[- ]back|mount)\b/i.test(text)) return 'Cross leg to the back or mount'
      return 'Wrestle up to top & pass'
    }
    case 'Escape or defend the leg': {
      if (/\b(?:heel|toe|ankle|false grip|hide)\b/i.test(text)) return 'Hide the heel & deny the grip'
      return 'Win inside position & clear the knee line'
    }
    case 'Keep them down':
      return 'Keep hips pinned & deny stand-ups'
    default:
      return 'Win inside position to entangle'
  }
}

function classifyLegLock(game: Game): FinderPlacement {
  const group = suggestLegLockGroup(game)
  const objective = group?.objective ?? 'Other leg-lock games'
  const start = getLegLockStart(game)
  const starts = [start]
  const family = legSkillFamily(game, objective)

  switch (objective) {
    case 'Enter an entanglement':
      return { position: 'legs', side: 'any', problem: 'Enter an entanglement', family, starts, thread: 'isolation-finishing' }
    case 'Keep the entanglement':
    case 'Switch or upgrade the entanglement':
      return { position: 'legs', side: 'any', problem: 'Keep & upgrade the entanglement', family, starts, thread: 'isolation-finishing' }
    case 'Keep them down':
      return { position: 'legs', side: 'any', problem: 'Keep & upgrade the entanglement', family, starts, thread: 'immobilization' }
    case 'Secure a finishing grip':
      return { position: 'legs', side: 'any', problem: 'Secure a finishing grip', family, starts, thread: 'isolation-finishing' }
    case 'Finish a submission':
      return { position: 'legs', side: 'any', problem: 'Finish a leg break', family, starts, thread: 'isolation-finishing' }
    case 'Come up or take the back':
      return { position: 'legs', side: 'any', problem: 'Come up or take the back', family, starts, thread: 'immobilization' }
    case 'Escape or defend the leg':
      return { position: 'legs', side: 'any', problem: 'Keep & upgrade the entanglement', family, starts, thread: 'regain-states' }
    default: {
      if (/whole space/i.test(game.title)) {
        return { position: 'whole-space', side: 'any', problem: 'Control across heights', family: 'Play the whole space', starts, thread: 'destabilization' }
      }
      if (/regular round/i.test(game.title)) {
        return { position: 'whole-space', side: 'any', problem: 'Constrained sparring', family: 'Full rounds with win conditions from class', starts, thread: 'isolation-finishing' }
      }
      return { position: 'legs', side: 'any', problem: 'Enter an entanglement', family: legSkillFamily(game, 'Enter an entanglement'), starts, thread: 'isolation-finishing' }
    }
  }
}

function classifyReviewed(game: Game, entry: { position: LegacyPos; side: LegacySide; problem: string; family: string }): FinderPlacement {
  const { position, side, problem, family } = entry
  if (position === 'standing') return classifyStanding(game, problem, family, standingStartGroups(game))
  if (position === 'open-guard' || position === 'closed-guard' || position === 'half-guard') {
    const alignment = position === 'closed-guard' ? 'Closed guard' : position === 'half-guard' ? 'Half & Knee shield' : 'Open / Supine & Seated'
    return side === 'top' ? classifyGuardTop(problem, family, [], alignment) : classifyGuardBottom(problem, family, [], alignment)
  }
  if (position === 'pins') {
    const starts = pinStarts(game)
    if (side === 'bottom') {
      return { position: 'pinning-finishing', side: 'any', problem: 'Base up & stand up', family, starts, alignment: 'Chest-to-chest', thread: 'regain-states' }
    }
    if (problem === 'Finish a submission') {
      return { position: 'pinning-finishing', side: 'any', problem: 'Finish strangles & breaks', family, starts, alignment: 'Chest-to-chest', thread: 'isolation-finishing' }
    }
    return { position: 'pinning-finishing', side: 'any', problem: 'Isolate & trap limbs', family, starts, alignment: 'Chest-to-chest', thread: 'isolation-finishing' }
  }
  if (position === 'turtle') {
    if (side === 'bottom') {
      return { position: 'pinning-finishing', side: 'any', problem: 'Base up & stand up', family, starts: [], alignment: 'Turtle & Front headlock', thread: 'regain-states' }
    }
    if (problem === 'Take the back from turtle') {
      return { position: 'pinning-finishing', side: 'any', problem: 'Complete & hold the pin', family, starts: [], alignment: 'Turtle & Front headlock', thread: 'immobilization' }
    }
    if (problem === 'Finish from the front headlock') {
      return { position: 'pinning-finishing', side: 'any', problem: 'Finish strangles & breaks', family, starts: [], alignment: 'Turtle & Front headlock', thread: 'isolation-finishing' }
    }
    return { position: 'pinning-finishing', side: 'any', problem: 'Breaking base & taking the back', family, starts: [], alignment: 'Turtle & Front headlock', thread: 'destabilization' }
  }
  if (position === 'back') {
    if (problem === 'Trap an arm' || problem === 'Move from the back to a pin or armlock') {
      return { position: 'pinning-finishing', side: 'any', problem: 'Isolate & trap limbs', family, starts: [], alignment: 'Chest-to-back & Back', thread: problem === 'Trap an arm' ? 'isolation-finishing' : 'immobilization' }
    }
    if (problem === 'Finish the rear strangle') {
      return { position: 'pinning-finishing', side: 'any', problem: 'Finish strangles & breaks', family, starts: [], alignment: 'Chest-to-back & Back', thread: 'isolation-finishing' }
    }
    return { position: 'pinning-finishing', side: 'any', problem: 'Complete & hold the pin', family, starts: [], alignment: 'Chest-to-back & Back', thread: 'immobilization' }
  }
  // open / whole-space
  if (problem === 'Navigate the whole space' || problem === 'Reach mount, back mount or a submission') {
    return { position: 'whole-space', side: 'any', problem: 'Control across heights', family, starts: [], thread: problem === 'Navigate the whole space' ? 'destabilization' : 'immobilization' }
  }
  return { position: 'whole-space', side: 'any', problem: 'Constrained sparring', family, starts: [], thread: 'immobilization' }
}

function fallbackPlacement(game: Game): FinderPlacement {
  const text = `${game.title} ${game.startingPosition}`
  switch (game.category) {
    case 'turtle':
      return { position: 'pinning-finishing', side: 'any', problem: 'Breaking base & taking the back', starts: [], alignment: 'Turtle & Front headlock', thread: 'destabilization' }
    case 'back-control':
      return /strangle|choke|rnc/i.test(game.title)
        ? { position: 'pinning-finishing', side: 'any', problem: 'Finish strangles & breaks', starts: [], alignment: 'Chest-to-back & Back', thread: 'isolation-finishing' }
        : /arm[ -]?trap/i.test(game.title)
          ? { position: 'pinning-finishing', side: 'any', problem: 'Isolate & trap limbs', starts: [], alignment: 'Chest-to-back & Back', thread: 'isolation-finishing' }
          : { position: 'pinning-finishing', side: 'any', problem: 'Complete & hold the pin', starts: [], alignment: 'Chest-to-back & Back', thread: 'immobilization' }
    case 'submissions':
      if (/front head ?lock/i.test(text)) {
        return { position: 'pinning-finishing', side: 'any', problem: 'Finish strangles & breaks', starts: [], alignment: 'Turtle & Front headlock', thread: 'isolation-finishing' }
      }
      if (/\btriangle\b|\bclosed guard\b/i.test(text)) {
        return { position: 'guarded', side: 'bottom', problem: 'Attach to upper body & attack', starts: [], alignment: 'Closed guard', thread: 'isolation-finishing' }
      }
      if (/\b(?:back control|chest[ -]to[ -]back|rear naked|seatbelt)\b/i.test(text)) {
        return { position: 'pinning-finishing', side: 'any', problem: 'Finish strangles & breaks', starts: [], alignment: 'Chest-to-back & Back', thread: 'isolation-finishing' }
      }
      return {
        position: 'pinning-finishing', side: 'any',
        problem: 'Finish strangles & breaks',
        starts: pinStarts(game), alignment: 'Chest-to-chest', thread: 'isolation-finishing',
      }
    case 'whole-space':
      return { position: 'whole-space', side: 'any', problem: 'Control across heights', starts: [], thread: 'destabilization' }
    case 'stand-up':
      return { position: 'guarded', side: 'bottom', problem: 'Build height & wrestle up', starts: [], alignment: 'Open / Supine & Seated', thread: 'destabilization' }
    default:
      return { position: 'whole-space', side: 'any', problem: OTHER_GAMES, starts: [], thread: 'connection' }
  }
}

export function getFinderPlacements(game: Game): FinderPlacement[] {
  const cached = placementsCache.get(game)
  if (cached) return cached
  if (PRECOMPUTED_SEED_FINDER_META && isUnmodifiedSeedGame(game)) {
    const pre = PRECOMPUTED_SEED_FINDER_META[game.id]
    if (pre) {
      placementsCache.set(game, pre.placements)
      return pre.placements
    }
  }
  const computed = computeFinderPlacements(game)
  placementsCache.set(game, computed)
  return computed
}

function computeFinderPlacements(game: Game): FinderPlacement[] {
  const inferred = inferPlacements(game)
  const picked = getPickedPlace(game) ?? FINDER_PLACES.find(place => place.id === ARCHIVE_PLACES[game.category]?.[game.id])
  return picked ? placementsAt(picked, game, inferred, inferred) : inferred
}

/** The placements that already are at the picked place, keeping their family, or else one new placement there. */
function placementsAt<T extends FinderPlacement>(picked: FinderPlace, game: Game, placements: readonly T[], inferred: readonly FinderPlacement[]): (T | FinderPlacement)[] {
  const fitting = placements.filter(item => item.position === picked.position && item.side === picked.side && item.problem === picked.problem)
  if (fitting.length) return fitting
  return [{
    position: picked.position,
    side: picked.side,
    problem: picked.problem,
    starts: [...new Set(inferred.flatMap(item => item.starts))],
    alignment: curatedAlignment(game, picked, inferred),
    thread: picked.thread,
  }]
}

function inferPlacements(game: Game): FinderPlacement[] {
  switch (game.category) {
    case 'standing': {
      const legacy = legacyStandingProblem(game)
      let family = standingFamilyOf.get(game.id)
      if (!family) {
        const variation = getWrestlingVariations(game, legacy)[0]
        family = variation && variation !== 'Other variations' ? variation : undefined
      }
      return [classifyStanding(game, legacy, family, standingStartGroups(game))]
    }
    case 'guard':
    case 'guard-passing': {
      const guard = game.category === 'guard'
      const objectives = guard ? getGuardObjectives(game) : getPassingObjectives(game)
      const starts = guard ? getGuardStarts(game) : getPassingStarts(game)
      const alignments = guardAlignments(starts, guard ? guardAlignmentByStart : passingAlignmentByStart)
      const list = objectives.length ? objectives : ['Other games']
      const seen = new Set<string>()
      const out: FinderPlacement[] = []
      for (const [alignment, alignStarts] of alignments) {
        for (const obj of list) {
          const family = (guard ? getGuardVariations(game, obj) : getPassingVariations(game, obj))[0]
          const placement = guard
            ? classifyGuardBottom(obj, family, alignStarts, alignment)
            : classifyGuardTop(obj, family, alignStarts, alignment)
          const key = `${placement.position}|${placement.side}|${placement.problem}|${placement.family ?? ''}|${placement.alignment ?? ''}`
          if (!seen.has(key)) {
            seen.add(key)
            out.push(placement)
          }
        }
      }
      return out
    }
    case 'pinning': {
      const objective = getPinningObjective(game) ?? 'Build or complete a pin'
      const family = getPinningVariations(game, objective)[0]
      const starts = getPinningStarts(game)
      if (objective === BREAK_DOWN) {
        return [{ position: 'pinning-finishing', side: 'any', problem: 'Breaking base & taking the back', family, starts, alignment: 'Turtle & Front headlock', thread: 'destabilization' }]
      }
      const alignment = starts.includes('Chest-to-back') && !starts.includes('Mount') && !starts.includes('Side control')
        ? 'Chest-to-back & Back'
        : starts.includes('Turtle or grounded ride') && !starts.includes('Mount') && !starts.includes('Side control')
          ? 'Turtle & Front headlock'
          : 'Chest-to-chest'
      if (objective === 'Finish a submission') {
        return [{ position: 'pinning-finishing', side: 'any', problem: 'Finish strangles & breaks', family, starts, alignment, thread: 'isolation-finishing' }]
      }
      if (objective === 'Build or hold a submission setup') {
        return [{ position: 'pinning-finishing', side: 'any', problem: 'Isolate & trap limbs', family, starts, alignment, thread: 'isolation-finishing' }]
      }
      return [{ position: 'pinning-finishing', side: 'any', problem: 'Complete & hold the pin', family, starts, alignment, thread: 'immobilization' }]
    }
    case LEG_LOCKS:
      return [classifyLegLock(game)]
  }
  const reviewed = reviewedPlacements.get(game.id)
  if (reviewed) return reviewed.map(entry => classifyReviewed(game, entry))
  return [fallbackPlacement(game)]
}

// ---------------------------------------------------------------- rule similarity

const STOP = new Set(('the a an and or of to in on at with for is are be their your partner partners player players top bottom both each one two while from ' +
  'as by it that this then if when they them his her has have can must only any all same game win wins first after before into until no not').split(' '))

const wordToId = new Map<string, number>()
let nextWordId = 0

type TermDoc = { readonly ids: Int32Array; readonly tfs: Float32Array }
type Vector = { readonly ids: Int32Array; readonly weights: Float32Array }

const termDocCache = new WeakMap<Game, TermDoc>()

function getTermDoc(game: Game): TermDoc {
  const cached = termDocCache.get(game)
  if (cached) return cached
  const counts = new Map<number, number>()
  const scanStr = (s: string | undefined) => {
    if (!s) return
    const len = s.length
    let start = -1
    for (let i = 0; i <= len; i++) {
      const c = i < len ? s.charCodeAt(i) : 0
      const isAlnum = (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57)
      if (isAlnum) {
        if (start < 0) start = i
      } else if (start >= 0) {
        if (i - start > 2) {
          const word = s.slice(start, i).toLowerCase()
          if (!STOP.has(word)) {
            let id = wordToId.get(word)
            if (id === undefined) {
              id = nextWordId++
              wordToId.set(word, id)
            }
            counts.set(id, (counts.get(id) ?? 0) + 1)
          }
        }
        start = -1
      }
    }
  }
  scanStr(game.startingPosition)
  scanStr(game.roundOutcome)
  for (let i = 0; i < game.constraints.length; i++) scanStr(game.constraints[i])
  for (let i = 0; i < game.players.length; i++) {
    const player = game.players[i]
    scanStr(player.objective)
    scanStr(player.winCondition)
    for (let j = 0; j < player.constraints.length; j++) scanStr(player.constraints[j])
  }
  const n = counts.size
  const ids = new Int32Array(n)
  let k = 0
  for (const id of counts.keys()) ids[k++] = id
  ids.sort()
  const tfs = new Float32Array(n)
  for (let i = 0; i < n; i++) tfs[i] = 1 + Math.log(counts.get(ids[i])!)
  const doc: TermDoc = { ids, tfs }
  termDocCache.set(game, doc)
  return doc
}

function createLazyVectorizer(games: readonly Game[]): (game: Game) => Vector {
  const docs = new Array<TermDoc>(games.length)
  for (let i = 0; i < games.length; i++) docs[i] = getTermDoc(games[i])
  const vocabSize = nextWordId
  const df = new Int32Array(vocabSize)
  for (let i = 0; i < docs.length; i++) {
    const ids = docs[i].ids
    for (let j = 0; j < ids.length; j++) df[ids[j]]++
  }
  const idf = new Float32Array(vocabSize)
  const totalGames = games.length
  for (let id = 0; id < vocabSize; id++) {
    if (df[id] > 0) idf[id] = Math.log(1 + totalGames / df[id])
  }
  const vectors = new Map<string, Vector>()
  return (game: Game): Vector => {
    const existing = vectors.get(game.id)
    if (existing) return existing
    const doc = getTermDoc(game)
    const n = doc.ids.length
    const weights = new Float32Array(n)
    let norm = 0
    for (let i = 0; i < n; i++) {
      const id = doc.ids[i]
      const weight = doc.tfs[i] * (id < vocabSize ? idf[id] : Math.log(1 + totalGames))
      weights[i] = weight
      norm += weight * weight
    }
    norm = Math.sqrt(norm) || 1
    for (let i = 0; i < n; i++) weights[i] /= norm
    const vector: Vector = { ids: doc.ids, weights }
    vectors.set(game.id, vector)
    return vector
  }
}

function cosine(a: Vector | undefined, b: Vector | undefined) {
  if (!a || !b) return 0
  const aIds = a.ids, aW = a.weights, aLen = aIds.length
  const bIds = b.ids, bW = b.weights, bLen = bIds.length
  let i = 0, j = 0, sum = 0
  while (i < aLen && j < bLen) {
    const ai = aIds[i], bj = bIds[j]
    if (ai === bj) {
      sum += aW[i] * bW[j]
      i++
      j++
    } else if (ai < bj) {
      i++
    } else {
      j++
    }
  }
  return sum
}

const LEVEL_RANK: Record<string, number> = { beginner: 0, 'all-levels': 1, intermediate: 2, advanced: 3 }
export const levelRank = (level: string) => LEVEL_RANK[level] ?? 2

// ---------------------------------------------------------------- index

/** Moves each step of a series behind the earlier steps of that series; every other game keeps its place. */
function keepSeriesOrder(games: readonly Game[]): Game[] {
  const waiting = [...games]
  const ordered: Game[] = []
  const buildsOn = (game: Game, other: Game) =>
    !!game.progression && other.progression?.chain === game.progression.chain && other.progression.step < game.progression.step
  while (waiting.length) {
    const next = waiting.findIndex(game => !waiting.some(other => buildsOn(game, other)))
    ordered.push(...waiting.splice(Math.max(next, 0), 1))
  }
  return ordered
}

/** Beginner versions first; within a level, General → Narrow → Expanded, then closest to the family's typical rules. Steps of a series stay in order. */
function orderVersions(
  games: Game[],
  getVector: (game: Game) => Vector,
  starts: ReadonlyMap<string, readonly string[]>,
  alignments: ReadonlyMap<string, string>,
): FinderVersion[] {
  const toVersion = (game: Game): FinderVersion => ({
    game,
    starts: starts.get(game.id) ?? [],
    alignment: alignments.get(game.id),
    roundShape: getRoundShape(game),
    scope: getGameScope(game),
  })
  if (games.length === 1) return games.map(toVersion)
  const centroid = new Map<number, number>()
  const vecs = games.map(game => getVector(game))
  for (let i = 0; i < vecs.length; i++) {
    const { ids, weights } = vecs[i]
    for (let j = 0; j < ids.length; j++) {
      const id = ids[j]
      centroid.set(id, (centroid.get(id) ?? 0) + weights[j])
    }
  }
  const typicality = new Map<string, number>()
  const scopes = new Map<string, GameScope>()
  for (let i = 0; i < games.length; i++) {
    const game = games[i]
    const { ids, weights } = vecs[i]
    let dot = 0
    for (let j = 0; j < ids.length; j++) {
      const cw = centroid.get(ids[j])
      if (cw) dot += weights[j] * cw
    }
    typicality.set(game.id, dot)
    scopes.set(game.id, getGameScope(game))
  }
  const sorted = [...games].sort((a, b) =>
    levelRank(a.level) - levelRank(b.level)
    || SCOPE_RANK[scopes.get(a.id)!] - SCOPE_RANK[scopes.get(b.id)!]
    || (typicality.get(b.id) ?? 0) - (typicality.get(a.id) ?? 0)
    || titleCollator.compare(a.title, b.title),
  )
  return keepSeriesOrder(sorted).map(toVersion)
}

function meanSimilarity(list: readonly (Vector | undefined)[]) {
  if (list.length < 2) return 1
  let sum = 0
  let pairs = 0
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { sum += cosine(list[i], list[j]); pairs++ }
  return sum / pairs
}

const curatedBundlesByGameId = new Map<string, CuratedAdvancedBundle[]>()
for (const bundle of ADVANCED_CURATED_BUNDLES) {
  for (const id of bundle.gameIds) {
    const bundles = curatedBundlesByGameId.get(id) ?? []
    bundles.push(bundle)
    curatedBundlesByGameId.set(id, bundles)
  }
}

/** Where a game stands when no coach has picked a place for it, as far as possible named as Simplified names it. */
export function getAutomaticPlace(game: Game): FinderPlace | undefined {
  const section = SIMPLIFIED_SECTIONS.find(spec => spec.items.some(item => item.kind === 'series'
    ? item.stepIds.includes(game.id)
    : item.gameId === game.id))
  const places = [
    ...(curatedBundlesByGameId.get(game.id) ?? []),
    ...getFinderPlacements({ ...game, subcategories: withPickedPlace(game.subcategories, null) }),
  ].map(item => findPlace(item.position, item.side, item.problem)).filter(item => item !== undefined)
  if (!section) return places[0]
  return places.find(item => item.section === section.id) ?? FINDER_PLACES.find(item => item.section === section.id)
}

/**
 * The place to save when a coach changes the category: null (automatic) unless the
 * curation holds the game in another part of the library than the new category.
 */
export function placeForCategory(game: Game, category: string, seriesPlace?: FinderPlace): FinderPlace | null {
  const moved = { ...game, category, subcategories: withPickedPlace(game.subcategories, null) }
  const [target] = getFinderPlacements(moved)
  const automatic = seriesPlace ?? getAutomaticPlace(moved)
  if (automatic && automatic.position === target.position && automatic.side === target.side) return null
  return findPlace(target.position, target.side, target.problem) ?? null
}

/** The Finder's curated engagement takes priority over the inferred classification. */
export function getPrimaryFinderPosition(game: Game): FinderPosition | undefined {
  const id = getPickedPlace(game)?.position ?? curatedBundlesByGameId.get(game.id)?.[0]?.position ?? getFinderPlacements(game)[0]?.position
  return FINDER_POSITIONS.find(position => position.id === id)
}

/** Alignments differ per engagement, so an inferred one only counts when the game was not moved to another engagement. */
function curatedAlignment(game: Game, bundle: { position: FinderPositionId; alignment?: string }, inferred: readonly FinderPlacement[]): string | undefined {
  const own = inferred.find(placement => placement.position === bundle.position && placement.alignment)?.alignment
  if (own) return own
  if (bundle.position !== 'guarded') return bundle.alignment
  const starts = getGuardStarts({ ...game, category: 'guard' })
  return [...guardAlignments(starts, guardAlignmentByStart).keys()][0] ?? bundle.alignment
}

function buildFamilies(games: readonly Game[], seriesPlaces: SeriesPlaces): FinderFamily[] {
  const movedSeries = getMovedSeries(seriesPlaces)
  const getVector = createLazyVectorizer(games)
  type Bucket = {
    position: FinderPositionId
    side: FinderSide
    problem: string
    groups: Map<string, { games: Map<string, Game>; thread: CommonThreadId; skipSplit?: boolean; steps?: readonly string[] }>
    starts: Map<string, readonly string[]>
    alignments: Map<string, string>
  }
  const buckets = new Map<string, Bucket>()
  for (const game of games) {
    const curatedBundles = curatedBundlesByGameId.get(game.id)
    const fallback = getFinderPlacements(game)
    const curated: (FinderPlacement & { skipSplit?: boolean; steps?: readonly string[] })[] = curatedBundles
      ? curatedBundles.map(curatedBundle => ({
          position: curatedBundle.position,
          side: curatedBundle.side,
          problem: curatedBundle.problem,
          family: curatedBundle.title,
          starts: fallback.flatMap(p => p.starts).filter((s, i, arr) => arr.indexOf(s) === i),
          alignment: curatedAlignment(game, curatedBundle, fallback),
          thread: curatedBundle.thread,
          skipSplit: true,
        }))
      : fallback
    const picked = getPickedPlace(game)
    let placements: typeof curated = picked ? placementsAt(picked, game, curated, fallback) : curated
    // A moved series leaves its old part of the library and stays together as one family, in step order.
    for (const { series, place } of picked ? [] : movedSeries.get(game.id) ?? []) {
      const elsewhere = placements.filter(item => placeArea(item) !== placeArea(series.home) && findPlace(item.position, item.side, item.problem) !== place)
      placements = [...elsewhere, {
        position: place.position, side: place.side, problem: place.problem, thread: place.thread,
        family: series.label,
        starts: [...new Set(fallback.flatMap(item => item.starts))],
        alignment: curatedAlignment(game, place, fallback),
        skipSplit: true,
        steps: series.stepIds,
      }]
    }

    for (const placement of placements) {
      const key = `${placement.position}|${placement.side}|${placement.problem}`
      const bucket: Bucket = buckets.get(key) ?? {
        position: placement.position, side: placement.side, problem: placement.problem,
        groups: new Map(), starts: new Map(), alignments: new Map(),
      }
      buckets.set(key, bucket)
      const prevStarts = bucket.starts.get(game.id) ?? []
      bucket.starts.set(game.id, [...new Set([...prevStarts, ...placement.starts])])
      if (!bucket.alignments.has(game.id) && placement.alignment) bucket.alignments.set(game.id, placement.alignment)
      const groupKey = placement.family ?? `#${game.id}`
      const group = bucket.groups.get(groupKey) ?? {
        games: new Map(),
        thread: placement.thread,
        skipSplit: placement.skipSplit,
        steps: placement.steps,
      }
      group.games.set(game.id, game)
      bucket.groups.set(groupKey, group)
    }
  }

  const families: FinderFamily[] = []
  for (const bucket of buckets.values()) {
    for (const [groupKey, group] of bucket.groups) {
      const uniqueGames = [...group.games.values()]
      const title = groupKey.startsWith('#') ? uniqueGames[0].title : groupKey
      const ordered = orderVersions(uniqueGames, getVector, bucket.starts, bucket.alignments)
      const { steps } = group
      if (steps) ordered.sort((a, b) => steps.indexOf(a.game.id) - steps.indexOf(b.game.id))
      const parts = group.skipSplit ? [{ suffix: '', versions: ordered }] : splitByStart(ordered)
      for (const { suffix, versions } of parts) families.push({
        key: `${bucket.position}|${bucket.side}|${bucket.problem}|${groupKey}${suffix ? ` — ${suffix}` : ''}`,
        title: suffix ? `${title} — ${suffix}` : title,
        position: bucket.position,
        side: bucket.side,
        problem: bucket.problem,
        thread: group.thread,
        versions,
        cohesion: meanSimilarity(versions.map(version => getVector(version.game))),
      })
    }
  }
  return families
}

/** Every family of the library, cached per list of games. */
export function buildFinderIndex(games: readonly Game[], seriesPlaces: SeriesPlaces = NO_SERIES_PLACES): FinderIndex {
  const cached = finderIndexCache.get(games)
  if (cached?.seriesPlaces === seriesPlaces) return cached.index
  const index = { families: buildFamilies(games, seriesPlaces) }
  finderIndexCache.set(games, { seriesPlaces, index })
  return index
}

const MAX_FAMILY_VERSIONS = 10
const MIN_START_GROUP = 3

function splitByStart(versions: FinderVersion[]): { suffix: string; versions: FinderVersion[] }[] {
  if (versions.length <= MAX_FAMILY_VERSIONS) return [{ suffix: '', versions }]
  const byStart = new Map<string, FinderVersion[]>()
  for (const version of versions) {
    const start = mainStart(version.starts)
    byStart.set(start, [...(byStart.get(start) ?? []), version])
  }
  const named = [...byStart].filter(([start, group]) => start && group.length >= MIN_START_GROUP)
  if (named.length < 2) return [{ suffix: '', versions }]
  const rest = versions.filter(version => !named.some(([, group]) => group.includes(version)))
  const formatStart = (start: string) => /^[A-Z]{2,}\b/.test(start) ? start : `${start.charAt(0).toLowerCase()}${start.slice(1)}`
  const parts = named.map(([start, group]) => ({ suffix: `from ${formatStart(start)}`, versions: group }))
  if (rest.length) parts.push({ suffix: 'other starts', versions: rest })
  return parts
}

export function familyNeighbours(family: FinderFamily, gameId: string) {
  const index = family.versions.findIndex(version => version.game.id === gameId)
  if (index < 0) return null
  return {
    family,
    index,
    total: family.versions.length,
    simpler: family.versions[index - 1]?.game ?? null,
    harder: family.versions[index + 1]?.game ?? null,
  }
}

// ---------------------------------------------------------------- simplified playbook index

export interface SimplifiedGameEntry {
  readonly kind: 'game'
  readonly key: string
  readonly game: Game
  readonly family: FinderFamily
}

export interface SimplifiedSeriesStep {
  /** Taken out of the library, but still part of its series. */
  readonly removed?: boolean
  readonly stepNumber: number
  readonly game: Game
}

export interface SimplifiedSeriesEntry {
  readonly kind: 'series'
  readonly key: string
  readonly id: string
  readonly label: string
  readonly alignment?: string
  readonly thread: CommonThreadId
  readonly steps: readonly SimplifiedSeriesStep[]
}

export type SimplifiedEntry = SimplifiedGameEntry | SimplifiedSeriesEntry

export interface SimplifiedSection {
  readonly id: string
  readonly position: FinderPositionId
  readonly side: FinderSide
  readonly label: string
  readonly items: readonly SimplifiedEntry[]
}

export interface SimplifiedIndex {
  readonly sections: ReadonlyMap<FinderPositionId, readonly SimplifiedSection[]>
  readonly gameIds: ReadonlySet<string>
}

/** A game of the full archive, with the subcategories that show it. A step of a series can have none: its series shows it. */
export interface ArchiveGame {
  readonly game: Game
  readonly sections: readonly string[]
  readonly formerTitle?: string
}

/** Finds the subcategories of the archive's games. The build does this, with the full curation tables (vite.config.ts). */
export function placeArchive(library: readonly Game[], archive: readonly Game[]): ArchiveGame[] {
  const sections = [...buildSimplifiedIndex([...library, ...archive]).sections.values()].flat()
  return archive.map(game => ({
    game,
    sections: sections.filter(section => section.items.some(item => item.kind === 'game' && item.game.id === game.id)).map(section => section.id),
  }))
}

/** The library as shown, with the games of the archive after its own in every subcategory. */
export function withArchive(library: SimplifiedIndex, archive: readonly ArchiveGame[]): SimplifiedIndex {
  const archiveIds = new Set(archive.map(({ game }) => game.id))
  const librarySections = new Map([...library.sections.values()].flat().map(section => [section.id, section]))
  // A series shows as long as one of its games is in the library. After that, its games are listed on their own.
  const inSeries = new Set([...librarySections.values()].flatMap(section => section.items).flatMap(item => item.kind === 'series' ? item.steps.map(step => step.game.id) : []))
  const belongsIn = ({ game: { id }, sections }: ArchiveGame, place: SimplifiedSectionSpec) => sections.length || inSeries.has(id)
    ? sections.includes(place.id)
    : place.items.some(item => item.kind === 'series' && item.stepIds.includes(id))
  const sections = new Map<FinderPositionId, SimplifiedSection[]>()
  for (const place of SIMPLIFIED_SECTIONS) {
    const own = (librarySections.get(place.id)?.items ?? []).map(item => item.kind === 'game' ? item
      : { ...item, steps: item.steps.map(step => archiveIds.has(step.game.id) ? { ...step, removed: false } : step) })
    const added = archive.filter(item => belongsIn(item, place)).map(({ game }): SimplifiedGameEntry => ({
      kind: 'game',
      key: `${place.id}|game|${game.id}`,
      game,
      family: {
        key: `archive|${game.id}`, title: game.title, position: place.position, side: place.side, problem: place.label,
        thread: 'connection', versions: [{ game, starts: [], roundShape: getRoundShape(game), scope: getGameScope(game) }], cohesion: 1,
      },
    }))
    const items = [...own, ...added]
    if (items.length) sections.set(place.position, [...(sections.get(place.position) ?? []), { ...place, items }])
  }
  return { sections, gameIds: new Set([...library.gameIds, ...archiveIds]) }
}

/** A series as shown in a section, as a family: the game dialog steps through it. */
export function simplifiedSeriesAsFamily(series: SimplifiedSeriesEntry, section: Pick<SimplifiedSection, 'position' | 'side' | 'label'>): FinderFamily {
  const versions: FinderVersion[] = series.steps.map(step => ({
    game: step.game,
    starts: [],
    alignment: series.alignment,
    roundShape: getRoundShape(step.game),
    scope: getGameScope(step.game),
  }))
  return {
    key: `${SERIES_FAMILY}${series.id}`,
    title: series.label,
    position: section.position,
    side: section.side,
    problem: section.label,
    thread: series.thread,
    versions,
    cohesion: 1,
  }
}

/** A series as a family, opened from its overview: the game dialog steps through it. */
export function getSeriesFamily(series: GameSeries, gameById: ReadonlyMap<string, Game>, seriesPlaces?: SeriesPlaces): FinderFamily {
  const place = getSeriesPlace(series, seriesPlaces)
  const steps = getSeriesSteps(series, gameById, seriesPlaces)
  return {
    key: `${SERIES_FAMILY}${series.id}`,
    title: series.label,
    position: place.position,
    side: place.side,
    problem: place.label,
    thread: place.thread,
    versions: steps.map(game => ({ game, starts: [], roundShape: getRoundShape(game), scope: getGameScope(game) })),
    cohesion: 1,
  }
}

const SERIES_FAMILY = 'simplified-series|'

/** The series a family stands for, or null for any other family. */
export function getFamilySeriesId(family: FinderFamily): string | null {
  return family.key.startsWith(SERIES_FAMILY) ? family.key.slice(SERIES_FAMILY.length) : null
}

/** The position a title starts with decides the subcategory, within the engagement the game is already in. */
const SECTION_BY_TITLE: Readonly<Record<string, readonly (readonly [RegExp, string])[]>> = {
  standing: [
    [/^Rear Body Lock\b/i, 'standing-behind'],
    [/^Standing Over\/Under\b/i, 'standing-clinch'],
    [/^(?:Single|Double) Leg\b/i, 'standing-legs'],
  ],
  'guarded-bottom': [
    [/^(?:K-Guard|(?:Reverse )?De La Riva)\b/i, 'guarded-bottom-outside'],
    [/^(?:Half|Quarter) Guard\b/i, 'guarded-bottom-half'],
    [/^(?:(?:Reverse )?Closed Guard|Triangle|Armbar|Kimura)\b/i, 'guarded-bottom-closed'],
    [/^(?:Seated Guard|Butterfly Guard|Double Seated)\b/i, 'guarded-bottom-seated'],
    [/^(?:Supine Guard|Inside Position|Reverse X)\b/i, 'guarded-bottom-supine'],
  ],
  'guarded-top': [
    [/^(?:(?:Passing )?Half Guard|Quarter Guard|Knee Cut)\b/i, 'guarded-top-half'],
    [/^Double Under\b/i, 'guarded-top-under'],
  ],
  'pinning-finishing': [
    [/^(?:Front Headlock|Triangle|Armbar|Kimura)\b/i, 'pinning-submissions'],
    [/^Turtle\b/i, 'pinning-turtle'],
    [/^Back (?:Control|Taking)\b/i, 'pinning-back'],
    [/^(?:Pin|Mount)\b/i, 'pinning-hold'],
  ],
  legs: [
    [/^(?:Double Seated )?Leg Drag\b/i, 'ws-comeup'],
    [/^Knee Bar\b/i, 'ws-finish'],
  ],
}

type SectionPlacement = Pick<FinderPlacement, 'position' | 'side' | 'problem' | 'alignment'>

/** Subcategory for a game that is not listed in SIMPLIFIED_SECTIONS, such as one a coach just made. */
export function defaultSectionFor(title: string, { position, side, problem, alignment }: SectionPlacement): string {
  const byTitle = SECTION_BY_TITLE[position === 'guarded' ? `guarded-${side === 'top' ? 'top' : 'bottom'}` : position]
    ?.find(([pattern]) => pattern.test(title))
  if (byTitle) return byTitle[1]
  if (position === 'standing') {
    if (problem === 'Lock hands around center mass') return 'standing-clinch'
    if (problem === 'Attack & finish legs' || problem === 'Destabilize to hands, knees or hips') return 'standing-legs'
    if (problem === 'Get behind & control from behind') return 'standing-behind'
    return 'standing-handfight'
  }
  if (position === 'guarded') {
    if (side === 'top') {
      if (alignment === 'Half & Knee shield') return 'guarded-top-half'
      return problem === 'Clear feet & hold the knee line' ? 'guarded-top-clear' : 'guarded-top-hips'
    }
    if (alignment === 'Closed guard') return 'guarded-bottom-closed'
    if (alignment === 'Half & Knee shield') return 'guarded-bottom-half'
    if (alignment === K_GUARD_ALIGNMENT) return 'guarded-bottom-outside'
    return problem === 'Build height & wrestle up' || problem === 'Attach to upper body & attack' ? 'guarded-bottom-seated' : 'guarded-bottom-supine'
  }
  if (position === 'pinning-finishing') {
    if (problem === 'Finish strangles & breaks') return 'pinning-submissions'
    if (alignment === 'Chest-to-back & Back') return 'pinning-back'
    if (alignment === 'Turtle & Front headlock') return 'pinning-turtle'
    return problem === 'Isolate & trap limbs' ? 'pinning-submissions' : 'pinning-hold'
  }
  if (position === 'whole-space') return problem === OTHER_GAMES ? 'ws-other' : 'ws-across'
  if (problem === 'Enter an entanglement') return 'ws-enter'
  if (problem === 'Come up or take the back') return 'ws-comeup'
  if (problem === 'Secure a finishing grip' || problem === 'Finish a leg break') return 'ws-finish'
  return 'ws-control'
}

/** The library as shown: the curated games and series of every subcategory, then the remaining games, most used first. */
export function buildSimplifiedIndex(
  games: readonly Game[],
  usageCounts: Readonly<Record<string, number>> = {},
  /** Lookup for series steps that are no longer in the library. */
  viewableGames: readonly Game[] = [],
  seriesPlaces: SeriesPlaces = NO_SERIES_PLACES,
): SimplifiedIndex {
  const byId = new Map(games.map(game => [game.id, game]))
  const viewableById = new Map(viewableGames.map(game => [game.id, game]))

  // Every game has a family: the one at an engagement if it has one there, otherwise its first.
  const familyById = new Map<string, FinderFamily>()
  const familyByPosition = new Map<string, FinderFamily>()
  for (const family of buildFinderIndex(games, seriesPlaces).families) {
    for (const { game } of family.versions) {
      const key = `${family.position}|${game.id}`
      if (!familyByPosition.has(key)) familyByPosition.set(key, family)
      if (!familyById.has(game.id)) familyById.set(game.id, family)
    }
  }
  const familyOf = (id: string, position: FinderPositionId) => familyByPosition.get(`${position}|${id}`) ?? familyById.get(id)!
  const alignmentOf = (id: string) => familyById.get(id)!.versions.find(version => version.game.id === id)!.alignment

  const gameIds = new Set<string>()
  const itemsBySection = new Map<string, SimplifiedEntry[]>(SIMPLIFIED_SECTIONS.map(section => [section.id, []]))
  const addGame = (sectionId: string, game: Game, family: FinderFamily) => {
    gameIds.add(game.id)
    itemsBySection.get(sectionId)?.push({ kind: 'game', key: `${sectionId}|game|${game.id}`, game, family })
  }

  // Games a coach moved out of the section that lists them go to the picked section instead.
  const movedGames = new Map<string, Game>()
  const staysIn = (game: Game, sectionId: string) => {
    const picked = getPickedPlace(game)
    if (!picked || picked.section === sectionId) return true
    movedGames.set(game.id, game)
    return false
  }
  const movedSeries = new Map<string, { section: string; entry: SimplifiedSeriesEntry }>()

  for (const section of SIMPLIFIED_SECTIONS) {
    for (const item of section.items) {
      if (item.kind === 'game') {
        const game = byId.get(item.gameId)
        if (game && staysIn(game, section.id)) addGame(section.id, game, familyOf(game.id, section.position))
        continue
      }
      const series = getSeries(item.id)!
      const place = getSeriesPlace(series, seriesPlaces)
      const sectionId = place === series.home ? section.id : place.section
      const first = item.stepIds.map(id => byId.get(id)).filter(game => game && staysIn(game, sectionId))[0]
      if (!first) continue
      const steps = item.stepIds
        .map(id => byId.get(id) ?? viewableById.get(id))
        .filter(game => game !== undefined)
        .filter(game => !byId.has(game.id) || (getPickedPlace(game)?.section ?? sectionId) === sectionId)
      for (const game of steps) if (byId.has(game.id)) gameIds.add(game.id)
      const entry: SimplifiedSeriesEntry = {
        kind: 'series',
        key: `${sectionId}|series|${item.id}`,
        id: item.id,
        label: item.label,
        alignment: item.alignment ?? alignmentOf(first.id),
        thread: familyOf(first.id, place.position).thread,
        steps: steps.map((game, step) => ({ ...(byId.has(game.id) ? {} : { removed: true }), stepNumber: step + 1, game })),
      }
      if (sectionId === section.id) itemsBySection.get(sectionId)!.push(entry)
      else movedSeries.set(item.id, { section: sectionId, entry })
    }
  }

  for (const { section, entry } of movedSeries.values()) {
    const items = itemsBySection.get(section)!
    if (!items.some(item => item.key === entry.key)) items.push(entry) // the picked section can list it already
  }
  // The rest: games that were moved, then the ones no section lists, most used first.
  const rest = games
    .filter(game => !movedGames.has(game.id))
    .sort((a, b) => (usageCounts[b.id] ?? 0) - (usageCounts[a.id] ?? 0) || a.title.localeCompare(b.title))
  for (const game of [...movedGames.values(), ...rest]) {
    if (gameIds.has(game.id)) continue
    const family = familyById.get(game.id)!
    addGame(getPickedPlace(game)?.section ?? defaultSectionFor(game.title, { ...family, alignment: alignmentOf(game.id) }), game, family)
  }

  const sections = new Map<FinderPositionId, SimplifiedSection[]>()
  for (const { id, position, side, label } of SIMPLIFIED_SECTIONS) {
    const items = itemsBySection.get(id)!
    if (items.length) sections.set(position, [...(sections.get(position) ?? []), { id, position, side, label, items }])
  }
  return { sections, gameIds }
}
