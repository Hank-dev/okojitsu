// Pure logic for the position-and-problem game finder. No React imports.
//
// A coach looks for a game from where the round starts (position) and what a player
// cannot solve yet (problem). Games that play the same problem from the same start with
// small constraint changes are one family: the family is shown once, its versions as a
// ladder ordered from simple to complex.
import { FINDER_GROUPS } from './finderGroups'
import { GUARD_OBJECTIVES, getGuardObjectives, getGuardStarts, getGuardVariations } from './guardObjectives'
import { LEG_LOCKS, getLegLockStart, savedLegLockGroup, suggestLegLockGroup } from './legLockTaxonomy'
import { PASSING_OBJECTIVES, getPassingObjectives, getPassingStarts, getPassingVariations } from './passingObjectives'
import { PINNING_OBJECTIVES, getPinningObjective, getPinningStarts, getPinningVariations } from './pinningObjectives'
import type { Game } from './types'
import { wrestlingFamilies } from './wrestlingBrowse'
import { handLockFamilies } from './wrestlingHandLocks'
import { LOCK_HANDS_OBJECTIVE, WRESTLING_START_GROUPS, getWrestlingObjectives, getWrestlingStarts, getWrestlingVariations } from './wrestlingObjectives'

export type FinderPositionId = 'standing' | 'open-guard' | 'closed-guard' | 'half-guard' | 'legs' | 'pins' | 'turtle' | 'back' | 'open'
export type FinderSide = 'any' | 'bottom' | 'top' | 'attack' | 'defend'

export interface FinderPosition {
  id: FinderPositionId
  label: string
  hint: string
  sides: readonly { id: FinderSide; label: string }[]
  /**
   * Problems played from the other side of existing games: the families of `from`
   * (optionally only those problems) are listed again with this side's task first.
   */
  mirrors?: readonly FinderMirror[]
}

export interface FinderMirror { side: FinderSide; from: FinderSide; problem: string; problems?: readonly string[] }

const guardSides = [{ id: 'bottom', label: 'Guard player' }, { id: 'top', label: 'Passer' }] as const
export const STAY_ON_TOP = 'Stay on top and keep them down'
// In these guard games the guard player tries to put the passer down or come up;
// the passer's side of the same game is staying on top and keeping them down.
const stayOnTop: FinderMirror = { side: 'top', from: 'bottom', problem: STAY_ON_TOP, problems: ['Force posts or put the passer down', 'Wrestle up or come on top'] }

export const FINDER_POSITIONS: readonly FinderPosition[] = [
  { id: 'standing', label: 'Standing', hint: 'Hand fighting, ties, shots and body locks', sides: [{ id: 'any', label: 'Either player' }] },
  { id: 'open-guard', label: 'Open guard', hint: 'Supine, seated and hooked guards against a passer', sides: guardSides, mirrors: [stayOnTop] },
  { id: 'closed-guard', label: 'Closed guard', hint: 'Posture, shoulder connections and opening the guard', sides: guardSides, mirrors: [stayOnTop] },
  { id: 'half-guard', label: 'Half guard', hint: 'Knee shields, trapped legs and the dogfight', sides: guardSides, mirrors: [stayOnTop] },
  { id: 'legs', label: 'Leg entanglements', hint: 'Entries, ashi positions, finishing grips and escapes', sides: [{ id: 'attack', label: 'Attacker' }, { id: 'defend', label: 'Defender' }] },
  {
    id: 'pins', label: 'Pins', hint: 'Mount, side control and north–south', sides: [{ id: 'top', label: 'Top player' }, { id: 'bottom', label: 'Bottom player' }],
    mirrors: [{ side: 'bottom', from: 'top', problem: 'Escape the pin' }],
  },
  {
    id: 'turtle', label: 'Turtle & front headlock', hint: 'Rides, breakdowns and front headlock attacks', sides: [{ id: 'top', label: 'Top player' }, { id: 'bottom', label: 'Turtle player' }],
    mirrors: [{ side: 'bottom', from: 'top', problem: 'Escape the turtle' }],
  },
  {
    id: 'back', label: 'Back', hint: 'Back takes, retention, arm traps and strangles', sides: [{ id: 'attack', label: 'Attacker' }, { id: 'defend', label: 'Defender' }],
    mirrors: [{ side: 'defend', from: 'attack', problem: 'Escape the back' }],
  },
  { id: 'open', label: 'Open rounds', hint: 'Whole-space games and full rounds with a task focus', sides: [{ id: 'any', label: 'Either player' }] },
]

export interface FinderPlacement {
  position: FinderPositionId
  side: FinderSide
  problem: string
  /** Reviewed family title; games without one are clustered by their rules. */
  family?: string
  starts: readonly string[]
}

export interface FinderVersion {
  game: Game
  starts: readonly string[]
  /** Games with practically the same rules, listed under this version. */
  sameRules: Game[]
  /** How close the rules are to the family's common core (higher is more typical). */
  typicality: number
}

export interface FinderFamily {
  key: string
  title: string
  position: FinderPositionId
  side: FinderSide
  problem: string
  /** A mirrored family lists the same games for the other player's problem. */
  mirror: boolean
  /** False when the family was formed from rule similarity alone. */
  reviewed: boolean
  versions: FinderVersion[]
  /** The one game to run by default: the curated default, else the most typical version. */
  representative: string
  /** Mean rule similarity between versions; below DEFAULT_GAME_COHESION they are different games. */
  cohesion: number
}

/**
 * Families at least this alike are variants of one game and get a default; looser ones list every game.
 * Rule-text similarity is rough: reworded copies of one game often score 0.10–0.20, so the cut-off is low
 * and the families below were checked by hand.
 */
export const DEFAULT_GAME_COHESION = 0.1
const DIFFERENT_GAMES = new Set([
  'standing|Get behind — from clinch and ties',
  'standing|Attach to one leg',
  'open-guard|Use arms or legs to attach to a shoulder',
  'open-guard|Put the hips on the mat',
  'open-guard|Turn the partner over or get on top',
  'open-guard|Choose a wrestle-up, leg entry or shoulder grip',
  'half-guard|Reclose guard or find another guard',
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

export interface FinderProblem {
  key: string
  side: FinderSide
  label: string
  mirror: boolean
  families: FinderFamily[]
}

export interface FinderIndex {
  families: FinderFamily[]
  problems: Map<FinderPositionId, FinderProblem[]>
  familyOf: Map<string, FinderFamily[]>
}

// ---------------------------------------------------------------- placements

const STANDING_PROBLEMS = [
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
const LEG_LOCK_PROBLEMS = [
  'Enter an entanglement', 'Keep the entanglement', 'Switch or upgrade the entanglement',
  'Secure a finishing grip', 'Finish a submission', 'Come up or take the back', 'Escape or defend the leg',
]
const BREAK_DOWN = 'Break down a base'
const TURTLE_BREAK_DOWN = 'Break down the turtle'
const OTHER = 'Other games'

const reviewedPlacements = new Map<string, FinderPlacement[]>()
const reviewedOrder = new Map<string, string[]>()
for (const [position, sides] of Object.entries(FINDER_GROUPS) as [FinderPositionId, Record<string, Record<string, Record<string, readonly string[]>>>][]) {
  for (const [side, problems] of Object.entries(sides)) {
    const order = reviewedOrder.get(`${position}|${side}`) ?? []
    for (const [problem, families] of Object.entries(problems)) {
      order.push(problem)
      for (const [family, ids] of Object.entries(families)) {
        for (const id of ids) {
          const list = reviewedPlacements.get(id) ?? []
          list.push({ position, side: side as FinderSide, problem, family, starts: [] })
          reviewedPlacements.set(id, list)
        }
      }
    }
    reviewedOrder.set(`${position}|${side}`, order)
  }
}

const standingFamilyOf = new Map<string, string>()
// The curated wrestling families list their default game first.
const curatedOrder = new Map<string, readonly string[]>()
for (const { title, gameIds } of [...handLockFamilies, ...wrestlingFamilies]) {
  for (const id of gameIds) if (!standingFamilyOf.has(id)) standingFamilyOf.set(id, title)
  if (!curatedOrder.has(title)) curatedOrder.set(title, gameIds)
}
const handLockIds = new Set(handLockFamilies.flatMap(family => family.gameIds))
const curatedStandingGoal = new Map(wrestlingFamilies.flatMap(family => family.gameIds.map(id => [id, family.objective] as const)))

const UNREVIEWED_CATEGORIES = new Set(['turtle', 'back-control', 'submissions', 'whole-space', 'stand-up'])

const guardPositionByStart: Record<string, FinderPositionId> = {
  'Closed guard': 'closed-guard',
  'Knee-shield half guard': 'half-guard',
  'Half guard without a specified knee shield': 'half-guard',
  'Grounded clinch, dogfight or crab ride': 'half-guard',
}
const passingPositionByStart: Record<string, FinderPositionId> = {
  'Closed guard': 'closed-guard',
  'Knee shield or reverse De La Riva': 'half-guard',
  'Half guard without a knee shield': 'half-guard',
  'Dogfight or turtle': 'half-guard',
}

/** Splits a game's start labels by the guard position each label belongs to. */
function guardPositions(starts: readonly string[], byStart: Record<string, FinderPositionId>) {
  const result = new Map<FinderPositionId, string[]>()
  for (const start of starts) {
    const position = byStart[start] ?? 'open-guard'
    result.set(position, [...(result.get(position) ?? []), start])
  }
  if (result.size === 0) result.set('open-guard', [])
  // A specific half or closed guard start outranks a generic open-guard label on the same game.
  if (result.size > 1 && result.has('open-guard') && result.get('open-guard')!.every(start => /^(?:Other|Mixed|Open or chosen)/.test(start))) result.delete('open-guard')
  return result
}

function standingStartGroups(game: Game) {
  const starts = getWrestlingStarts(game)
  return WRESTLING_START_GROUPS.filter(group => group.starts.some(start => starts.includes(start))).map(group => group.label)
}

function standingProblem(game: Game): string {
  if (handLockIds.has(game.id)) return LOCK_HANDS_OBJECTIVE
  const curated = curatedStandingGoal.get(game.id)
  if (curated) return curated
  const objectives = getWrestlingObjectives(game)
  if (objectives.includes('Play an open wrestling round')) return 'Play an open wrestling round'
  // The furthest goal in the chain is the problem the round is won on.
  let best = -1
  for (const objective of objectives) best = Math.max(best, STANDING_PROBLEMS.indexOf(objective as typeof STANDING_PROBLEMS[number]))
  return best >= 0 ? STANDING_PROBLEMS[best] : 'Other standing games'
}

function pinStarts(game: Game) {
  return getPinningStarts(game.category === 'pinning' ? game : { ...game, category: 'pinning' })
}

function startText(game: Game) {
  return `${game.title} ${game.startingPosition}`
}

function fallbackPlacement(game: Game): FinderPlacement {
  const text = startText(game)
  const sub = `${game.subcategory ?? ''} ${(game.subcategories ?? []).join(' ')} ${game.title}`
  switch (game.category) {
    case 'turtle':
      return /front head ?lock/i.test(text)
        ? { position: 'turtle', side: 'top', problem: 'Control the head (front headlock)', starts: [] }
        : { position: 'turtle', side: 'top', problem: TURTLE_BREAK_DOWN, starts: [] }
    case 'back-control':
      return {
        position: 'back', side: 'attack', starts: [],
        problem: /strangle|choke|rnc/i.test(sub) ? 'Finish the rear strangle'
          : /arm[ -]?trap/i.test(sub) ? 'Trap an arm'
          : /back[ -]?take|take the back/i.test(sub) ? 'Take the back'
          : 'Keep the back',
      }
    case 'submissions':
      if (/front head ?lock/i.test(text)) return { position: 'turtle', side: 'top', problem: 'Finish from the front headlock', starts: [] }
      if (/\btriangle\b|\bclosed guard\b/i.test(text)) return { position: 'closed-guard', side: 'bottom', problem: 'Trap an arm or attack a submission', starts: [] }
      if (/\b(?:back control|chest[ -]to[ -]back|rear naked|seatbelt)\b/i.test(text)) return { position: 'back', side: 'attack', problem: 'Finish the rear strangle', starts: [] }
      return { position: 'pins', side: 'top', problem: 'Finish a submission', starts: pinStarts(game) }
    case 'whole-space':
      return { position: 'open', side: 'any', problem: 'Navigate the whole space', starts: [] }
    case 'stand-up':
      return { position: 'open-guard', side: 'bottom', problem: 'Wrestle up or come on top', starts: [] }
    default:
      return { position: 'open', side: 'any', problem: OTHER, starts: [] }
  }
}

export function getFinderPlacements(game: Game): FinderPlacement[] {
  switch (game.category) {
    case 'standing': {
      const problem = standingProblem(game)
      const variation = getWrestlingVariations(game, problem)[0]
      const family = standingFamilyOf.get(game.id) ?? (variation && variation !== 'Other variations' ? variation : undefined)
      return [{ position: 'standing', side: 'any', problem, family, starts: standingStartGroups(game) }]
    }
    case 'guard':
    case 'guard-passing': {
      const guard = game.category === 'guard'
      const objectives = guard ? getGuardObjectives(game) : getPassingObjectives(game)
      const starts = guard ? getGuardStarts(game) : getPassingStarts(game)
      const positions = guardPositions(starts, guard ? guardPositionByStart : passingPositionByStart)
      const side: FinderSide = guard ? 'bottom' : 'top'
      return [...positions].flatMap(([position, positionStarts]) => (objectives.length ? objectives : [OTHER]).map(problem => ({
        position, side, problem, starts: positionStarts,
        family: (guard ? getGuardVariations(game, problem) : getPassingVariations(game, problem))[0],
      })))
    }
    case 'pinning': {
      const objective = getPinningObjective(game) ?? OTHER
      const family = getPinningVariations(game, objective)[0]
      return objective === BREAK_DOWN
        ? [{ position: 'turtle', side: 'top', problem: TURTLE_BREAK_DOWN, family, starts: [] }]
        : [{ position: 'pins', side: 'top', problem: objective, family, starts: getPinningStarts(game) }]
    }
    case LEG_LOCKS: {
      const group = savedLegLockGroup(game) ?? suggestLegLockGroup(game)
      const problem = group?.objective ?? 'Other leg-lock games'
      return [{ position: 'legs', side: problem === 'Escape or defend the leg' ? 'defend' : 'attack', problem, family: group?.subcategory, starts: [getLegLockStart(game)] }]
    }
  }
  if (UNREVIEWED_CATEGORIES.has(game.category)) {
    const reviewed = reviewedPlacements.get(game.id)
    if (reviewed) return reviewed.map(placement => placement.position === 'pins' ? { ...placement, starts: pinStarts(game) } : placement)
  }
  return [fallbackPlacement(game)]
}

// ---------------------------------------------------------------- rule similarity

const STOP = new Set(('the a an and or of to in on at with for is are be their your partner partners player players top bottom both each one two while from ' +
  'as by it that this then if when they them his her has have can must only any all same game win wins first after before into until no not').split(' '))

export function gameRulesText(game: Game) {
  return [game.startingPosition, game.roundOutcome ?? '', ...game.constraints,
    ...game.players.flatMap(player => [player.objective, player.winCondition, ...player.constraints])].join(' ')
}

function tokens(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(word => word.length > 2 && !STOP.has(word))
}

type Vector = Map<string, number>

function vectorize(games: readonly Game[]): Map<string, Vector> {
  const docs = games.map(game => tokens(gameRulesText(game)))
  const df = new Map<string, number>()
  for (const doc of docs) for (const word of new Set(doc)) df.set(word, (df.get(word) ?? 0) + 1)
  const vectors = new Map<string, Vector>()
  games.forEach((game, index) => {
    const tf = new Map<string, number>()
    for (const word of docs[index]) tf.set(word, (tf.get(word) ?? 0) + 1)
    const vector: Vector = new Map()
    let norm = 0
    for (const [word, count] of tf) {
      const weight = (1 + Math.log(count)) * Math.log(1 + games.length / (df.get(word) ?? 1))
      vector.set(word, weight)
      norm += weight * weight
    }
    norm = Math.sqrt(norm) || 1
    for (const [word, weight] of vector) vector.set(word, weight / norm)
    vectors.set(game.id, vector)
  })
  return vectors
}

function cosine(a: Vector | undefined, b: Vector | undefined) {
  if (!a || !b) return 0
  const [small, large] = a.size < b.size ? [a, b] : [b, a]
  let sum = 0
  for (const [word, weight] of small) {
    const other = large.get(word)
    if (other) sum += weight * other
  }
  return sum
}

/** Rules at or above this similarity are the same game written up twice. */
export const SAME_RULES_SIMILARITY = 0.9
/** Unreviewed games join a family when their rules are at least this close to its first game. */
const AUTO_FAMILY_SIMILARITY = 0.3

const LEVEL_RANK: Record<string, number> = { beginner: 0, 'all-levels': 1, intermediate: 2, advanced: 3 }
export const levelRank = (level: string) => LEVEL_RANK[level] ?? 2

export function cleanGameTitle(title: string) {
  return title
    .replace(/\s+[—–-]\s+(?:Skool|Week|Game|Part|Seminar)\b.*$/i, '')
    .replace(/\s*\((?:[^)]*\b(?:week|refresh|revisit|live class|version|terminal|continuous)\b[^)]*)\)/gi, '')
    .replace(/\s+Game$/i, '')
    .trim()
}

// ---------------------------------------------------------------- index

function problemOrder(position: FinderPositionId, side: FinderSide): readonly string[] {
  const reviewed = reviewedOrder.get(`${position}|${side}`) ?? []
  switch (position) {
    case 'standing': return STANDING_PROBLEMS
    case 'open-guard': case 'closed-guard': case 'half-guard': return side === 'bottom' ? GUARD_OBJECTIVES : PASSING_OBJECTIVES
    case 'legs': return LEG_LOCK_PROBLEMS
    case 'pins': return side === 'top' ? PINNING_OBJECTIVES.filter(objective => objective !== BREAK_DOWN) : reviewed
    case 'turtle': return side === 'top' ? [TURTLE_BREAK_DOWN, ...reviewed.filter(problem => problem !== TURTLE_BREAK_DOWN)] : reviewed
    default: return reviewed
  }
}

function sortProblems(problems: FinderProblem[], position: FinderPosition) {
  const sideRank = new Map(position.sides.map((side, index) => [side.id, index]))
  return problems.sort((a, b) => {
    const side = (sideRank.get(a.side) ?? 9) - (sideRank.get(b.side) ?? 9)
    if (side) return side
    if (a.mirror !== b.mirror) return a.mirror ? -1 : 1
    const order = problemOrder(position.id, a.side)
    const rank = (label: string) => { const index = order.indexOf(label); return index < 0 ? (/^Other/.test(label) ? 999 : 500) : index }
    return rank(a.label) - rank(b.label) || a.label.localeCompare(b.label)
  })
}

function orderVersions(games: Game[], vectors: Map<string, Vector>, starts: Map<string, readonly string[]>): FinderVersion[] {
  // Closeness to the family's centroid: the most typical version leads within a level.
  const centroid: Vector = new Map()
  for (const game of games) for (const [word, weight] of vectors.get(game.id) ?? []) centroid.set(word, (centroid.get(word) ?? 0) + weight)
  const centrality = new Map(games.map(game => [game.id, cosine(vectors.get(game.id), centroid)]))
  const sorted = [...games].sort((a, b) => levelRank(a.level) - levelRank(b.level)
    || (centrality.get(b.id) ?? 0) - (centrality.get(a.id) ?? 0)
    || a.title.localeCompare(b.title))
  const versions: FinderVersion[] = []
  for (const game of sorted) {
    const twin = versions.find(version => cosine(vectors.get(version.game.id), vectors.get(game.id)) >= SAME_RULES_SIMILARITY)
    if (twin) twin.sameRules.push(game)
    else versions.push({ game, starts: starts.get(game.id) ?? [], sameRules: [], typicality: centrality.get(game.id) ?? 0 })
  }
  return versions
}

function meanSimilarity(list: readonly (Vector | undefined)[]) {
  if (list.length < 2) return 1
  let sum = 0
  let pairs = 0
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { sum += cosine(list[i], list[j]); pairs++ }
  return sum / pairs
}

/**
 * The curated default when there is one. Otherwise the most typical version at the family's most
 * common level: text similarity alone favours the hardest variant, which combines every condition.
 */
export function pickRepresentative(versions: readonly FinderVersion[], preferred: readonly string[] = []): string {
  for (const id of preferred) {
    const version = versions.find(item => item.game.id === id || item.sameRules.some(game => game.id === id))
    if (version) return version.game.id
  }
  const counts = new Map<string, number>()
  for (const version of versions) counts.set(version.game.level, (counts.get(version.game.level) ?? 0) + 1)
  const [level] = [...counts].sort((a, b) => b[1] - a[1] || levelRank(a[0]) - levelRank(b[0]))[0]
  let best: FinderVersion | undefined
  for (const version of versions) {
    if (version.game.level !== level) continue
    if (!best || version.typicality > best.typicality + 1e-9) best = version
  }
  return (best ?? versions[0]).game.id
}

export function buildFinderIndex(games: readonly Game[]): FinderIndex {
  const vectors = vectorize(games)
  type Bucket = { position: FinderPositionId; side: FinderSide; problem: string; reviewed: Map<string, Game[]>; unreviewed: Game[]; starts: Map<string, readonly string[]> }
  const buckets = new Map<string, Bucket>()
  for (const game of games) {
    for (const placement of getFinderPlacements(game)) {
      const key = `${placement.position}|${placement.side}|${placement.problem}`
      const bucket: Bucket = buckets.get(key) ?? {
        position: placement.position, side: placement.side, problem: placement.problem,
        reviewed: new Map(), unreviewed: [], starts: new Map(),
      }
      buckets.set(key, bucket)
      bucket.starts.set(game.id, [...new Set([...(bucket.starts.get(game.id) ?? []), ...placement.starts])])
      if (placement.family) {
        const members = bucket.reviewed.get(placement.family) ?? []
        if (!members.includes(game)) members.push(game)
        bucket.reviewed.set(placement.family, members)
      } else if (!bucket.unreviewed.includes(game)) {
        bucket.unreviewed.push(game)
      }
    }
  }

  const families: FinderFamily[] = []
  const problems = new Map<FinderPositionId, FinderProblem[]>()
  for (const bucket of buckets.values()) {
    const groups: { title: string; games: Game[]; reviewed: boolean }[] = [...bucket.reviewed].map(([title, members]) => ({ title, games: members, reviewed: true }))
    const auto: { seed: Game; games: Game[] }[] = []
    for (const game of [...bucket.unreviewed].sort((a, b) => levelRank(a.level) - levelRank(b.level) || a.title.localeCompare(b.title))) {
      const vector = vectors.get(game.id)
      const reviewedHome = groups.find(group => group.games.some(member => cosine(vectors.get(member.id), vector) >= SAME_RULES_SIMILARITY))
      if (reviewedHome) { reviewedHome.games.push(game); continue }
      const home = auto.find(group => cosine(vectors.get(group.seed.id), vector) >= AUTO_FAMILY_SIMILARITY)
      if (home) home.games.push(game)
      else auto.push({ seed: game, games: [game] })
    }
    const titles = new Set(groups.map(group => group.title))
    for (const group of auto) {
      let title = cleanGameTitle(group.seed.title)
      if (titles.has(title)) title = group.seed.title
      for (let n = 2; titles.has(title); n++) title = `${cleanGameTitle(group.seed.title)} (${n})`
      titles.add(title)
      groups.push({ title, games: group.games, reviewed: false })
    }

    const bucketFamilies = groups.flatMap(group => splitByStart(orderVersions(group.games, vectors, bucket.starts)).map(({ suffix, versions }) => ({
      representative: pickRepresentative(versions, group.reviewed && bucket.position === 'standing' ? curatedOrder.get(group.title) : undefined),
      cohesion: meanSimilarity(versions.map(version => vectors.get(version.game.id))),
      key: `${bucket.position}|${bucket.side}|${bucket.problem}|${group.title}${suffix ? ` — ${suffix}` : ''}`,
      title: suffix ? `${group.title} — ${suffix}` : group.title,
      position: bucket.position,
      side: bucket.side,
      problem: bucket.problem,
      mirror: false,
      reviewed: group.reviewed,
      versions,
    } satisfies FinderFamily)))
    families.push(...bucketFamilies)
    const list = problems.get(bucket.position) ?? []
    list.push({ key: `${bucket.side}|${bucket.problem}`, side: bucket.side, label: bucket.problem, mirror: false, families: sortFamilies(bucketFamilies) })
    problems.set(bucket.position, list)
  }

  for (const position of FINDER_POSITIONS) {
    const list = problems.get(position.id) ?? []
    for (const { side, from, problem, problems: only } of position.mirrors ?? []) {
      const mirrored = list
        .filter(item => item.side === from && !item.mirror && (!only || only.includes(item.label)))
        .flatMap(item => item.families)
        .map(family => ({ ...family, key: `${position.id}|${side}|${problem}|${family.problem} › ${family.title}`, side, problem, mirror: true }))
      if (!mirrored.length) continue
      families.push(...mirrored)
      // A reviewed problem with the same name keeps its own families first.
      const existing = list.find(item => item.side === side && item.label === problem)
      if (existing) existing.families = [...existing.families, ...sortFamilies(mirrored)]
      else list.push({ key: `${side}|${problem}`, side, label: problem, mirror: true, families: sortFamilies(mirrored) })
    }
    problems.set(position.id, sortProblems(list, position))
  }

  const familyOf = new Map<string, FinderFamily[]>()
  for (const family of families) {
    if (family.mirror) continue
    for (const version of family.versions) {
      for (const game of [version.game, ...version.sameRules]) familyOf.set(game.id, [...(familyOf.get(game.id) ?? []), family])
    }
  }
  return { families, problems, familyOf }
}

/** Families longer than this are split by their starting position when the starts allow it. */
const MAX_FAMILY_VERSIONS = 10
const MIN_START_GROUP = 3
const vagueStart = /^(?:Other|Mixed|Open or)/

function splitByStart(versions: FinderVersion[]): { suffix: string; versions: FinderVersion[] }[] {
  if (versions.length <= MAX_FAMILY_VERSIONS) return [{ suffix: '', versions }]
  const byStart = new Map<string, FinderVersion[]>()
  for (const version of versions) {
    const start = version.starts.find(label => !vagueStart.test(label)) ?? ''
    byStart.set(start, [...(byStart.get(start) ?? []), version])
  }
  const named = [...byStart].filter(([start, group]) => start && group.length >= MIN_START_GROUP)
  if (named.length < 2) return [{ suffix: '', versions }]
  const rest = versions.filter(version => !named.some(([, group]) => group.includes(version)))
  const parts = named.map(([start, group]) => ({ suffix: `from ${start.charAt(0).toLowerCase()}${start.slice(1)}`, versions: group }))
  if (rest.length) parts.push({ suffix: 'other starts', versions: rest })
  return parts
}

function sortFamilies(families: FinderFamily[]) {
  return families.sort((a, b) => levelRank(a.versions[0]?.game.level ?? '') - levelRank(b.versions[0]?.game.level ?? '')
    || familyGameCount(b) - familyGameCount(a)
    || a.title.localeCompare(b.title))
}

export function familyGameCount(family: FinderFamily) {
  return family.versions.reduce((sum, version) => sum + 1 + version.sameRules.length, 0)
}

/** Keeps only versions whose game passes the filter; drops families left empty. */
export function filterFamily(family: FinderFamily, keep: (game: Game, starts: readonly string[]) => boolean): FinderFamily | null {
  const versions = family.versions.flatMap(version => {
    const games = [version.game, ...version.sameRules].filter(game => keep(game, version.starts))
    return games.length ? [{ ...version, game: games[0], sameRules: games.slice(1) }] : []
  })
  if (!versions.length) return null
  const kept = versions.some(version => version.game.id === family.representative)
  return { ...family, versions, representative: kept ? family.representative : pickRepresentative(versions) }
}

export function levelSpan(family: FinderFamily) {
  const ranks = family.versions.flatMap(version => [version.game, ...version.sameRules]).map(game => game.level)
  const sorted = [...new Set(ranks)].sort((a, b) => levelRank(a) - levelRank(b))
  return sorted.length > 1 ? [sorted[0], sorted[sorted.length - 1]] as const : [sorted[0], sorted[0]] as const
}

/** The neighbouring versions in a family, for stepping a game up or down. */
export function familyNeighbours(family: FinderFamily, gameId: string) {
  const index = family.versions.findIndex(version => version.game.id === gameId || version.sameRules.some(game => game.id === gameId))
  if (index < 0) return null
  return {
    index,
    total: family.versions.length,
    simpler: index > 0 ? family.versions[index - 1].game : null,
    harder: index < family.versions.length - 1 ? family.versions[index + 1].game : null,
  }
}
