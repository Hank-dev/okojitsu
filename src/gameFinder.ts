// Pure logic for the ecological game finder. No React imports.
//
// Two ecological lenses over the same catalogue:
// 1. By Engagement (Standing · Guarded · Pinning & Finishing · Whole Space) → Key Problem (by side) → Game Families
// 2. By Common Thread (Greg Souders' invariant cycle across Standing → Guarded → Pinning & Finishing → Whole Space)
//
// Every game is also classified by practice-design Round Shape (Cont/Term, Terminal, Cont/Cont) and
// Constraint Scope (General, Narrow, Expanded, Self-scaled) so coaches can sequence Game 1 → 2 → 3.
import { FINDER_GROUPS } from './finderGroups'
import { PRECOMPUTED_SEED_FINDER_META } from './data/seedFinderMeta'
import { isUnmodifiedSeedGame } from './seedRegistry'
import {
  ADVANCED_CURATED_BUNDLES, ADVANCED_EXCLUDED_IDS, ECO_SAVANT_EXTRA_BY_ID, ECO_SAVANT_EXTRA_IDS,
  SIMPLIFIED_EXCLUDED_IDS, SIMPLIFIED_GAME_ALIASES, SIMPLIFIED_SECTIONS, type CuratedAdvancedBundle,
} from './finderCuration'
import { RETIRED_SEED_GAMES } from './retiredGames'
import { K_GUARD_ALIGNMENT, K_GUARD_START, getGuardObjectives, getGuardStarts, getGuardVariations } from './guardObjectives'
import { LEG_LOCKS, getLegLockStart, savedLegLockGroup, suggestLegLockGroup } from './legLockTaxonomy'
import { getPassingObjectives, getPassingStarts, getPassingVariations } from './passingObjectives'
import { getPinningObjective, getPinningStarts, getPinningVariations } from './pinningObjectives'
import type { Game } from './types'
import { reviewedWrestlingGoals, wrestlingFamilies } from './wrestlingCatalogue'
import { handLockFamilies } from './wrestlingHandLocks'
import { LOCK_HANDS_OBJECTIVE, WRESTLING_START_GROUPS, getWrestlingObjectives, getWrestlingStarts, getWrestlingVariations } from './wrestlingObjectives'

export type FinderPositionId = 'standing' | 'guarded' | 'pinning-finishing' | 'whole-space'
export type FinderSide = 'any' | 'bottom' | 'top' | 'attack' | 'defend'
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
  hint: string
  sides: readonly { id: FinderSide; label: string }[]
  alignments?: readonly string[]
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
    hint: 'Hand-fighting, inside space, body locks, destabilization & takedowns',
    sides: [{ id: 'any', label: 'Either player' }],
  },
  {
    id: 'guarded',
    label: 'Guarded',
    hint: 'Any in front of the legs — open, seated, supine, half & closed guard',
    sides: [{ id: 'bottom', label: 'Guard player' }, { id: 'top', label: 'Passer' }],
    alignments: ['Open / Supine & Seated', K_GUARD_ALIGNMENT, 'Half & Knee shield', 'Closed guard'],
  },
  {
    id: 'pinning-finishing',
    label: 'Pinning & Finishing',
    hint: 'Past the legs — chest-to-chest, chest-to-back, turtle, upper-body breaks & strangles',
    sides: [{ id: 'top', label: 'Top / Attacker' }, { id: 'bottom', label: 'Bottom / Escaping' }],
    alignments: ['Chest-to-chest', 'Chest-to-back & Back', 'Turtle & Front headlock'],
  },
  {
    id: 'whole-space',
    label: 'Whole Space & Legs',
    hint: 'Breaking the gentleman’s agreement — height transitions, leg entanglements, breaks & open rounds',
    sides: [{ id: 'attack', label: 'Whole space & leg attacks' }, { id: 'defend', label: 'Defending legs & top control' }],
  },
]

export const COMMON_THREADS: readonly CommonThreadMeta[] = [
  { id: 'connection', label: 'Connection & Inside Space', hint: 'Make and maintain contact; win inside space before advancing' },
  { id: 'segmentation', label: 'Segmentation (Past Limbs)', hint: 'Clear lines of demarcation — feet → knees → hips, hands → elbows → shoulders' },
  { id: 'destabilization', label: 'Destabilization (Break Base)', hint: 'Remove base points; force hands, knees or hips to the mat; build height' },
  { id: 'immobilization', label: 'Immobilization (Center Mass)', hint: 'Cover hips and shoulders simultaneously; incomplete → complete pin & rides' },
  { id: 'isolation-finishing', label: 'Isolation, Breaking & Strangling', hint: 'Base joint + separation + straighten/twist, or remove defenders to strangle' },
  { id: 'regain-states', label: 'Regain Fightable States', hint: 'Frames, rotation, basing & escapes — deny pins, retain guard, stand up' },
]

export const ROUND_SHAPES: readonly { id: RoundShape; label: string; short: string; hint: string }[] = [
  { id: 'cont-term', label: 'Cont / Term (Foundations)', short: 'Cont/Term', hint: 'One side maintains continuously, the other plays to a reset — built-in pauses' },
  { id: 'terminal', label: 'Terminal / Terminal', short: 'Terminal', hint: 'Defined win condition for both sides' },
  { id: 'cont-cont', label: 'Cont / Cont (Advanced)', short: 'Cont/Cont', hint: 'Both sides maintain continuously — high physical & cognitive load' },
]

export const GAME_SCOPES: readonly { id: GameScope; label: string; short: string; hint: string }[] = [
  { id: 'general', label: 'General exposure', short: 'General', hint: 'Broad task, open exploration' },
  { id: 'narrow', label: 'Narrow / Line of demarcation', short: 'Narrow', hint: 'Focused constraint or line to highlight one affordance' },
  { id: 'expanded', label: 'Expanded / Multi-condition', short: 'Expanded', hint: 'Multiple conditions or fuller integration' },
  { id: 'self-scaled', label: 'Self-scaled', short: 'Scaled', hint: 'Choose-your-tier or win-gated difficulty progression' },
]

export interface FinderPlacement {
  position: FinderPositionId
  side: FinderSide
  problem: string
  /** Reviewed family title; a game without one is a family of its own. */
  family?: string
  starts: readonly string[]
  /** Ecological alignment cluster within Guarded or Pinning & Finishing. */
  alignment?: string
  /** Optional sub-focus pill inside large problems (e.g. Inside ties vs. Touches). */
  subfocus?: string
  /** Cross-engagement Common Thread invariant. */
  thread: CommonThreadId
}

export interface FinderVersion {
  game: Game
  starts: readonly string[]
  alignment?: string
  subfocus?: string
  roundShape: RoundShape
  scope: GameScope
  savantExtra?: boolean
  savantNote?: string
  replacedById?: string
}

export function isSavantExtra(gameId: string): boolean {
  return ECO_SAVANT_EXTRA_IDS.has(gameId)
}

export function getSavantExtraNote(gameId: string): string | undefined {
  return ECO_SAVANT_EXTRA_BY_ID.get(gameId)?.distinctConstraint
}

export function getSavantReplacedById(gameId: string): string | undefined {
  return Object.hasOwn(RETIRED_SEED_GAMES, gameId) ? RETIRED_SEED_GAMES[gameId] : undefined
}

export interface FinderFamily {
  key: string
  title: string
  position: FinderPositionId
  side: FinderSide
  problem: string
  thread: CommonThreadId
  /** A mirrored family lists the same games for the other player's problem. */
  mirror: boolean
  versions: FinderVersion[]
  /** The one game to run by default: the curated default, else the most typical version. */
  representative: string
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
  'whole-space|Even / double seated',
  'whole-space|Grounded vs standing',
  'whole-space|Connect hands — other starts',
  'whole-space|Entanglement or upper-body control',
  'whole-space|Inside position (no entanglement yet)',
])
const SAME_GAME = new Set(['whole-space|Continuous round'])

export function hasDefaultGame(family: FinderFamily) {
  if (family.versions.length < 2) return false
  const key = `${family.position}|${family.title}`
  if (SAME_GAME.has(key)) return true
  return !DIFFERENT_GAMES.has(key) && family.cohesion >= DEFAULT_GAME_COHESION
}

export interface FinderProblem {
  key: string
  side: FinderSide
  label: string
  mirror: boolean
  families: FinderFamily[]
}

export interface FinderThreadGroup {
  engagement: FinderPosition
  families: FinderFamily[]
}

export interface FinderIndex {
  /** Every family once (mirrored copies live only in `problems`). */
  families: FinderFamily[]
  problems: Map<FinderPositionId, FinderProblem[]>
  /** Non-mirrored families grouped by Common Thread, ordered Standing → Guarded → Pinning & Finishing → Whole Space. */
  threads: Map<CommonThreadId, FinderThreadGroup[]>
}

const VAGUE_START = /^(?:Other|Mixed|Open or)/

export function mainStart(starts: readonly string[]) {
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
const finderIndexCache = new WeakMap<readonly Game[], FinderIndex>()
const savantIndexCache = new WeakMap<readonly Game[], FinderIndex>()
const titleCollator = new Intl.Collator()

export type PrecomputedSeedFinderMeta = {
  readonly placements: FinderPlacement[]
  readonly scope: GameScope
  readonly roundShape: RoundShape
}

/** Seed game object references pre-populated at build time so unchanged seed games skip regex classification. */
export function primeSeedFinderMeta(entries: ReadonlyArray<readonly [Game, PrecomputedSeedFinderMeta]>): void {
  for (let i = 0; i < entries.length; i++) {
    const [game, meta] = entries[i]
    placementsCache.set(game, meta.placements)
    gameScopeCache.set(game, meta.scope)
    roundShapeCache.set(game, meta.roundShape)
  }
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

// ---------------------------------------------------------------- key problem lists

const STANDING_PROBLEMS = [
  'Win grips & inside space',
  'Lock hands around center mass',
  'Destabilize to hands, knees or hips',
  'Attack & finish legs',
  'Get behind & control from behind',
] as const

const GUARDED_BOTTOM_PROBLEMS = [
  'Keep connection & inside space',
  'Destabilize the passer',
  'Build height & wrestle up',
  'Attach to upper body & attack',
  'Enter an entanglement',
] as const

const GUARDED_TOP_PROBLEMS = [
  'Stay on top & keep them down',
  'Clear feet & hold the knee line',
  'Advance past legs to hips',
  'Beat frames & complete the pass',
] as const

const WHOLE_SPACE_ATTACK_PROBLEMS = [
  'Control across heights',
  'Constrained sparring',
  'Enter an entanglement',
  'Keep & upgrade the entanglement',
  'Secure a finishing grip',
  'Finish a leg break',
  'Come up or take the back',
] as const

const WHOLE_SPACE_DEFEND_PROBLEMS = [
  'Escape or defend the leg',
  'Stay on top & deny entries',
] as const

const PINNING_TOP_PROBLEMS = [
  'Break down base & ride',
  'Complete & hold the pin',
  'Isolate & trap limbs',
  'Finish strangles',
  'Finish joint breaks',
  'Transition & upgrade control',
] as const

const PINNING_BOTTOM_PROBLEMS = [
  'Create space & recover guard',
  'Turn, rotate & reverse',
  'Base up & stand up',
  'Defend & escape submissions',
] as const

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
const curatedOrder = new Map<string, readonly string[]>()
for (const { title, gameIds } of [...handLockFamilies, ...wrestlingFamilies]) {
  for (const id of gameIds) if (!standingFamilyOf.has(id)) standingFamilyOf.set(id, title)
  if (!curatedOrder.has(title)) curatedOrder.set(title, gameIds)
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

function legacyStandingProblem(game: Game): string {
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

function isStrangleGame(game: Game): boolean {
  const text = `${game.title} ${game.subcategory ?? ''} ${(game.subcategories ?? []).join(' ')} ${game.players.map(player => player.objective).join(' ')}`
  const hasStrangle = /\b(?:strangle|choke|rnc|guillotine|darce|d'arce|anaconda|triangle|head[- ]and[- ]arm|neck)\b/i.test(text)
  const hasBreak = /\b(?:arm[- ]?lock|armbar|kimura|americana|heel hook|ankle lock|kneebar|toe hold|wrist lock|joint lock|straighten|twist)\b/i.test(text)
  return hasStrangle && !hasBreak
}

function classifyStanding(game: Game, legacyProb: string, family: string | undefined, starts: readonly string[]): FinderPlacement {
  const text = `${game.title} ${game.startingPosition} ${game.players.map(player => player.objective).join(' ')}`
  switch (legacyProb) {
    case 'Fight for grips and inside position': {
      const defensive = /\b(?:defense|deny|hand[- ]denial|reattack|break connection)\b/i.test(game.id + ' ' + game.title)
      return { position: 'standing', side: 'any', problem: 'Win grips & inside space', family, starts, subfocus: 'Inside ties & elbows', thread: defensive ? 'regain-states' : 'connection' }
    }
    case 'Score consecutive touches':
      return { position: 'standing', side: 'any', problem: 'Win grips & inside space', family, starts, subfocus: 'Consecutive touches', thread: 'connection' }
    case 'Keep or break a connection': {
      const defensive = /\b(?:defense|deny|hand[- ]denial|reattack|break connection)\b/i.test(game.id + ' ' + game.title)
      return { position: 'standing', side: 'any', problem: 'Win grips & inside space', family, starts, subfocus: 'Keep or break connection', thread: defensive ? 'regain-states' : 'connection' }
    }
    case LOCK_HANDS_OBJECTIVE: {
      const subfocus = /touch/i.test(family ?? game.title)
        ? 'Touches to lock'
        : starts.includes('Clinch and ties') && !starts.includes('Standing neutral')
          ? 'From clinch & underhooks'
          : 'From neutral standing'
      return { position: 'standing', side: 'any', problem: 'Lock hands around center mass', family, starts, subfocus, thread: 'segmentation' }
    }
    case 'Off-balance to hands, knees or hips':
    case 'Sweep or trip the opponent':
      return { position: 'standing', side: 'any', problem: 'Destabilize to hands, knees or hips', family, starts, thread: 'destabilization' }
    case 'Get to a leg':
    case 'Finish a leg attack':
      return { position: 'standing', side: 'any', problem: 'Attack & finish legs', family, starts, thread: 'destabilization' }
    case 'Get behind or control from behind':
      return { position: 'standing', side: 'any', problem: 'Get behind & control from behind', family, starts, thread: 'immobilization' }
    case 'Play an open wrestling round':
      return { position: 'whole-space', side: 'attack', problem: 'Constrained sparring', family: family ?? 'Open standing rounds', starts, thread: 'destabilization' }
    default: {
      if (/\badcc\b|simulation|full round|open round/i.test(text)) {
        return { position: 'whole-space', side: 'attack', problem: 'Constrained sparring', family, starts, thread: 'destabilization' }
      }
      if (/\bsingle[- ]?leg\b|\bdouble[- ]?leg\b/i.test(text)) {
        return { position: 'standing', side: 'any', problem: 'Attack & finish legs', family, starts, thread: 'destabilization' }
      }
      if (/\btakedown\b|to ground/i.test(text)) {
        return { position: 'standing', side: 'any', problem: 'Destabilize to hands, knees or hips', family, starts, thread: 'destabilization' }
      }
      if (/\bdefense\b/i.test(game.title)) {
        return { position: 'standing', side: 'any', problem: 'Win grips & inside space', family, starts, subfocus: 'Keep or break connection', thread: 'regain-states' }
      }
      return { position: 'standing', side: 'any', problem: 'Win grips & inside space', family, starts, subfocus: /connect/i.test(game.title) ? 'Keep or break connection' : 'Inside ties & elbows', thread: 'connection' }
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
      return { position: 'whole-space', side: 'attack', problem: 'Enter an entanglement', family: legSkillFamily({ title: family ?? '', players: [], constraints: [] } as unknown as Game, 'Enter an entanglement'), starts, thread: 'isolation-finishing' }
    case 'Play open or transitional rounds':
      return { position: 'whole-space', side: 'attack', problem: 'Control across heights', family, starts, thread: 'destabilization' }
    default:
      return { position: 'guarded', side: 'bottom', problem: 'Keep connection & inside space', family, starts, alignment, thread: 'connection' }
  }
}

function classifyGuardTop(legacyProb: string, family: string | undefined, starts: readonly string[], alignment: string): FinderPlacement {
  switch (legacyProb) {
    case 'Stay on top and keep them down':
      return { position: 'guarded', side: 'top', problem: 'Stay on top & keep them down', family, starts, alignment, thread: 'immobilization' }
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
      return { position: 'whole-space', side: 'attack', problem: 'Constrained sparring', family, starts, thread: 'segmentation' }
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
      if (/\b(?:50[ /-]?50|80[ /-]?20|90[ /-]?10|saddle|cross ashi|woj|upgrade)\b/i.test(title)) {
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
      return 'Capture the toes & build false grip'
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
      if (/\b(?:heel|toe|ankle|false grip|hide)\b/i.test(text)) return 'Hide the heel & deny toe capture'
      return 'Win inside position & clear the knee line'
    }
    case 'Keep them down':
      return 'Keep hips pinned & deny stand-ups'
    default:
      return 'Win inside position to entangle'
  }
}

function classifyLegLock(game: Game): FinderPlacement {
  const group = savedLegLockGroup(game) ?? suggestLegLockGroup(game)
  const objective = group?.objective ?? 'Other leg-lock games'
  const start = getLegLockStart(game)
  const starts = [start]
  const family = legSkillFamily(game, objective)

  switch (objective) {
    case 'Enter an entanglement':
      return { position: 'whole-space', side: 'attack', problem: 'Enter an entanglement', family, starts, thread: 'isolation-finishing' }
    case 'Keep the entanglement':
    case 'Switch or upgrade the entanglement':
      return { position: 'whole-space', side: 'attack', problem: 'Keep & upgrade the entanglement', family, starts, thread: 'isolation-finishing' }
    case 'Keep them down':
      return { position: 'whole-space', side: 'defend', problem: 'Stay on top & deny entries', family, starts, thread: 'immobilization' }
    case 'Secure a finishing grip':
      return { position: 'whole-space', side: 'attack', problem: 'Secure a finishing grip', family, starts, thread: 'isolation-finishing' }
    case 'Finish a submission':
      return { position: 'whole-space', side: 'attack', problem: 'Finish a leg break', family, starts, thread: 'isolation-finishing' }
    case 'Come up or take the back':
      return { position: 'whole-space', side: 'attack', problem: 'Come up or take the back', family, starts, thread: 'immobilization' }
    case 'Escape or defend the leg':
      return { position: 'whole-space', side: 'defend', problem: 'Escape or defend the leg', family, starts, thread: 'regain-states' }
    default: {
      if (/whole space/i.test(game.title)) {
        return { position: 'whole-space', side: 'attack', problem: 'Control across heights', family: 'Play the whole space', starts, thread: 'destabilization' }
      }
      if (/regular round/i.test(game.title)) {
        return { position: 'whole-space', side: 'attack', problem: 'Constrained sparring', family: 'Full rounds with win conditions from class', starts, thread: 'isolation-finishing' }
      }
      return { position: 'whole-space', side: 'attack', problem: 'Enter an entanglement', family: legSkillFamily(game, 'Enter an entanglement'), starts, thread: 'isolation-finishing' }
    }
  }
}

function isolateSubfocus(text: string): string {
  if (/figure[- ]four|kimura/i.test(text)) return 'Figure-four / Kimura'
  if (/head[- ]and[- ]arm/i.test(text)) return 'Head & arm'
  if (/trap|rear strangle/i.test(text)) return 'Arm traps & rear setup'
  return 'Armlock breaking'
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
      return { position: 'pinning-finishing', side: 'bottom', problem: 'Base up & stand up', family, starts, alignment: 'Chest-to-chest', thread: 'regain-states' }
    }
    if (problem === 'Finish a submission') {
      const strangle = isStrangleGame(game)
      return { position: 'pinning-finishing', side: 'top', problem: strangle ? 'Finish strangles' : 'Finish joint breaks', family, starts, alignment: 'Chest-to-chest', thread: 'isolation-finishing' }
    }
    return { position: 'pinning-finishing', side: 'top', problem: 'Isolate & trap limbs', family, starts, alignment: 'Chest-to-chest', subfocus: isolateSubfocus(`${family} ${game.title}`), thread: 'isolation-finishing' }
  }
  if (position === 'turtle') {
    if (side === 'bottom') {
      return { position: 'pinning-finishing', side: 'bottom', problem: 'Base up & stand up', family, starts: [], alignment: 'Turtle & Front headlock', thread: 'regain-states' }
    }
    if (problem === 'Take the back from turtle') {
      return { position: 'pinning-finishing', side: 'top', problem: 'Complete & hold the pin', family, starts: [], alignment: 'Turtle & Front headlock', thread: 'immobilization' }
    }
    if (problem === 'Finish from the front headlock') {
      return { position: 'pinning-finishing', side: 'top', problem: 'Finish strangles', family, starts: [], alignment: 'Turtle & Front headlock', thread: 'isolation-finishing' }
    }
    return { position: 'pinning-finishing', side: 'top', problem: 'Break down base & ride', family, starts: [], alignment: 'Turtle & Front headlock', thread: 'destabilization' }
  }
  if (position === 'back') {
    if (problem === 'Trap an arm') {
      return { position: 'pinning-finishing', side: 'top', problem: 'Isolate & trap limbs', family, starts: [], alignment: 'Chest-to-back & Back', subfocus: 'Arm traps & rear setup', thread: 'isolation-finishing' }
    }
    if (problem === 'Finish the rear strangle') {
      return { position: 'pinning-finishing', side: 'top', problem: 'Finish strangles', family, starts: [], alignment: 'Chest-to-back & Back', thread: 'isolation-finishing' }
    }
    if (problem === 'Move from the back to a pin or armlock') {
      return { position: 'pinning-finishing', side: 'top', problem: 'Transition & upgrade control', family, starts: [], alignment: 'Chest-to-back & Back', thread: 'immobilization' }
    }
    return { position: 'pinning-finishing', side: 'top', problem: 'Complete & hold the pin', family, starts: [], alignment: 'Chest-to-back & Back', thread: 'immobilization' }
  }
  // open / whole-space
  if (problem === 'Navigate the whole space' || problem === 'Reach mount, back mount or a submission') {
    return { position: 'whole-space', side: 'attack', problem: 'Control across heights', family, starts: [], thread: problem === 'Navigate the whole space' ? 'destabilization' : 'immobilization' }
  }
  return { position: 'whole-space', side: 'attack', problem: 'Constrained sparring', family, starts: [], thread: 'immobilization' }
}

function fallbackPlacement(game: Game): FinderPlacement {
  const text = `${game.title} ${game.startingPosition}`
  const sub = `${game.subcategory ?? ''} ${(game.subcategories ?? []).join(' ')} ${game.title}`
  switch (game.category) {
    case 'turtle':
      return { position: 'pinning-finishing', side: 'top', problem: 'Break down base & ride', starts: [], alignment: 'Turtle & Front headlock', thread: 'destabilization' }
    case 'back-control':
      return /strangle|choke|rnc/i.test(sub)
        ? { position: 'pinning-finishing', side: 'top', problem: 'Finish strangles', starts: [], alignment: 'Chest-to-back & Back', thread: 'isolation-finishing' }
        : /arm[ -]?trap/i.test(sub)
          ? { position: 'pinning-finishing', side: 'top', problem: 'Isolate & trap limbs', starts: [], alignment: 'Chest-to-back & Back', thread: 'isolation-finishing' }
          : { position: 'pinning-finishing', side: 'top', problem: 'Complete & hold the pin', starts: [], alignment: 'Chest-to-back & Back', thread: 'immobilization' }
    case 'submissions':
      if (/front head ?lock/i.test(text)) {
        return { position: 'pinning-finishing', side: 'top', problem: 'Finish strangles', starts: [], alignment: 'Turtle & Front headlock', thread: 'isolation-finishing' }
      }
      if (/\btriangle\b|\bclosed guard\b/i.test(text)) {
        return { position: 'guarded', side: 'bottom', problem: 'Attach to upper body & attack', starts: [], alignment: 'Closed guard', thread: 'isolation-finishing' }
      }
      if (/\b(?:back control|chest[ -]to[ -]back|rear naked|seatbelt)\b/i.test(text)) {
        return { position: 'pinning-finishing', side: 'top', problem: 'Finish strangles', starts: [], alignment: 'Chest-to-back & Back', thread: 'isolation-finishing' }
      }
      return {
        position: 'pinning-finishing', side: 'top',
        problem: isStrangleGame(game) ? 'Finish strangles' : 'Finish joint breaks',
        starts: pinStarts(game), alignment: 'Chest-to-chest', thread: 'isolation-finishing',
      }
    case 'whole-space':
      return { position: 'whole-space', side: 'attack', problem: 'Control across heights', starts: [], thread: 'destabilization' }
    case 'stand-up':
      return { position: 'guarded', side: 'bottom', problem: 'Build height & wrestle up', starts: [], alignment: 'Open / Supine & Seated', thread: 'destabilization' }
    default:
      return { position: 'whole-space', side: 'attack', problem: 'Constrained sparring', starts: [], thread: 'immobilization' }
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
        return [{ position: 'pinning-finishing', side: 'top', problem: 'Break down base & ride', family, starts, alignment: 'Turtle & Front headlock', thread: 'destabilization' }]
      }
      const alignment = starts.includes('Chest-to-back') && !starts.includes('Mount') && !starts.includes('Side control')
        ? 'Chest-to-back & Back'
        : starts.includes('Turtle or grounded ride') && !starts.includes('Mount') && !starts.includes('Side control')
          ? 'Turtle & Front headlock'
          : 'Chest-to-chest'
      if (objective === 'Finish a submission') {
        return [{ position: 'pinning-finishing', side: 'top', problem: isStrangleGame(game) ? 'Finish strangles' : 'Finish joint breaks', family, starts, alignment, thread: 'isolation-finishing' }]
      }
      if (objective === 'Build or hold a submission setup') {
        return [{ position: 'pinning-finishing', side: 'top', problem: 'Isolate & trap limbs', family, starts, alignment, subfocus: isolateSubfocus(`${family ?? ''} ${game.title}`), thread: 'isolation-finishing' }]
      }
      return [{ position: 'pinning-finishing', side: 'top', problem: 'Complete & hold the pin', family, starts, alignment, thread: 'immobilization' }]
    }
    case LEG_LOCKS:
      return [classifyLegLock(game)]
  }
  const reviewed = reviewedPlacements.get(game.id)
  if (reviewed) return reviewed.map(entry => classifyReviewed(game, entry))
  return [fallbackPlacement(game)]
}

/** Classifies a top/attacker Pinning & Finishing game into the escaping player's specific Greg-native problem. */
function classifyEscapeProblem(game: Game, topProblem: string): typeof PINNING_BOTTOM_PROBLEMS[number] {
  const bot = game.players.find(player => /\b(?:bottom|defend|escap|turtle|seated|supine|guard)\b/i.test(player.role)) ?? game.players[1]
  const text = `${bot?.objective ?? ''} ${bot?.winCondition ?? ''} ${game.roundOutcome ?? ''}`.toLowerCase()
  const isSubProblem = topProblem === 'Isolate & trap limbs' || topProblem === 'Finish strangles' || topProblem === 'Finish joint breaks'
  if (
    isSubProblem
    && /\b(?:clear|free|defend|protect|escape|pull.*(?:arm|elbow)|separate|hands? (?:on|protect)|chin|untrap|no sub|survive)\b/i.test(text)
    && !/\b(?:legs? back in front|guard|stand up|get to.*feet|all fours)\b/i.test(text)
  ) {
    return 'Defend & escape submissions'
  }
  if (/\b(?:stand up|get to (?:your |their )?feet|get up|build height|wrestle up|hands and knees|all fours|knee\w* under)\b/i.test(text)) {
    return 'Base up & stand up'
  }
  if (/\b(?:legs? (?:back )?in front|knees? (?:back )?in front|recover guard|reguard|closed guard|half guard|elbows? (?:back )?to (?:your |their )?(?:body|ribs|side)|frame|create space)\b/i.test(text)) {
    return 'Create space & recover guard'
  }
  if (/\b(?:turn|face|back off|shoulders? off|roll|revers|sweep|top position|come on top|get on top|rotate)\b/i.test(text)) {
    return 'Turn, rotate & reverse'
  }
  return isSubProblem ? 'Defend & escape submissions' : 'Create space & recover guard'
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

function problemOrder(position: FinderPositionId, side: FinderSide): readonly string[] {
  switch (position) {
    case 'standing': return STANDING_PROBLEMS
    case 'guarded': return side === 'bottom' ? GUARDED_BOTTOM_PROBLEMS : GUARDED_TOP_PROBLEMS
    case 'pinning-finishing': return side === 'top' ? PINNING_TOP_PROBLEMS : PINNING_BOTTOM_PROBLEMS
    case 'whole-space': return side === 'attack' ? WHOLE_SPACE_ATTACK_PROBLEMS : WHOLE_SPACE_DEFEND_PROBLEMS
  }
}

function sortProblems(problems: FinderProblem[], position: FinderPosition) {
  const sideRank = new Map(position.sides.map((side, index) => [side.id, index]))
  return problems.sort((a, b) => {
    const side = (sideRank.get(a.side) ?? 9) - (sideRank.get(b.side) ?? 9)
    if (side) return side
    const order = problemOrder(position.id, a.side)
    const rank = (label: string) => { const index = order.indexOf(label); return index < 0 ? 999 : index }
    return rank(a.label) - rank(b.label) || titleCollator.compare(a.label, b.label)
  })
}

/** Beginner versions first; within a level, General → Narrow → Expanded, then closest to the family's typical rules. */
function orderVersions(
  games: Game[],
  getVector: (game: Game) => Vector,
  starts: Map<string, readonly string[]>,
  alignments: Map<string, string | undefined>,
  subfocuses: Map<string, string | undefined>,
  markSavantExtras: boolean,
): FinderVersion[] {
  if (games.length === 1) {
    const game = games[0]
    const savantExtra = markSavantExtras && ECO_SAVANT_EXTRA_IDS.has(game.id)
    const replacedById = savantExtra ? getSavantReplacedById(game.id) : undefined
    return [{
      game,
      starts: starts.get(game.id) ?? [],
      alignment: alignments.get(game.id),
      subfocus: subfocuses.get(game.id),
      roundShape: getRoundShape(game),
      scope: getGameScope(game),
      ...(savantExtra ? { savantExtra: true, savantNote: getSavantExtraNote(game.id), replacedById } : {}),
    }]
  }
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
  return [...games]
    .sort((a, b) =>
      levelRank(a.level) - levelRank(b.level)
      || SCOPE_RANK[scopes.get(a.id)!] - SCOPE_RANK[scopes.get(b.id)!]
      || (typicality.get(b.id) ?? 0) - (typicality.get(a.id) ?? 0)
      || titleCollator.compare(a.title, b.title),
    )
    .map(game => {
      const savantExtra = markSavantExtras && ECO_SAVANT_EXTRA_IDS.has(game.id)
      const replacedById = savantExtra ? getSavantReplacedById(game.id) : undefined
      return {
        game,
        starts: starts.get(game.id) ?? [],
        alignment: alignments.get(game.id),
        subfocus: subfocuses.get(game.id),
        roundShape: getRoundShape(game),
        scope: scopes.get(game.id)!,
        ...(savantExtra ? { savantExtra: true, savantNote: getSavantExtraNote(game.id), replacedById } : {}),
      }
    })
}

function meanSimilarity(list: readonly (Vector | undefined)[]) {
  if (list.length < 2) return 1
  let sum = 0
  let pairs = 0
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { sum += cosine(list[i], list[j]); pairs++ }
  return sum / pairs
}

export function pickRepresentative(versions: readonly FinderVersion[], preferred: readonly string[] = []): string {
  const curated = preferred.find(id => versions.some(version => version.game.id === id))
  if (curated) return curated
  const counts = new Map<string, number>()
  for (const version of versions) counts.set(version.game.level, (counts.get(version.game.level) ?? 0) + 1)
  const [level] = [...counts].sort((a, b) => b[1] - a[1] || levelRank(a[0]) - levelRank(b[0]))[0]
  return versions.find(version => version.game.level === level)!.game.id
}

const STAY_ON_TOP_SOURCES = new Set(['Destabilize the passer', 'Build height & wrestle up'])

const curatedBundlesByGameId = new Map<string, CuratedAdvancedBundle[]>()
for (const bundle of ADVANCED_CURATED_BUNDLES) {
  for (const id of bundle.gameIds) {
    const bundles = curatedBundlesByGameId.get(id) ?? []
    bundles.push(bundle)
    curatedBundlesByGameId.set(id, bundles)
  }
}

/** The Finder's curated engagement takes priority over the inferred classification. */
export function getPrimaryFinderPosition(game: Game): FinderPosition | undefined {
  const id = curatedBundlesByGameId.get(game.id)?.[0]?.position ?? getFinderPlacements(game)[0]?.position
  return FINDER_POSITIONS.find(position => position.id === id)
}

function buildProblemIndex(games: readonly Game[], includeSavantExtras: boolean): FinderIndex {
  const getVector = createLazyVectorizer(games)
  type Bucket = {
    position: FinderPositionId
    side: FinderSide
    problem: string
    groups: Map<string, { games: Map<string, Game>; thread: CommonThreadId; curated?: readonly string[]; skipSplit?: boolean }>
    starts: Map<string, readonly string[]>
    alignments: Map<string, string | undefined>
    subfocuses: Map<string, string | undefined>
  }
  const buckets = new Map<string, Bucket>()
  for (const game of games) {
    const isSavant = ECO_SAVANT_EXTRA_IDS.has(game.id)
    if (!includeSavantExtras) {
      if (ADVANCED_EXCLUDED_IDS.has(game.id) || Object.hasOwn(RETIRED_SEED_GAMES, game.id)) continue
    } else {
      if (ADVANCED_EXCLUDED_IDS.has(game.id) && !isSavant) continue
      if (Object.hasOwn(RETIRED_SEED_GAMES, game.id) && !isSavant) continue
    }
    const curatedBundles = curatedBundlesByGameId.get(game.id)
    const fallback = getFinderPlacements(game)
    const placements: (FinderPlacement & { curatedRep?: string; skipSplit?: boolean })[] = curatedBundles
      ? curatedBundles.map(curatedBundle => ({
          position: curatedBundle.position,
          side: curatedBundle.side,
          problem: curatedBundle.problem,
          family: curatedBundle.title,
          starts: fallback.flatMap(p => p.starts).filter((s, i, arr) => arr.indexOf(s) === i),
          alignment: fallback.find(p => p.alignment)?.alignment ?? curatedBundle.alignment,
          subfocus: fallback.find(p => p.subfocus)?.subfocus,
          thread: curatedBundle.thread,
          curatedRep: curatedBundle.representative,
          skipSplit: true,
        }))
      : fallback

    for (const placement of placements) {
      const key = `${placement.position}|${placement.side}|${placement.problem}`
      const bucket: Bucket = buckets.get(key) ?? {
        position: placement.position, side: placement.side, problem: placement.problem,
        groups: new Map(), starts: new Map(), alignments: new Map(), subfocuses: new Map(),
      }
      buckets.set(key, bucket)
      const prevStarts = bucket.starts.get(game.id) ?? []
      bucket.starts.set(game.id, [...new Set([...prevStarts, ...placement.starts])])
      if (!bucket.alignments.has(game.id) && placement.alignment) bucket.alignments.set(game.id, placement.alignment)
      if (!bucket.subfocuses.has(game.id) && placement.subfocus) bucket.subfocuses.set(game.id, placement.subfocus)
      const groupKey = placement.family ?? `#${game.id}`
      const group = bucket.groups.get(groupKey) ?? {
        games: new Map(),
        thread: placement.thread,
        curated: placement.curatedRep
          ? [placement.curatedRep]
          : placement.position === 'standing' && placement.family ? curatedOrder.get(placement.family) : undefined,
        skipSplit: placement.skipSplit,
      }
      group.games.set(game.id, game)
      bucket.groups.set(groupKey, group)
    }
  }

  const families: FinderFamily[] = []
  const problems = new Map<FinderPositionId, FinderProblem[]>()
  for (const bucket of buckets.values()) {
    const bucketFamilies = [...bucket.groups].flatMap(([groupKey, group]) => {
      const uniqueGames = [...group.games.values()]
      const title = groupKey.startsWith('#') ? uniqueGames[0].title : groupKey
      const ordered = orderVersions(uniqueGames, getVector, bucket.starts, bucket.alignments, bucket.subfocuses, includeSavantExtras)
      const parts = group.skipSplit ? [{ suffix: '', versions: ordered }] : splitByStart(ordered)
      return parts.map(({ suffix, versions }) => ({
        key: `${bucket.position}|${bucket.side}|${bucket.problem}|${groupKey}${suffix ? ` — ${suffix}` : ''}`,
        title: suffix ? `${title} — ${suffix}` : title,
        position: bucket.position,
        side: bucket.side,
        problem: bucket.problem,
        thread: group.thread,
        mirror: false,
        versions,
        representative: pickRepresentative(versions, group.curated),
        cohesion: versions.length < 2 ? 1 : meanSimilarity(versions.map(version => getVector(version.game))),
      } satisfies FinderFamily))
    })
    families.push(...bucketFamilies)
    const list = problems.get(bucket.position) ?? []
    list.push({ key: `${bucket.side}|${bucket.problem}`, side: bucket.side, label: bucket.problem, mirror: false, families: sortFamilies(bucketFamilies) })
    problems.set(bucket.position, list)
  }

  // Guarded mirror: Passer's "Stay on top & keep them down" includes guard player's Destabilize & Wrestle-up families.
  const guardedList = problems.get('guarded') ?? []
  const stayMirrors = guardedList
    .filter(item => item.side === 'bottom' && STAY_ON_TOP_SOURCES.has(item.label))
    .flatMap(item => item.families)
    .map(family => ({
      ...family,
      key: `guarded|top|Stay on top & keep them down|${family.problem} › ${family.title}`,
      side: 'top' as const,
      problem: 'Stay on top & keep them down',
      mirror: true,
    }))
  const stayOwn = guardedList.find(item => item.side === 'top' && item.label === 'Stay on top & keep them down')
  if (stayOwn) stayOwn.families = [...stayOwn.families, ...sortFamilies(stayMirrors)]
  else if (stayMirrors.length) {
    guardedList.push({ key: 'top|Stay on top & keep them down', side: 'top', label: 'Stay on top & keep them down', mirror: true, families: sortFamilies(stayMirrors) })
  }
  problems.set('guarded', guardedList)

  // Whole Space & Legs mirror: Defender sees mirrored leg-escape and entry-denial games.
  const wsList = problems.get('whole-space') ?? []
  const legEscapeSources = new Set(['Secure a finishing grip', 'Finish a leg break', 'Keep & upgrade the entanglement'])
  const legEscapeMirrors = wsList
    .filter(item => item.side === 'attack' && legEscapeSources.has(item.label))
    .flatMap(item => item.families)
    .map(family => ({
      ...family,
      key: `whole-space|defend|Escape or defend the leg|${family.problem} › ${family.title}`,
      side: 'defend' as const,
      problem: 'Escape or defend the leg',
      thread: 'regain-states' as const,
      mirror: true,
    }))
  const legEscapeOwn = wsList.find(item => item.side === 'defend' && item.label === 'Escape or defend the leg')
  if (legEscapeOwn) legEscapeOwn.families = [...legEscapeOwn.families, ...sortFamilies(legEscapeMirrors)]
  else if (legEscapeMirrors.length) {
    wsList.push({ key: 'defend|Escape or defend the leg', side: 'defend', label: 'Escape or defend the leg', mirror: true, families: sortFamilies(legEscapeMirrors) })
  }
  const legDenyMirrors = wsList
    .filter(item => item.side === 'attack' && item.label === 'Enter an entanglement')
    .flatMap(item => item.families)
    .map(family => ({
      ...family,
      key: `whole-space|defend|Stay on top & deny entries|${family.problem} › ${family.title}`,
      side: 'defend' as const,
      problem: 'Stay on top & deny entries',
      thread: 'regain-states' as const,
      mirror: true,
    }))
  const legDenyOwn = wsList.find(item => item.side === 'defend' && item.label === 'Stay on top & deny entries')
  if (legDenyOwn) legDenyOwn.families = [...legDenyOwn.families, ...sortFamilies(legDenyMirrors)]
  else if (legDenyMirrors.length) {
    wsList.push({ key: 'defend|Stay on top & deny entries', side: 'defend', label: 'Stay on top & deny entries', mirror: true, families: sortFamilies(legDenyMirrors) })
  }
  problems.set('whole-space', wsList)

  // Pinning & Finishing mirror: every Top/Attacker game is classified into the Escaping player's 4 Greg-native problems.
  const pinningList = problems.get('pinning-finishing') ?? []
  const escapeBuckets = new Map<typeof PINNING_BOTTOM_PROBLEMS[number], FinderFamily[]>()
  for (const item of pinningList.filter(entry => entry.side === 'top')) {
    for (const family of item.families) {
      const byEscape = new Map<typeof PINNING_BOTTOM_PROBLEMS[number], FinderVersion[]>()
      for (const version of family.versions) {
        const escapeLabel = classifyEscapeProblem(version.game, item.label)
        byEscape.set(escapeLabel, [...(byEscape.get(escapeLabel) ?? []), version])
      }
      for (const [escapeLabel, versions] of byEscape) {
        const mirrored: FinderFamily = {
          ...family,
          key: `pinning-finishing|bottom|${escapeLabel}|${family.problem} › ${family.title}`,
          side: 'bottom',
          problem: escapeLabel,
          thread: 'regain-states',
          mirror: true,
          versions,
          representative: versions.some(v => v.game.id === family.representative) ? family.representative : pickRepresentative(versions),
        }
        escapeBuckets.set(escapeLabel, [...(escapeBuckets.get(escapeLabel) ?? []), mirrored])
      }
    }
  }
  for (const [escapeLabel, mirroredFamilies] of escapeBuckets) {
    const existing = pinningList.find(entry => entry.side === 'bottom' && entry.label === escapeLabel)
    if (existing) existing.families = [...existing.families, ...sortFamilies(mirroredFamilies)]
    else pinningList.push({ key: `bottom|${escapeLabel}`, side: 'bottom', label: escapeLabel, mirror: true, families: sortFamilies(mirroredFamilies) })
  }
  problems.set('pinning-finishing', pinningList)

  for (const position of FINDER_POSITIONS) {
    problems.set(position.id, sortProblems(problems.get(position.id) ?? [], position))
  }

  // Common Thread index: group non-mirrored families across engagements in Standard JJ class order.
  const threads = new Map<CommonThreadId, FinderThreadGroup[]>()
  for (const threadMeta of COMMON_THREADS) {
    const groups: FinderThreadGroup[] = []
    for (const engagement of FINDER_POSITIONS) {
      const matching = sortFamilies(families.filter(item => item.thread === threadMeta.id && item.position === engagement.id))
      if (matching.length) groups.push({ engagement, families: matching })
    }
    threads.set(threadMeta.id, groups)
  }

  return { families, problems, threads }
}

export function buildFinderIndex(games: readonly Game[]): FinderIndex {
  const cached = finderIndexCache.get(games)
  if (cached) return cached
  const index = buildProblemIndex(games, false)
  finderIndexCache.set(games, index)
  return index
}

/** Expanded finder index: all Advanced games plus Eco Savant's curated distinct-constraint extras. */
export function buildSavantIndex(games: readonly Game[]): FinderIndex {
  const cached = savantIndexCache.get(games)
  if (cached) return cached
  const index = buildProblemIndex(games, true)
  savantIndexCache.set(games, index)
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

function sortFamilies(families: FinderFamily[]) {
  return [...families].sort((a, b) => levelRank(a.versions[0]?.game.level ?? '') - levelRank(b.versions[0]?.game.level ?? '')
    || b.versions.length - a.versions.length
    || titleCollator.compare(a.title, b.title))
}

export function filterFamily(family: FinderFamily, keep: (game: Game, starts: readonly string[], version: FinderVersion) => boolean): FinderFamily | null {
  const versions = family.versions.filter(version => keep(version.game, version.starts, version))
  if (!versions.length) return null
  const kept = versions.some(version => version.game.id === family.representative)
  return { ...family, versions, representative: kept ? family.representative : pickRepresentative(versions) }
}

export function levelSpan(family: FinderFamily) {
  const levels = [...new Set(family.versions.map(version => version.game.level))].sort((a, b) => levelRank(a) - levelRank(b))
  return [levels[0], levels.at(-1)!] as const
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
  readonly concept?: string
  readonly alignment?: string
  readonly mirrored: boolean
  readonly usageCount: number
  readonly roundShape: RoundShape
  readonly scope: GameScope
  readonly thread: CommonThreadId
  readonly advancedFamily: FinderFamily | null
  readonly extraVariants: readonly FinderVersion[]
  readonly autoFromSession?: boolean
  readonly promotedToSimplified?: boolean
  readonly fromSavant?: boolean
}

export interface SimplifiedSeriesStep {
  readonly stepNumber: number
  readonly totalSteps: number
  readonly game: Game
  readonly usageCount: number
  readonly roundShape: RoundShape
  readonly scope: GameScope
  readonly advancedFamily: FinderFamily | null
  readonly extraVariants: readonly FinderVersion[]
}

export interface SimplifiedSeriesEntry {
  readonly kind: 'series'
  readonly key: string
  readonly id: string
  readonly label: string
  readonly alignment?: string
  readonly thread: CommonThreadId
  readonly steps: readonly SimplifiedSeriesStep[]
  readonly crossLink?: { readonly position: FinderPositionId; readonly label: string }
}

export type SimplifiedEntry = SimplifiedGameEntry | SimplifiedSeriesEntry

export interface SimplifiedSection {
  readonly id: string
  readonly position: FinderPositionId
  readonly side: FinderSide
  readonly label: string
  readonly hint: string
  readonly items: readonly SimplifiedEntry[]
}

export interface SimplifiedThreadGroup {
  readonly engagement: FinderPosition
  readonly items: readonly { readonly side: FinderSide; readonly entry: SimplifiedEntry }[]
}

export interface SimplifiedIndex {
  readonly sections: ReadonlyMap<FinderPositionId, readonly SimplifiedSection[]>
  readonly threads: ReadonlyMap<CommonThreadId, readonly SimplifiedThreadGroup[]>
  readonly rolledUsage: Readonly<Record<string, number>>
  readonly gameIds: ReadonlySet<string>
  readonly promotedIds?: ReadonlySet<string>
}

/** Converts a Simplified series entry into a FinderFamily so the game-detail dialog steps 1 → 2 → 3 cleanly. */
export function simplifiedSeriesAsFamily(
  series: SimplifiedSeriesEntry,
  position: FinderPositionId,
  side: FinderSide,
  sectionLabel: string,
): FinderFamily {
  const versions: FinderVersion[] = series.steps.map(step => ({
    game: step.game,
    starts: [],
    alignment: series.alignment,
    roundShape: step.roundShape,
    scope: step.scope,
  }))
  return {
    key: `simplified-series|${series.id}`,
    title: series.label,
    position,
    side,
    problem: sectionLabel,
    thread: series.thread,
    mirror: false,
    versions,
    representative: versions[0]?.game.id ?? '',
    cohesion: 1,
  }
}

function defaultSectionFor(position: FinderPositionId, side: FinderSide, problem: string): string {
  if (position === 'standing') {
    if (problem === 'Lock hands around center mass') return 'standing-clinch'
    if (problem === 'Attack & finish legs' || problem === 'Destabilize to hands, knees or hips') return 'standing-legs'
    if (problem === 'Get behind & control from behind') return 'standing-behind'
    return 'standing-handfight'
  }
  if (position === 'guarded') {
    if (side === 'top') {
      if (problem === 'Stay on top & keep them down') return 'guarded-top-stay'
      if (problem === 'Clear feet & hold the knee line') return 'guarded-top-clear'
      return 'guarded-top-finish'
    }
    if (problem === 'Keep connection & inside space') return 'guarded-bottom-connection'
    if (problem === 'Attach to upper body & attack') return 'guarded-bottom-upper'
    if (problem === 'Enter an entanglement') return 'guarded-bottom-k-guard-dlr'
    return 'guarded-bottom-destabilize'
  }
  if (position === 'pinning-finishing') {
    if (side === 'bottom') {
      if (problem === 'Turn, rotate & reverse') return 'pinning-bottom-turn'
      if (problem === 'Base up & stand up') return 'pinning-bottom-base'
      if (problem === 'Defend & escape submissions') return 'pinning-bottom-subs'
      return 'pinning-bottom-space'
    }
    if (problem === 'Break down base & ride') return 'pinning-top-ride'
    if (problem === 'Complete & hold the pin') return 'pinning-top-hold'
    if (problem === 'Isolate & trap limbs' || problem === 'Transition & upgrade control') return 'pinning-top-isolate'
    return 'pinning-top-finish'
  }
  if (side === 'defend') {
    return problem === 'Stay on top & deny entries' ? 'ws-defend-top' : 'ws-defend-escape'
  }
  if (problem === 'Control across heights' || problem === 'Constrained sparring') return 'ws-open'
  if (problem === 'Enter an entanglement') return 'ws-enter'
  if (problem === 'Secure a finishing grip' || problem === 'Finish a leg break') return 'ws-finish'
  return 'ws-control'
}

export const EMPTY_FINDER_INDEX: FinderIndex = {
  families: [],
  problems: new Map(),
  threads: new Map(),
}

export function buildSimplifiedIndex(
  games: readonly Game[],
  advancedIndex?: FinderIndex | null,
  usageCounts: Readonly<Record<string, number>> = {},
  promotedIds?: ReadonlySet<string>,
  savantGames?: readonly Game[],
  savantIndex?: FinderIndex,
): SimplifiedIndex {
  const byId = new Map(games.map(game => [game.id, game]))
  const savantById = new Map((savantGames ?? []).map(game => [game.id, game]))

  // Map each game ID to its non-mirror Advanced (and optionally Savant) family and version metadata.
  const advFamilyByGameId = new Map<string, FinderFamily>()
  const advFamilyByPositionAndGameId = new Map<string, FinderFamily>()
  const advVersionByGameId = new Map<string, FinderVersion>()
  if (advancedIndex) {
    for (const family of advancedIndex.families) {
      for (const version of family.versions) {
        const key = `${family.position}|${version.game.id}`
        if (!advFamilyByPositionAndGameId.has(key)) advFamilyByPositionAndGameId.set(key, family)
        if (!advFamilyByGameId.has(version.game.id)) {
          advFamilyByGameId.set(version.game.id, family)
          advVersionByGameId.set(version.game.id, version)
        }
      }
    }
  }
  const savantFamilyByGameId = new Map<string, FinderFamily>()
  const savantVersionByGameId = new Map<string, FinderVersion>()
  if (savantIndex) {
    for (const family of savantIndex.families) {
      for (const version of family.versions) {
        if (!savantFamilyByGameId.has(version.game.id)) {
          savantFamilyByGameId.set(version.game.id, family)
          savantVersionByGameId.set(version.game.id, version)
        }
      }
    }
  }

  // Compute rolled-up usage counts (alias duplicates add their counts onto their canonical target).
  const dynamicAliases = new Map<string, string>(Object.entries(SIMPLIFIED_GAME_ALIASES))
  for (const spec of SIMPLIFIED_SECTIONS) {
    for (const item of spec.items) {
      if (item.kind === 'game' && item.preferIds?.length) {
        const chosen = item.preferIds.find(id => byId.has(id))
        if (chosen) {
          for (const candidate of item.preferIds) {
            if (candidate !== chosen) dynamicAliases.set(candidate, chosen)
          }
        }
      }
    }
  }
  const rolledUsage: Record<string, number> = { ...usageCounts }
  for (const [alias, target] of dynamicAliases) {
    const count = usageCounts[alias] ?? 0
    if (count > 0 && byId.has(target)) {
      rolledUsage[target] = (rolledUsage[target] ?? 0) + count
    }
  }

  const placedOwnIds = new Set<string>()
  const allSimplifiedIds = new Set<string>()
  const sectionBuckets = new Map<string, { spec: typeof SIMPLIFIED_SECTIONS[number]; items: SimplifiedEntry[] }>()

  for (const spec of SIMPLIFIED_SECTIONS) {
    const items: SimplifiedEntry[] = []
    for (const item of spec.items) {
      if (item.kind === 'series') {
        const presentGames = item.stepIds.map(id => byId.get(id)).filter((game): game is Game => Boolean(game))
        if (!presentGames.length) continue
        const seriesStepSet = new Set(presentGames.map(game => game.id))
        const firstFamily = advFamilyByGameId.get(presentGames[0].id)
        const firstPlacement = firstFamily ? undefined : getFinderPlacements(presentGames[0])[0]
        const thread: CommonThreadId = firstFamily?.thread ?? firstPlacement?.thread ?? 'connection'
        const alignment = item.alignment ?? advVersionByGameId.get(presentGames[0].id)?.alignment ?? firstPlacement?.alignment
        const steps: SimplifiedSeriesStep[] = presentGames.map((game, index) => {
          placedOwnIds.add(game.id)
          allSimplifiedIds.add(game.id)
          const family = advFamilyByGameId.get(game.id) ?? null
          const extraVariants = family
            ? family.versions.filter(version => !seriesStepSet.has(version.game.id))
            : []
          return {
            stepNumber: index + 1,
            totalSteps: presentGames.length,
            game,
            usageCount: rolledUsage[game.id] ?? 0,
            roundShape: getRoundShape(game),
            scope: getGameScope(game),
            advancedFamily: family,
            extraVariants,
          }
        })
        items.push({
          kind: 'series',
          key: `${spec.id}|series|${item.id}`,
          id: item.id,
          label: item.label,
          alignment,
          thread,
          steps,
          crossLink: item.crossLink,
        })
      } else {
        const chosenId = item.preferIds?.find(id => byId.has(id)) ?? item.gameId
        const game = byId.get(chosenId)
        if (!game) continue
        allSimplifiedIds.add(game.id)
        if (!item.mirrored) placedOwnIds.add(game.id)
        const family = advFamilyByPositionAndGameId.get(`${spec.position}|${game.id}`) ?? advFamilyByGameId.get(game.id) ?? null
        const version = family?.versions.find(candidate => candidate.game.id === game.id)
        const fallbackPlacement = family ? undefined : getFinderPlacements(game).find(p => p.position === spec.position) ?? getFinderPlacements(game)[0]
        const extraVariants = family && !item.mirrored
          ? family.versions.filter(candidate => candidate.game.id !== game.id)
          : []
        const thread: CommonThreadId = item.mirrored
          ? 'regain-states'
          : family?.thread ?? fallbackPlacement?.thread ?? 'connection'
        items.push({
          kind: 'game',
          key: `${spec.id}|game|${game.id}${item.mirrored ? '|mirror' : ''}`,
          game,
          concept: item.concept,
          alignment: item.alignment ?? version?.alignment ?? fallbackPlacement?.alignment,
          mirrored: Boolean(item.mirrored),
          usageCount: rolledUsage[game.id] ?? 0,
          roundShape: version?.roundShape ?? getRoundShape(game),
          scope: version?.scope ?? getGameScope(game),
          thread,
          advancedFamily: family,
          extraVariants,
        })
      }
    }
    sectionBuckets.set(spec.id, { spec, items })
  }

  // Admin-promoted games from Advanced or Eco Savant bypass heuristic exclusions/aliases.
  const placedPromotedIds = new Set<string>()
  if (promotedIds && promotedIds.size > 0) {
    for (const id of promotedIds) {
      if (placedOwnIds.has(id)) continue
      const game = byId.get(id) ?? savantById.get(id)
      if (!game) continue
      const family = advFamilyByGameId.get(game.id) ?? savantFamilyByGameId.get(game.id) ?? null
      const version = advVersionByGameId.get(game.id) ?? savantVersionByGameId.get(game.id)
      const placement = family
        ? { position: family.position, side: family.side, problem: family.problem, thread: family.thread, alignment: version?.alignment }
        : getFinderPlacements(game)[0]
      if (!placement) continue
      const targetSectionId = defaultSectionFor(placement.position, placement.side, placement.problem)
      const bucket = sectionBuckets.get(targetSectionId)
      if (!bucket) continue
      placedOwnIds.add(game.id)
      allSimplifiedIds.add(game.id)
      placedPromotedIds.add(game.id)
      const extraVariants = family ? family.versions.filter(v => v.game.id !== game.id) : []
      bucket.items.push({
        kind: 'game',
        key: `${targetSectionId}|promoted|${game.id}`,
        game,
        alignment: placement.alignment,
        mirrored: false,
        usageCount: rolledUsage[game.id] ?? 0,
        roundShape: version?.roundShape ?? getRoundShape(game),
        scope: version?.scope ?? getGameScope(game),
        thread: placement.thread,
        advancedFamily: family,
        extraVariants,
        promotedToSimplified: true,
        fromSavant: isSavantExtra(game.id) || !byId.has(game.id),
      })
    }
  }

  // Auto-surface any session-used game not already placed, aliased, or explicitly excluded.
  const sessionUsed = games
    .filter(game =>
      (usageCounts[game.id] ?? 0) > 0
      && !placedOwnIds.has(game.id)
      && !SIMPLIFIED_EXCLUDED_IDS.has(game.id)
      && !dynamicAliases.has(game.id),
    )
    .sort((a, b) => (usageCounts[b.id] ?? 0) - (usageCounts[a.id] ?? 0) || a.title.localeCompare(b.title))

  for (const game of sessionUsed) {
    const family = advFamilyByGameId.get(game.id) ?? null
    const placement = family
      ? { position: family.position, side: family.side, problem: family.problem, thread: family.thread, alignment: advVersionByGameId.get(game.id)?.alignment }
      : getFinderPlacements(game)[0]
    if (!placement) continue
    const targetSectionId = defaultSectionFor(placement.position, placement.side, placement.problem)
    const bucket = sectionBuckets.get(targetSectionId)
    if (!bucket) continue
    placedOwnIds.add(game.id)
    allSimplifiedIds.add(game.id)
    const extraVariants = family ? family.versions.filter(v => v.game.id !== game.id) : []
    bucket.items.push({
      kind: 'game',
      key: `${targetSectionId}|session|${game.id}`,
      game,
      alignment: placement.alignment,
      mirrored: false,
      usageCount: rolledUsage[game.id] ?? 0,
      roundShape: getRoundShape(game),
      scope: getGameScope(game),
      thread: placement.thread,
      advancedFamily: family,
      extraVariants,
      autoFromSession: true,
    })
  }

  const sections = new Map<FinderPositionId, SimplifiedSection[]>()
  for (const { spec, items } of sectionBuckets.values()) {
    if (!items.length) continue
    const list = sections.get(spec.position) ?? []
    list.push({
      id: spec.id,
      position: spec.position,
      side: spec.side,
      label: spec.label,
      hint: spec.hint,
      items,
    })
    sections.set(spec.position, list)
  }

  // Simplified Common Threads: group non-mirrored entries in class order across engagements.
  const threads = new Map<CommonThreadId, SimplifiedThreadGroup[]>()
  for (const threadMeta of COMMON_THREADS) {
    const groups: SimplifiedThreadGroup[] = []
    for (const engagement of FINDER_POSITIONS) {
      const matching: { side: FinderSide; entry: SimplifiedEntry }[] = []
      for (const section of sections.get(engagement.id) ?? []) {
        for (const entry of section.items) {
          if (entry.kind === 'game' && entry.mirrored) continue
          if (entry.thread === threadMeta.id) matching.push({ side: section.side, entry })
        }
      }
      if (matching.length) groups.push({ engagement, items: matching })
    }
    threads.set(threadMeta.id, groups)
  }

  return { sections, threads, rolledUsage, gameIds: allSimplifiedIds, promotedIds: placedPromotedIds }
}
