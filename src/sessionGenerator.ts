/**
 * sessionGenerator.ts — Pure-logic Ecological Dynamics / CLA session generator for ØkoJitsu.
 *
 * Built around the Standard Jiu-Jitsu 2-2-2 class architecture documented in the
 * Coaching manuals (Session Plan, Beginner Session Guide, Scaling CLA Practice):
 *
 *   1. Standing            (2 games: low-variability gripfight opener → scaled standing task)
 *   2. Guarded             (2 games: guard retention / passing / wrestle-up progression)
 *   3. Pinning & Finishing (2 games: pinning / rides / escapes → isolation & finishing)
 *   4. Legs                (only when the class focuses on legs)
 *   5. Whole Space         (optional integration closer on longer or whole-space classes)
 *
 * Within each engagement, pairs are scored for ecological coherence:
 *   - Intact curated Simplified progressions or version ladders (simple → complex)
 *   - Shared positional alignment (e.g., Open/Supine, Chest-to-chest, Chest-to-back)
 *   - Round-shape scaffolding (Cont/Term exposure → Terminal / Self-scaled opportunity)
 *   - Constraint-scope escalation (General/Narrow → Expanded/Self-scaled)
 *   - Cross-phase Common Thread continuity (Greg Souders' 6 ecological invariants)
 *   - Strict level ceilings (beginner classes never widen into intermediate/advanced)
 *
 * Side-effect free and deterministic: identical `(games, options)` always produces
 * the exact same `GeneratedSession`.
 */

import type { SeriesPlaces } from './seriesPlaces'
import { ADVANCED_EXCLUDED_IDS, GRIPFIGHT_OPENER_IDS } from './finderCuration'
import {
  buildFinderIndex,
  buildSavantIndex,
  buildSimplifiedIndex,
  COMMON_THREADS,
  FINDER_POSITIONS,
  getFinderPlacements,
  getGameScope,
  getRoundShape,
  levelRank,
  OTHER_GAMES,
  type CommonThreadId,
  type FinderFamily,
  type FinderIndex,
  type FinderPositionId,
  type GameScope,
  type RoundShape,
  type SimplifiedIndex,
  type SimplifiedSeriesEntry,
} from './gameFinder'
import type { Game, Skill } from './types'

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type GeneratorPool = 'simplified' | 'advanced'

export type SessionPhase =
  | 'standing'
  | 'guarded'
  | 'pinning-finishing'
  | 'legs'
  | 'whole-space'
  | 'focus'

export interface GenerateOptions {
  /** Total class duration in minutes (e.g. 45, 60, 75, 90, 120). */
  duration: number
  /** 'beginner' | 'intermediate' | 'advanced' | 'all-levels'. */
  level: string
  /**
   * 'balanced' (2-2-2), an ecological engagement ('standing' | 'guarded' |
   * 'pinning-finishing' | 'legs' | 'whole-space'), a thread ('thread:<id>'), or a
   * catalogue/custom category key.
   */
  focus: string
  /** Unifying ecological invariant across phases ('auto' | 'none' | CommonThreadId). */
  thread?: CommonThreadId | 'auto' | 'none'
  /** Catalogue pool preference: curated Simplified playbook (default) or full Advanced. */
  pool?: GeneratorPool
  /** Add a Whole Space integration closer block at the end of the session. */
  includeWholeSpace?: boolean
  /** Admin-promoted game IDs included in the Simplified playbook. */
  promotedSimplifiedIds?: readonly string[]
  /** Optional full Eco Savant catalogue so promoted retired Savant games can be picked. */
  savantGames?: readonly Game[]
  /** Series an admin moved to another subcategory. */
  seriesPlaces?: SeriesPlaces
  /** Deterministic PRNG seed; vary to regenerate fresh ecological combinations. */
  seed?: number
}

export interface SessionSlot {
  gameId: string
  duration: number
  phase: SessionPhase
  /** Human-readable ecological explanation of why this game was picked here. */
  reason: string
  roundShape?: RoundShape
  scope?: GameScope
  thread?: CommonThreadId
  alignment?: string
  seriesLabel?: string
}

export interface GeneratedSession {
  games: SessionSlot[]
  totalDuration: number
  /** Transition, framing, and debrief buffer remaining inside `options.duration`. */
  bufferMinutes: number
  /** Active cross-phase ecological invariant, if one was woven through the plan. */
  thread?: CommonThreadId
  /** Concise human-readable focus title suitable for Class Builder's focus field. */
  focusLabel: string
  warnings: string[]
}

// ---------------------------------------------------------------------------
// Constants & metadata
// ---------------------------------------------------------------------------

export const CORE_ENGAGEMENTS: readonly FinderPositionId[] = [
  'standing',
  'guarded',
  'pinning-finishing',
]

const ENGAGEMENT_SET = new Set<string>(FINDER_POSITIONS.map(pos => pos.id))
const THREAD_BY_ID = new Map(COMMON_THREADS.map(item => [item.id, item]))
const POSITION_BY_ID = new Map(FINDER_POSITIONS.map(item => [item.id, item]))

const LEVEL_CEILING: Record<string, number> = {
  beginner: 0,
  intermediate: 1,
  advanced: 2,
  'all-levels': 2,
}

const SHAPE_LABEL: Record<RoundShape, string> = {
  'cont-term': 'Cont/Term',
  terminal: 'Terminal',
  'cont-cont': 'Cont/Cont',
}

const SCOPE_LABEL: Record<GameScope, string> = {
  general: 'General',
  narrow: 'Narrow',
  expanded: 'Expanded',
  'self-scaled': 'Scaled',
}

const SCOPE_RANK: Record<GameScope, number> = {
  general: 0,
  narrow: 1,
  expanded: 2,
  'self-scaled': 2,
}

const THREAD_SKILLS: Record<CommonThreadId, readonly Skill[]> = {
  connection: ['connection', 'distance'],
  segmentation: ['segment', 'distance'],
  destabilization: ['destabilize', 'distance'],
  immobilization: ['immobilize', 'connection'],
  'isolation-finishing': ['isolate', 'immobilize'],
  'regain-states': ['distance', 'destabilize'],
}

const PINNING_FINISHING_CATEGORIES = new Set(['submissions', 'armbar', 'triangle', 'kimura', 'front-headlock'])
const STANDING_WARMUP_RE = /\b(?:hand\s*fight|inside\s*space|inside\s*tie|grips?|connection|club\s*grip|collar\s*tie|head\s*position|two[\s-]on[\s-]one|touches?)\b/i
const FINISHING_RE = /\b(?:submi|armbar|strangle|choke|kimura|triangle|guillotine|darce|anaconda|rear\s*naked|finish|break|isolat)/i

// ---------------------------------------------------------------------------
// Deterministic PRNG
// ---------------------------------------------------------------------------

function makeRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------------------
// Internal indexing over the Ecological Finder
// ---------------------------------------------------------------------------

interface IndexedCandidate {
  game: Game
  position: FinderPositionId
  side: string
  problem: string
  alignment?: string
  thread: CommonThreadId
  roundShape: RoundShape
  scope: GameScope
  inSimplified: boolean
  familyKey?: string
  familyOrder?: number
  seriesId?: string
  seriesTitle?: string
  seriesStep?: number
  seriesTotal?: number
}

interface EcologicalContext {
  cleanGames: Game[]
  finder: FinderIndex
  simplified: SimplifiedIndex
  simplifiedIds: Set<string>
  byPosition: Map<FinderPositionId, IndexedCandidate[]>
  seriesByPosition: Map<FinderPositionId, SimplifiedSeriesEntry[]>
  familiesByPosition: Map<FinderPositionId, FinderFamily[]>
}

function buildEcologicalContext(
  games: readonly Game[],
  promotedSimplifiedIds?: readonly string[],
  savantGames?: readonly Game[],
  seriesPlaces?: SeriesPlaces,
): EcologicalContext {
  const promotedSet = promotedSimplifiedIds?.length ? new Set(promotedSimplifiedIds) : undefined
  // Exclude source-review games and hidden redundant clones from automatic generation,
  // unless an admin explicitly promoted the game into Simplified.
  const cleanGames = games.filter(
    game => !game.tags.includes('source-review') && (!ADVANCED_EXCLUDED_IDS.has(game.id) || Boolean(promotedSet?.has(game.id))),
  )
  const cleanIds = new Set(cleanGames.map(game => game.id))
  const promotedSavantExtras = promotedSet && savantGames
    ? savantGames.filter(game => promotedSet.has(game.id) && !cleanIds.has(game.id) && !game.tags.includes('source-review'))
    : []
  const poolGames = promotedSavantExtras.length ? [...cleanGames, ...promotedSavantExtras] : cleanGames
  const finder = buildFinderIndex(cleanGames, seriesPlaces)
  const savantIndex = promotedSet && savantGames ? buildSavantIndex(savantGames) : undefined
  const simplified = buildSimplifiedIndex(cleanGames, finder, {}, promotedSet, savantGames, savantIndex, seriesPlaces)

  const simplifiedIds = new Set<string>()
  const seriesByPosition = new Map<FinderPositionId, SimplifiedSeriesEntry[]>()
  const seriesStepInfo = new Map<string, { id: string; title: string; step: number; total: number; alignment?: string; thread: CommonThreadId }>()

  for (const [pos, sections] of simplified.sections) {
    const list: SimplifiedSeriesEntry[] = []
    for (const section of sections) {
      for (const item of section.items) {
        if (item.kind === 'series') {
          list.push(item)
          item.steps.forEach((step, idx) => {
            simplifiedIds.add(step.game.id)
            const key = `${pos}|${step.game.id}`
            if (!seriesStepInfo.has(key)) {
              seriesStepInfo.set(key, {
                id: item.id,
                title: item.label,
                step: idx + 1,
                total: item.steps.length,
                alignment: item.alignment,
                thread: item.thread,
              })
            }
          })
        } else {
          simplifiedIds.add(item.game.id)
        }
      }
    }
    seriesByPosition.set(pos, list)
  }

  const familiesByPosition = new Map<FinderPositionId, FinderFamily[]>()
  const byPosition = new Map<FinderPositionId, IndexedCandidate[]>()
  for (const pos of FINDER_POSITIONS) {
    familiesByPosition.set(pos.id, [])
    byPosition.set(pos.id, [])
  }

  // Track the first candidate per (position, gameId).
  const seenByPos = new Map<string, IndexedCandidate>()
  for (const family of finder.families) {
    familiesByPosition.get(family.position)?.push(family)
    family.versions.forEach((version, idx) => {
      const key = `${family.position}|${version.game.id}`
      const sInfo = seriesStepInfo.get(key)
      const candidate: IndexedCandidate = {
        game: version.game,
        position: family.position,
        side: family.side,
        problem: family.problem,
        alignment: sInfo?.alignment ?? version.alignment,
        thread: sInfo?.thread ?? family.thread,
        roundShape: version.roundShape,
        scope: version.scope,
        inSimplified: simplifiedIds.has(version.game.id),
        familyKey: family.key,
        familyOrder: idx,
        seriesId: sInfo?.id,
        seriesTitle: sInfo?.title,
        seriesStep: sInfo?.step,
        seriesTotal: sInfo?.total,
      }
      if (!seenByPos.has(key)) {
        seenByPos.set(key, candidate)
        byPosition.get(family.position)?.push(candidate)
      }
    })
  }

  // Include any clean or promoted Savant games that weren't placed into an Advanced family.
  const placedIds = new Set(finder.families.flatMap(family => family.versions.map(version => version.game.id)))
  for (const game of poolGames) {
    if (placedIds.has(game.id)) continue
    const placements = getFinderPlacements(game)
    const primary = placements[0]
    if (!primary) continue
    const key = `${primary.position}|${game.id}`
    if (seenByPos.has(key)) continue
    const candidate: IndexedCandidate = {
      game,
      position: primary.position,
      side: primary.side,
      problem: primary.problem,
      alignment: primary.alignment,
      thread: primary.thread,
      roundShape: getRoundShape(game),
      scope: getGameScope(game),
      inSimplified: simplifiedIds.has(game.id),
    }
    seenByPos.set(key, candidate)
    byPosition.get(primary.position)?.push(candidate)
  }
  // Games without a category are listed under Whole Space but are not whole-space rounds.
  byPosition.set('whole-space', (byPosition.get('whole-space') ?? []).filter(candidate => candidate.problem !== OTHER_GAMES))

  return {
    cleanGames: poolGames,
    finder,
    simplified,
    simplifiedIds,
    byPosition,
    seriesByPosition,
    familiesByPosition,
  }
}

// ---------------------------------------------------------------------------
// Level compatibility & category-to-engagement mapping
// ---------------------------------------------------------------------------

function gameDifficulty(level: string): number {
  if (level === 'beginner') return 0
  if (level === 'intermediate') return 1
  if (level === 'advanced') return 2
  if (level === 'all-levels') return 0 // compatible with every room, including beginners
  return 2
}

/**
 * Enforces strict difficulty safety:
 * - beginner: ONLY 'beginner' or 'all-levels' (never widens into intermediate/advanced)
 * - intermediate: 'beginner' | 'intermediate' | 'all-levels'
 * - advanced / all-levels: any level
 */
function isLevelAllowed(gameLevel: string, requestedLevel: string): boolean {
  if (requestedLevel === 'all-levels' || requestedLevel === 'advanced') return true
  if (gameLevel === 'all-levels') return true
  const ceiling = LEVEL_CEILING[requestedLevel] ?? 2
  return gameDifficulty(gameLevel) <= ceiling
}

/** Scores how closely a game's level fits the requested room level. */
function levelFitScore(gameLevel: string, requestedLevel: string): number {
  if (requestedLevel === 'all-levels') {
    if (gameLevel === 'all-levels') return 18
    if (gameLevel === 'beginner') return 14
    if (gameLevel === 'intermediate') return 12
    return 4
  }
  if (requestedLevel === 'advanced') {
    if (gameLevel === 'advanced') return 32
    if (gameLevel === 'intermediate') return 22
    if (gameLevel === 'all-levels') return 12
    return 0
  }
  if (requestedLevel === 'intermediate') {
    if (gameLevel === 'intermediate') return 28
    if (gameLevel === 'all-levels') return 16
    if (gameLevel === 'beginner') return 8
    return 0
  }
  if (gameLevel === requestedLevel) return 20
  if (gameLevel === 'all-levels') return 14
  return 4
}

const BUILTIN_CATEGORIES = new Set([
  'standing', 'guard', 'guard-passing', 'seated-guard', 'half-guard', 'k-guard-dlr',
  'pinning', 'turtle', 'back-control', 'submissions', 'armbar', 'triangle',
  'kimura', 'front-headlock', 'leg-locks', 'stand-up', 'whole-space',
])

function mapCategoryToEngagement(category: string, games: readonly Game[]): FinderPositionId | null {
  if (ENGAGEMENT_SET.has(category)) return category as FinderPositionId
  if (!BUILTIN_CATEGORIES.has(category)) return null
  const counts = new Map<FinderPositionId, number>()
  for (const game of games) {
    if (game.category !== category) continue
    const pos = getFinderPlacements(game)[0]?.position
    if (pos) counts.set(pos, (counts.get(pos) ?? 0) + 1)
  }
  let best: FinderPositionId | null = null
  let bestCount = 0
  for (const [pos, count] of counts) {
    if (count > bestCount) {
      best = pos
      bestCount = count
    }
  }
  return best
}

function phaseDisplayName(phase: SessionPhase): string {
  if (phase === 'standing') return 'Standing'
  if (phase === 'guarded') return 'Guarded'
  if (phase === 'pinning-finishing') return 'Pinning & Finishing'
  if (phase === 'legs') return 'Legs'
  if (phase === 'whole-space') return 'Whole Space'
  return 'Focus'
}

// ---------------------------------------------------------------------------
// Ecological scoring for Game 1 (exposure) & Game 2 (opportunity / progression)
// ---------------------------------------------------------------------------

function threadMatchScore(candidate: IndexedCandidate, thread?: CommonThreadId): number {
  if (!thread) return 0
  if (candidate.thread === thread) return 26
  const skills = THREAD_SKILLS[thread]
  const overlap = candidate.game.skills.filter(skill => skills.includes(skill)).length
  return overlap * 7
}

function isWarmupStandingCandidate(candidate: IndexedCandidate): boolean {
  if (candidate.game.tags.includes('warmup')) return true
  const text = `${candidate.game.title} ${candidate.problem} ${candidate.game.startingPosition}`
  return STANDING_WARMUP_RE.test(text)
}

function isFinishingCandidate(candidate: IndexedCandidate): boolean {
  if (PINNING_FINISHING_CATEGORIES.has(candidate.game.category)) return true
  if (candidate.thread === 'isolation-finishing') return true
  return FINISHING_RE.test(`${candidate.game.title} ${candidate.problem}`)
}

function scoreOpener(
  candidate: IndexedCandidate,
  level: string,
  thread: CommonThreadId | undefined,
  preferredCategory: string | null,
  preferSimplified: boolean,
): number {
  let score = levelFitScore(candidate.game.level, level)
  if (preferSimplified && candidate.inSimplified) score += 22
  if (preferredCategory && candidate.game.category === preferredCategory) score += 45
  score += threadMatchScore(candidate, thread)

  // Ecological exposure: low-chaos Cont/Term + General/Narrow scope shine as Game 1.
  if (candidate.roundShape === 'cont-term') score += level === 'beginner' || level === 'all-levels' ? 20 : 10
  else if (candidate.roundShape === 'terminal') score += 6
  else if (candidate.roundShape === 'cont-cont') score += level === 'beginner' ? -24 : -4

  if (candidate.scope === 'general' || candidate.scope === 'narrow') score += 10
  else if (candidate.scope === 'expanded') score -= 6
  else if (candidate.scope === 'self-scaled' && level === 'all-levels') score += 8

  if (candidate.position === 'standing') {
    if (isWarmupStandingCandidate(candidate)) score += 20
    if (candidate.game.type === 'continuous' || candidate.roundShape === 'cont-term') score += 8
  }
  if (candidate.position === 'pinning-finishing') {
    // Start with pinning/control/ride before jumping straight into isolated submission finishes.
    if (!isFinishingCandidate(candidate)) score += 14
  }
  if (candidate.seriesStep === 1 || candidate.game.progression?.step === 1) score += 8

  return score
}

function scorePair(
  first: IndexedCandidate,
  second: IndexedCandidate,
  level: string,
  thread: CommonThreadId | undefined,
  preferredCategory: string | null,
  preferSimplified: boolean,
): { score: number; relationship: string } {
  let score =
    scoreOpener(first, level, thread, preferredCategory, preferSimplified) +
    levelFitScore(second.game.level, level) +
    threadMatchScore(second, thread)

  if (preferSimplified && second.inSimplified) score += 22
  if (preferredCategory && second.game.category === preferredCategory) score += 45
  if (level === 'beginner' && second.roundShape === 'cont-cont') score -= 24

  let relationship = ''

  // 1. Intact curated Simplified Series consecutive steps (strongest ecological bond).
  if (first.seriesId && first.seriesId === second.seriesId && first.seriesStep !== undefined && second.seriesStep === first.seriesStep + 1) {
    score += 48
    relationship = `${first.seriesTitle} progression (${first.seriesStep} → ${second.seriesStep})`
  } else if (
    first.game.progression &&
    second.game.progression &&
    first.game.progression.chain === second.game.progression.chain &&
    second.game.progression.step > first.game.progression.step
  ) {
    score += 42
    relationship = `${first.game.progression.chainLabel} progression`
  } else if (
    first.familyKey &&
    first.familyKey === second.familyKey &&
    (first.familyOrder ?? 0) < (second.familyOrder ?? 0)
  ) {
    score += 28
    relationship = 'version ladder escalation'
  }

  // 2. Shared positional alignment keeps the class exploring the same ecological neighborhood.
  if (first.alignment && second.alignment && first.alignment === second.alignment) {
    score += 20
    if (!relationship) relationship = `same alignment (${first.alignment})`
  }

  // 3. Round-shape & scope progression: exposure (Cont/Term, Narrow/General) → opportunity (Terminal/Expanded/Scaled).
  if (first.roundShape === 'cont-term' && second.roundShape === 'terminal') {
    score += 18
  } else if (second.scope === 'self-scaled' && level === 'all-levels') {
    score += 14
  } else if (SCOPE_RANK[second.scope] > SCOPE_RANK[first.scope]) {
    score += 12
  } else if (SCOPE_RANK[second.scope] < SCOPE_RANK[first.scope] && !relationship) {
    score -= 8
  }

  // Never step backwards in difficulty within a block.
  if (levelRank(second.game.level) < levelRank(first.game.level)) {
    score -= 14
  }

  // 4. Engagement-specific ecological arcs.
  if (first.position === 'standing') {
    if (isWarmupStandingCandidate(first) && !isWarmupStandingCandidate(second)) {
      score += 18
      if (!relationship) relationship = 'handfight opener → takedown / control'
    }
  } else if (first.position === 'guarded') {
    if (first.side !== second.side && first.alignment && first.alignment === second.alignment) {
      score += 12
      if (!relationship) relationship = `both sides of ${first.alignment}`
    } else if (first.problem === second.problem && !relationship) {
      score += 10
      relationship = first.problem
    }
  } else if (first.position === 'pinning-finishing') {
    if (!isFinishingCandidate(first) && isFinishingCandidate(second)) {
      score += 20
      if (!relationship) relationship = 'pinning control → submission finish'
    } else if (first.problem !== 'Base up & stand up' && second.problem === 'Base up & stand up' && first.alignment && first.alignment === second.alignment) {
      score += 14
      if (!relationship) relationship = `pin & escape (${first.alignment})`
    }
  }

  // 5. Shared skill reinforcement if not already linked.
  const sharedSkill = first.game.skills.find(skill => second.game.skills.includes(skill))
  if (sharedSkill) score += 6

  return { score, relationship }
}

function buildReason(
  candidate: IndexedCandidate,
  stepIndex: number,
  blockSize: number,
  relationship: string,
  thread: CommonThreadId | undefined,
): string {
  const parts: string[] = []
  const stepTag = blockSize > 1 ? `Game ${stepIndex + 1}/${blockSize}` : phaseDisplayName(candidate.position)
  parts.push(`${stepTag} · ${SHAPE_LABEL[candidate.roundShape]} · ${SCOPE_LABEL[candidate.scope]}`)

  if (stepIndex === 0 && candidate.position === 'standing' && GRIPFIGHT_OPENER_IDS.has(candidate.game.id)) {
    parts.push('Low-variability gripfight opener')
  } else if (stepIndex === 0 && blockSize > 1) {
    parts.push(candidate.alignment ? `${candidate.alignment} exposure` : 'Low-chaos exposure')
  } else if (relationship) {
    parts.push(`Builds via ${relationship}`)
  } else if (candidate.alignment) {
    parts.push(candidate.alignment)
  }

  if (thread && candidate.thread === thread) {
    const threadMeta = THREAD_BY_ID.get(thread)
    if (threadMeta) parts.push(`Thread: ${threadMeta.label.split(' (')[0]}`)
  }

  return parts.join(' — ')
}

function pickEngagementSlots(
  ctx: EcologicalContext,
  position: FinderPositionId,
  count: number,
  level: string,
  thread: CommonThreadId | undefined,
  preferredCategory: string | null,
  pool: GeneratorPool,
  usedIds: Set<string>,
  warnings: string[],
  rng: () => number,
): SessionSlot[] {
  const allForPos = (ctx.byPosition.get(position) ?? []).filter(c => !usedIds.has(c.game.id))
  if (!allForPos.length) {
    warnings.push(`${phaseDisplayName(position)}: no games available in this catalogue.`)
    return []
  }

  const levelEligible = allForPos.filter(c => isLevelAllowed(c.game.level, level))
  if (!levelEligible.length) {
    warnings.push(`${phaseDisplayName(position)}: no games at or below '${level}'; omitted this block.`)
    return []
  }

  // Prefer Simplified pool first when requested, widening cleanly to full Advanced when needed
  // (e.g., when intermediate/advanced rooms have fewer higher-level games in the core Simplified set).
  const preferSimplified = pool === 'simplified'
  const simplifiedEligible = levelEligible.filter(c => c.inSimplified)
  const hasPreferredCategoryInSimple =
    !preferredCategory || simplifiedEligible.some(c => c.game.category === preferredCategory)
  const hasEnoughLevelDepthInSimple =
    level === 'beginner' || level === 'all-levels'
      ? simplifiedEligible.length >= count
      : simplifiedEligible.filter(c =>
          level === 'advanced'
            ? c.game.level === 'advanced' || c.game.level === 'intermediate'
            : c.game.level === 'intermediate' || c.game.level === 'all-levels',
        ).length >= Math.max(4, count)
  const workingPool =
    preferSimplified && simplifiedEligible.length >= count && hasPreferredCategoryInSimple && hasEnoughLevelDepthInSimple
      ? simplifiedEligible
      : levelEligible
  const simplifiedBonusActive = preferSimplified && workingPool === simplifiedEligible

  // A session always opens with a low-variability gripfight (from Simplified when that pool is chosen).
  const gripfights = position === 'standing'
    ? levelEligible.filter(c => GRIPFIGHT_OPENER_IDS.has(c.game.id))
    : []
  const simplifiedGripfights = preferSimplified ? gripfights.filter(c => c.inSimplified) : []
  const openerPool = simplifiedGripfights.length ? simplifiedGripfights : gripfights
  const opener = openerPool.length ? openerPool[Math.floor(rng() * openerPool.length)] : undefined

  // Ensure a requested category is represented whenever it exists in the eligible pool.
  const mustIncludeCategory =
    preferredCategory && workingPool.some(c => c.game.category === preferredCategory)
      ? preferredCategory
      : null

  if (count === 1 || (!opener && workingPool.length === 1)) {
    const candidates = opener
      ? [opener]
      : mustIncludeCategory
      ? workingPool.filter(c => c.game.category === mustIncludeCategory)
      : workingPool
    const ranked = candidates
      .map(candidate => ({
        candidate,
        score: scoreOpener(candidate, level, thread, mustIncludeCategory, simplifiedBonusActive),
      }))
      .sort((a, b) => b.score - a.score || a.candidate.game.id.localeCompare(b.candidate.game.id))
    const bestScore = ranked[0].score
    const band = ranked.filter(item => item.score >= bestScore - 22).slice(0, 6)
    const chosen = band[Math.floor(rng() * band.length)].candidate
    return [{
      gameId: chosen.game.id,
      duration: 8,
      phase: position,
      reason: buildReason(chosen, 0, 1, '', thread),
      roundShape: chosen.roundShape,
      scope: chosen.scope,
      thread: chosen.thread,
      alignment: chosen.alignment,
      seriesLabel: chosen.seriesTitle,
    }]
  }

  // For 2-game blocks (the heart of 2-2-2): score ecological pairs (Game 1 → Game 2),
  // then sample among the top distinct high-coherence pairs so Regenerate offers real variety.
  const followers = opener ? workingPool.filter(c => !GRIPFIGHT_OPENER_IDS.has(c.game.id)) : workingPool
  const topOpeners = opener ? [opener] : workingPool
    .map(candidate => ({
      candidate,
      base: scoreOpener(candidate, level, thread, mustIncludeCategory, simplifiedBonusActive),
    }))
    .sort((a, b) => b.base - a.base || a.candidate.game.id.localeCompare(b.candidate.game.id))
    .slice(0, 32)
    .map(item => item.candidate)

  const candidateSecondPool = followers.length <= 50
    ? followers
    : followers
        .map(candidate => ({
          candidate,
          base:
            levelFitScore(candidate.game.level, level) +
            threadMatchScore(candidate, thread) +
            (preferSimplified && candidate.inSimplified ? 10 : 0) +
            (mustIncludeCategory && candidate.game.category === mustIncludeCategory ? 45 : 0),
        }))
        .sort((a, b) => b.base - a.base || a.candidate.game.id.localeCompare(b.candidate.game.id))
        .slice(0, 50)
        .map(item => item.candidate)

  const scoredPairs: Array<{ first: IndexedCandidate; second: IndexedCandidate; score: number; relationship: string }> = []

  for (const first of topOpeners) {
    for (const second of candidateSecondPool) {
      if (first.game.id === second.game.id) continue
      if (mustIncludeCategory && first.game.category !== mustIncludeCategory && second.game.category !== mustIncludeCategory) {
        continue
      }
      const { score, relationship } = scorePair(first, second, level, thread, mustIncludeCategory, simplifiedBonusActive)
      scoredPairs.push({ first, second, score, relationship })
    }
  }

  if (!scoredPairs.length) return []

  scoredPairs.sort((a, b) =>
    b.score - a.score
    || a.first.game.id.localeCompare(b.first.game.id)
    || a.second.game.id.localeCompare(b.second.game.id),
  )

  const bestScore = scoredPairs[0].score
  const topBand: typeof scoredPairs = []
  // Vary whichever half of the pair is still open: the second game when the opener is already drawn.
  const seenVaried = new Set<string>()
  for (const pair of scoredPairs) {
    if (pair.score < bestScore - 30) break
    const varied = opener ? pair.second.game.id : pair.first.game.id
    if (seenVaried.has(varied)) continue
    seenVaried.add(varied)
    topBand.push(pair)
    if (topBand.length >= 6) break
  }
  const minBandScore = topBand[topBand.length - 1].score
  const weights = topBand.map(pair => Math.max(1, (pair.score - minBandScore) + 8))
  const totalWeight = weights.reduce((sum, w) => sum + w, 0)
  let roll = rng() * totalWeight
  let bestPair = topBand[0]
  for (let i = 0; i < topBand.length; i += 1) {
    roll -= weights[i]
    if (roll <= 0) {
      bestPair = topBand[i]
      break
    }
  }

  const chosen: IndexedCandidate[] = [bestPair.first, bestPair.second]

  // If a focus block asks for a 3rd step (e.g. 90-min focused class), append step 3 of the series or next best fit.
  if (count >= 3) {
    const pickedIds = new Set(chosen.map(c => c.game.id))
    const remaining = followers.filter(c => !pickedIds.has(c.game.id))
    if (remaining.length > 0) {
      const last = chosen[chosen.length - 1]
      const thirdRanked = remaining
        .map(candidate => {
          const { score } = scorePair(last, candidate, level, thread, mustIncludeCategory, simplifiedBonusActive)
          return { candidate, score }
        })
        .sort((a, b) => b.score - a.score || a.candidate.game.id.localeCompare(b.candidate.game.id))
      const topThird = thirdRanked.filter(item => item.score >= thirdRanked[0].score - 18).slice(0, 4)
      chosen.push(topThird[Math.floor(rng() * topThird.length)].candidate)
    }
  }

  return chosen.map((candidate, index) => ({
    gameId: candidate.game.id,
    duration: 8,
    phase: position,
    reason: buildReason(candidate, index, chosen.length, index > 0 ? bestPair!.relationship : '', thread),
    roundShape: candidate.roundShape,
    scope: candidate.scope,
    thread: candidate.thread,
    alignment: candidate.alignment,
    seriesLabel: candidate.seriesTitle,
  }))
}

// ---------------------------------------------------------------------------
// Realistic duration budgeting (live mat time + transition/debrief buffer)
// ---------------------------------------------------------------------------

function assignRealisticDurations(
  slots: SessionSlot[],
  totalBudget: number,
  focusPhase: SessionPhase | null,
): { slots: SessionSlot[]; totalDuration: number; bufferMinutes: number } {
  if (!slots.length) return { slots, totalDuration: 0, bufferMinutes: Math.max(0, Math.round(totalBudget)) }

  const count = slots.length
  // Reserve ~15% for transitions, brief task framing (<90s), and debrief, while keeping live play generous.
  const targetLive = Math.min(
    Math.floor(totalBudget),
    Math.max(count * 4, Math.round(totalBudget * 0.84)),
  )

  // Weighted allocation: Standing opener slightly shorter (warm-up pace), focus & later games slightly longer.
  const weights = slots.map((slot, index) => {
    if (index === 0 && slot.phase === 'standing') return 0.85
    if (focusPhase && slot.phase === focusPhase) return 1.15
    if (slot.phase === 'pinning-finishing' || slot.phase === 'legs' || slot.phase === 'whole-space') return 1.05
    return 1.0
  })
  const weightSum = weights.reduce((sum, w) => sum + w, 0)

  const minPerGame = totalBudget >= count * 6 ? 6 : Math.max(1, Math.floor(totalBudget / count))
  const maxPerGame = totalBudget >= 90 ? 13 : totalBudget >= 75 ? 11 : 10

  const durations = weights.map(weight => {
    const raw = Math.round((targetLive * weight) / weightSum)
    return Math.max(minPerGame, Math.min(maxPerGame, raw))
  })

  // Trim if rounding pushed above totalBudget.
  let sum = durations.reduce((a, b) => a + b, 0)
  while (sum > totalBudget) {
    const maxVal = Math.max(...durations)
    if (maxVal <= 1) break
    const idx = durations.lastIndexOf(maxVal)
    durations[idx] -= 1
    sum -= 1
  }

  // Nudge up by 1 min on later/focus games if well below targetLive (e.g., 60 min → ~50 min live, 10 min buffer).
  while (sum < targetLive && sum + 1 <= totalBudget) {
    let bestIdx = -1
    let bestRoom = -1
    for (let i = durations.length - 1; i >= 0; i -= 1) {
      if (durations[i] >= maxPerGame) continue
      const bonus = focusPhase && slots[i].phase === focusPhase ? 2 : i > 0 ? 1 : 0
      const room = (maxPerGame - durations[i]) + bonus
      if (room > bestRoom) {
        bestRoom = room
        bestIdx = i
      }
    }
    if (bestIdx < 0) break
    durations[bestIdx] += 1
    sum += 1
  }

  const assigned = slots.map((slot, i) => ({ ...slot, duration: durations[i] }))
  return {
    slots: assigned,
    totalDuration: sum,
    bufferMinutes: Math.max(0, Math.round(totalBudget - sum)),
  }
}

// ---------------------------------------------------------------------------
// Auto-selecting a unifying Common Thread when thread === 'auto'
// ---------------------------------------------------------------------------

function resolveActiveThread(
  requestedThread: GenerateOptions['thread'],
  focus: string,
  rng: () => number,
): CommonThreadId | undefined {
  if (focus.startsWith('thread:')) {
    const id = focus.slice('thread:'.length) as CommonThreadId
    return THREAD_BY_ID.has(id) ? id : undefined
  }
  if (requestedThread === 'none') return undefined
  if (requestedThread && requestedThread !== 'auto' && THREAD_BY_ID.has(requestedThread)) {
    return requestedThread
  }
  // For 'auto' on balanced/engagement classes, pick one of the broadly cross-engagement invariants
  // so Standing → Guarded → Pinning & Finishing feel intentionally connected.
  const crossEngagementThreads: CommonThreadId[] = [
    'connection',
    'segmentation',
    'destabilization',
    'immobilization',
  ]
  if (focus === 'pinning-finishing') {
    const pinningThreads: CommonThreadId[] = ['immobilization', 'isolation-finishing', 'destabilization']
    return pinningThreads[Math.floor(rng() * pinningThreads.length)]
  }
  if (focus === 'legs') {
    const legThreads: CommonThreadId[] = ['immobilization', 'isolation-finishing']
    return legThreads[Math.floor(rng() * legThreads.length)]
  }
  if (focus === 'whole-space') {
    const wsThreads: CommonThreadId[] = ['immobilization', 'isolation-finishing', 'destabilization']
    return wsThreads[Math.floor(rng() * wsThreads.length)]
  }
  return crossEngagementThreads[Math.floor(rng() * crossEngagementThreads.length)]
}

function buildFocusLabel(
  focus: string,
  thread: CommonThreadId | undefined,
  includeWholeSpace: boolean,
): string {
  if (focus.startsWith('thread:')) {
    const label = THREAD_BY_ID.get(focus.slice('thread:'.length) as CommonThreadId)?.label.split(' (')[0] ?? focus
    return `2-2-2 · ${label}`
  }
  if (focus === 'balanced') {
    const threadShort = thread ? THREAD_BY_ID.get(thread)?.label.split(' (')[0] : null
    if (includeWholeSpace) return threadShort ? `2-2-2 + Whole Space · ${threadShort}` : '2-2-2 + Whole Space'
    return threadShort ? `2-2-2 · ${threadShort}` : '2-2-2 Balanced'
  }
  if (ENGAGEMENT_SET.has(focus)) {
    const posLabel = POSITION_BY_ID.get(focus as FinderPositionId)?.label ?? focus
    return `2-2-2 · ${posLabel}`
  }
  return focus
}

// ---------------------------------------------------------------------------
// Public entry point: generateSession
// ---------------------------------------------------------------------------

/**
 * Generates an ecologically structured training session built on the 2-2-2
 * Standard Jiu-Jitsu template (2 Standing → 2 Guarded → 2 Pinning & Finishing,
 * plus an optional Legs block, Whole Space closer or custom focus block).
 */
export function generateSession(
  games: Game[],
  options: GenerateOptions,
): GeneratedSession {
  const warnings: string[] = []

  if (!Array.isArray(games) || games.length === 0) {
    warnings.push('No games available; cannot generate a session.')
    return { games: [], totalDuration: 0, bufferMinutes: 0, focusLabel: 'Balanced', warnings }
  }

  const {
    duration,
    level,
    focus,
    thread: requestedThread = 'auto',
    pool = 'simplified',
    includeWholeSpace = false,
    promotedSimplifiedIds,
    savantGames,
    seriesPlaces,
    seed = 0,
  } = options

  if (!Number.isFinite(duration) || duration <= 0) {
    warnings.push('Invalid session duration; cannot generate a session.')
    return { games: [], totalDuration: 0, bufferMinutes: 0, focusLabel: 'Balanced', warnings }
  }

  const rng = makeRng(seed)
  const ctx = buildEcologicalContext(games, promotedSimplifiedIds, savantGames, seriesPlaces)

  if (!ctx.cleanGames.length) {
    warnings.push('No eligible games available (all games are flagged for source review).')
    return { games: [], totalDuration: 0, bufferMinutes: Math.round(duration), focusLabel: 'Balanced', warnings }
  }

  const isThreadFocus = focus.startsWith('thread:')
  const threadFocusId = isThreadFocus ? (focus.slice('thread:'.length) as CommonThreadId) : null
  if (isThreadFocus && (!threadFocusId || !THREAD_BY_ID.has(threadFocusId))) {
    warnings.push(`Unknown common thread focus '${focus}'; cannot generate a session.`)
    return { games: [], totalDuration: 0, bufferMinutes: Math.round(duration), focusLabel: focus, warnings }
  }

  const isEngagementFocus = ENGAGEMENT_SET.has(focus)
  const isCategoryFocus = focus !== 'balanced' && !isEngagementFocus && !isThreadFocus
  if (isCategoryFocus && !ctx.cleanGames.some(game => game.category === focus)) {
    warnings.push(`No games found for focus category '${focus}'; cannot generate a session.`)
    return { games: [], totalDuration: 0, bufferMinutes: Math.round(duration), focusLabel: focus, warnings }
  }

  const activeThread = resolveActiveThread(requestedThread, focus, rng)
  const mappedEngagement = isEngagementFocus
    ? (focus as FinderPositionId)
    : isCategoryFocus
      ? mapCategoryToEngagement(focus, ctx.cleanGames)
      : null
  const needsCustomFocusBlock = isCategoryFocus && mappedEngagement === null
  const wantsWholeSpace =
    includeWholeSpace ||
    mappedEngagement === 'whole-space' ||
    (duration >= 75 && focus === 'balanced')

  // Determine slot counts per engagement based on the 2-2-2 core template + duration.
  const isExpress = duration < 40
  const basePerCore = isExpress ? 1 : 2
  const extraSlotForFocus = duration >= 85 && mappedEngagement && CORE_ENGAGEMENTS.includes(mappedEngagement) ? 1 : 0

  const plan: Array<{ position: FinderPositionId; count: number; preferredCategory: string | null }> =
    CORE_ENGAGEMENTS.map(position => ({
      position,
      count: basePerCore + (mappedEngagement === position ? extraSlotForFocus : 0),
      preferredCategory: isCategoryFocus && mappedEngagement === position ? focus : null,
    }))

  if (mappedEngagement === 'legs') {
    plan.push({
      position: 'legs',
      count: isExpress ? 1 : 2,
      preferredCategory: isCategoryFocus ? focus : null,
    })
  }

  if (wantsWholeSpace) {
    plan.push({
      position: 'whole-space',
      count: mappedEngagement === 'whole-space' ? (isExpress ? 1 : 2) : 1,
      preferredCategory: isCategoryFocus && mappedEngagement === 'whole-space' ? focus : null,
    })
  }

  const picks: SessionSlot[] = []
  const usedIds = new Set<string>()

  // Reserve custom-category games so core blocks never consume a 1-game custom category.
  const customFocusReserved = needsCustomFocusBlock
    ? new Set(ctx.cleanGames.filter(game => game.category === focus).map(game => game.id))
    : null

  for (const block of plan) {
    const exclude = customFocusReserved
      ? new Set([...usedIds, ...customFocusReserved])
      : usedIds
    const slots = pickEngagementSlots(
      ctx,
      block.position,
      block.count,
      level,
      activeThread,
      block.preferredCategory,
      pool,
      exclude,
      warnings,
      rng,
    )
    for (const slot of slots) {
      picks.push(slot)
      usedIds.add(slot.gameId)
    }
  }

  // Dedicated 'focus' block for custom club categories outside the standard engagements.
  if (needsCustomFocusBlock) {
    const customPool = ctx.cleanGames.filter(
      game => game.category === focus && !usedIds.has(game.id) && isLevelAllowed(game.level, level),
    )
    if (!customPool.length) {
      warnings.push(`Focus (${focus}): no games at or below '${level}'; omitted this block.`)
    } else {
      const targetCount = Math.min(2, customPool.length)
      const ranked = customPool
        .map(game => ({ game, score: levelFitScore(game.level, level) + rng() * 10 }))
        .sort((a, b) => b.score - a.score)
        .slice(0, targetCount)
      for (const { game } of ranked) {
        picks.push({
          gameId: game.id,
          duration: 8,
          phase: 'focus',
          reason: `Focus: ${game.category} (${game.level})`,
          roundShape: getRoundShape(game),
          scope: getGameScope(game),
        })
        usedIds.add(game.id)
      }
    }
  }

  const focusPhase: SessionPhase | null = needsCustomFocusBlock
    ? 'focus'
    : mappedEngagement ?? null
  const budgeted = assignRealisticDurations(picks, duration, focusPhase)

  if (budgeted.slots.length === 0) {
    warnings.push('Session generated no games; check inputs.')
  }

  return {
    games: budgeted.slots,
    totalDuration: budgeted.totalDuration,
    bufferMinutes: budgeted.bufferMinutes,
    thread: activeThread,
    focusLabel: buildFocusLabel(focus, activeThread, wantsWholeSpace),
    warnings,
  }
}

// ---------------------------------------------------------------------------
// Level-safe ecological swap helper (fixes legacy alphabetical-top-5 Swap)
// ---------------------------------------------------------------------------

/**
 * Returns ranked, level-safe ecological swap alternatives for slot `index`
 * within the same engagement (or custom focus category), excluding games already
 * in the session, `source-review` records, and hidden redundant clones.
 */
export function getSwapAlternatives(
  games: readonly Game[],
  currentSlots: readonly SessionSlot[],
  index: number,
  options: Pick<GenerateOptions, 'level' | 'focus' | 'thread' | 'pool' | 'promotedSimplifiedIds' | 'savantGames' | 'seriesPlaces'>,
): Game[] {
  const slot = currentSlots[index]
  if (!slot) return []

  const ctx = buildEcologicalContext(games, options.promotedSimplifiedIds, options.savantGames, options.seriesPlaces)
  const usedIds = new Set(currentSlots.map(item => item.gameId))
  const currentGame = ctx.cleanGames.find(game => game.id === slot.gameId)
  const preferSimplified = (options.pool ?? 'simplified') === 'simplified'
  const thread = options.thread && options.thread !== 'auto' && options.thread !== 'none'
    ? options.thread
    : slot.thread

  if (slot.phase === 'focus') {
    const targetCategory = currentGame?.category ?? options.focus
    return ctx.cleanGames
      .filter(game => game.category === targetCategory && !usedIds.has(game.id) && isLevelAllowed(game.level, options.level))
      .sort((a, b) => levelFitScore(b.level, options.level) - levelFitScore(a.level, options.level) || a.id.localeCompare(b.id))
  }

  // Swapping the opener only offers other low-variability gripfights.
  if (index === currentSlots.findIndex(item => item.phase === 'standing') && GRIPFIGHT_OPENER_IDS.has(slot.gameId)) {
    return (ctx.byPosition.get('standing') ?? [])
      .filter(c => GRIPFIGHT_OPENER_IDS.has(c.game.id) && !usedIds.has(c.game.id) && isLevelAllowed(c.game.level, options.level))
      .map(c => c.game)
  }

  const siblingSlot = currentSlots.find((other, idx) => idx !== index && other.phase === slot.phase)
  const candidates = (ctx.byPosition.get(slot.phase) ?? []).filter(
    candidate => !usedIds.has(candidate.game.id) && isLevelAllowed(candidate.game.level, options.level),
  )

  return candidates
    .map(candidate => {
      let score = levelFitScore(candidate.game.level, options.level) + threadMatchScore(candidate, thread)
      if (preferSimplified && candidate.inSimplified) score += 20
      if (slot.alignment && candidate.alignment === slot.alignment) score += 16
      if (siblingSlot?.alignment && candidate.alignment === siblingSlot.alignment) score += 12
      if (options.level === 'beginner' && candidate.roundShape === 'cont-cont') score -= 20
      return { game: candidate.game, score }
    })
    .sort((a, b) => b.score - a.score || a.game.id.localeCompare(b.game.id))
    .map(entry => entry.game)
}
