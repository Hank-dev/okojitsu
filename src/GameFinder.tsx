import { useEffect, useMemo, useState } from 'react'
import {
  COMMON_THREADS, EMPTY_FINDER_INDEX, FINDER_POSITIONS, GAME_SCOPES, ROUND_SHAPES,
  buildFinderIndex, buildSimplifiedIndex, filterFamily, hasDefaultGame, levelRank, levelSpan, mainStart, simplifiedSeriesAsFamily,
  type CommonThreadId, type FinderFamily, type FinderIndex, type FinderPositionId,
  type FinderProblem, type FinderSide, type FinderVersion, type GameScope, type RoundShape,
  type SimplifiedEntry, type SimplifiedGameEntry, type SimplifiedIndex, type SimplifiedSection, type SimplifiedSeriesEntry,
} from './gameFinder'
import type { Game, PlayerRole } from './types'
import { LEVEL_META } from './types'

const STORAGE_KEY = 'okojitsu:finder'
const ALL_PROBLEMS_KEY = '__all__'
const SHOW_COMMON_THREAD_MODE = false
const LEVEL_SHORT: Record<string, string> = { beginner: 'Beg', intermediate: 'Int', advanced: 'Adv', 'all-levels': 'All' }
const SHAPE_SHORT: Record<RoundShape, string> = { 'cont-term': 'Cont/Term', terminal: 'Terminal', 'cont-cont': 'Cont/Cont' }
const SCOPE_SHORT: Record<GameScope, string> = { general: 'General', narrow: 'Narrow', expanded: 'Expanded', 'self-scaled': 'Scaled' }

type FinderDepth = 'simplified' | 'econaut'
type FinderMode = 'engagement' | 'thread'
type EconautView = 'cards' | 'list'
type Saved = {
  depth?: FinderDepth | 'advanced' | 'savant'
  mode?: FinderMode
  position: FinderPositionId | null
  problem: string | null
  thread?: CommonThreadId | null
  simpleSide?: FinderSide | null
  econautView?: EconautView
}

function readSaved(storageKey: string | null): Required<Omit<Saved, 'depth'>> & { depth: FinderDepth } {
  const empty = {
    depth: 'simplified' as FinderDepth,
    mode: 'engagement' as FinderMode,
    position: null as FinderPositionId | null,
    problem: null as string | null,
    thread: null as CommonThreadId | null,
    simpleSide: null as FinderSide | null,
    econautView: 'cards' as EconautView,
  }
  if (!storageKey) return empty
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null') as Saved | null
    if (!saved) return empty
    const depth: FinderDepth = saved.depth === 'econaut' || saved.depth === 'advanced' || saved.depth === 'savant' ? 'econaut' : 'simplified'
    const mode: FinderMode = SHOW_COMMON_THREAD_MODE && saved.mode === 'thread' ? 'thread' : 'engagement'
    const position = saved.position && FINDER_POSITIONS.some(item => item.id === saved.position) ? saved.position : null
    const problem = position ? saved.problem ?? null : null
    const thread = saved.thread && COMMON_THREADS.some(item => item.id === saved.thread) ? saved.thread : null
    const posMeta = FINDER_POSITIONS.find(item => item.id === position)
    const simpleSide = posMeta && saved.simpleSide && posMeta.sides.some(s => s.id === saved.simpleSide)
      ? saved.simpleSide
      : null
    const econautView: EconautView = saved.econautView === 'list' ? 'list' : 'cards'
    return { depth, mode, position, problem, thread, simpleSide, econautView }
  } catch { /* storage unavailable */ }
  return empty
}

function writeSaved(storageKey: string | null, saved: Required<Omit<Saved, 'depth'>> & { depth: FinderDepth }) {
  if (!storageKey) return
  try { window.localStorage.setItem(storageKey, JSON.stringify(saved)) } catch { /* storage unavailable */ }
}

/** "Bottom player / Guard player" → "Guard player"; "Top player / Player 1" → "Top player". */
function roleName(role: string) {
  const parts = role.split('/').map(part => part.trim()).filter(part => part && !/^player\s*\d+$/i.test(part))
  return parts[parts.length - 1] || role
}

const ROLE_SHORT_MAP: Readonly<Record<string, string>> = {
  'guard player': 'Guard',
  'bottom player': 'Bottom',
  'top player': 'Top',
  'both players': 'Both',
  'attacking player': 'Attacker',
  'defending player': 'Defender',
  'passing player': 'Passer',
  'pinning player': 'Pinner',
}

function roleShort(role: string) {
  const base = roleName(role)
  return ROLE_SHORT_MAP[base.toLowerCase()] ?? base
}

const noWin = /\b(?:no (?:terminal )?win|continuous|survival|maintenance only|same as)\b/i
const symmetricGoal = /^same(?:\s+(?:as|task|objective|goal|rules?)|\s*[-—:])/i

/** What the player is trying to do: the win condition, or the task when the round has no win for them. */
function goal(player: PlayerRole) {
  const win = (player.winCondition ?? '').trim()
  const task = (player.objective ?? '').trim()
  return win && !(noWin.test(win) && task && !noWin.test(task)) ? win : task || win
}

const sideRole: Partial<Record<FinderSide, RegExp>> = {
  bottom: /\b(?:bottom|guard player|defend\w*|escap\w*|turtle|seated|supine)\b/i,
  top: /\b(?:top|passer|pinner|attack\w*|rider|shooter)\b/i,
}

/** Lists the player whose problem was chosen first. */
function playersFor(game: Game, side: FinderSide) {
  const role = sideRole[side]
  if (!role) return game.players
  return [...game.players].sort((a, b) => Number(role.test(b.role)) - Number(role.test(a.role)))
}

function playerGoalRows(game: Game, side: FinderSide): { label: string; text: string }[] {
  const rows = playersFor(game, side)
    .slice(0, 2)
    .map(player => ({ label: roleShort(player.role), text: goal(player) }))
    .filter(row => Boolean(row.text))
  if (rows.length === 2) {
    const first = rows[0].text.trim()
    const second = rows[1].text.trim()
    if (symmetricGoal.test(second) || first.toLowerCase() === second.toLowerCase()) {
      return [{ label: 'Both', text: first }]
    }
    if (symmetricGoal.test(first)) {
      return [{ label: 'Both', text: second }]
    }
  }
  return rows
}

function versionNote(game: Game, side: FinderSide) {
  const player = playersFor(game, side)[0]
  return player ? goal(player) : game.roundOutcome ?? ''
}

/** " (easier and harder)", " (harder)", " (easier)" or nothing, from the levels around the default game. */
function spread(family: FinderFamily, pick: Game) {
  const rank = levelRank(pick.level)
  const easier = family.versions.some(version => levelRank(version.game.level) < rank)
  const harder = family.versions.some(version => levelRank(version.game.level) > rank)
  return easier && harder ? ' (easier and harder)' : harder ? ' (harder)' : easier ? ' (easier)' : ''
}

function uniqueGameCount(families: readonly FinderFamily[], excludeMirrors = false): number {
  const ids = new Set<string>()
  for (const family of families) {
    if (excludeMirrors && family.mirror) continue
    for (const version of family.versions) ids.add(version.game.id)
  }
  return ids.size
}

function uniqueGamesInProblems(problems: readonly FinderProblem[]): number {
  const ownIds = new Set<string>()
  const allIds = new Set<string>()
  for (const problem of problems) {
    for (const family of problem.families) {
      for (const version of family.versions) {
        allIds.add(version.game.id)
        if (!family.mirror) ownIds.add(version.game.id)
      }
    }
  }
  return ownIds.size > 0 ? ownIds.size : allIds.size
}

function LevelTag({ level }: { level: string }) {
  return <span className="finder-level" style={{ '--finder-level': LEVEL_META[level]?.color ?? 'var(--text-muted)' } as React.CSSProperties}>{LEVEL_SHORT[level] ?? level}</span>
}

function PracticeTags({ version }: { version: FinderVersion }) {
  return (
    <span className="finder-practice-tags">
      {version.savantExtra && <span className="finder-tag finder-tag-savant">Distinct</span>}
      {version.roundShape !== 'terminal' && <span className="finder-tag finder-tag-shape">{SHAPE_SHORT[version.roundShape]}</span>}
      <span className="finder-scope-text">· {SCOPE_SHORT[version.scope]}</span>
    </span>
  )
}

function countSimplifiedGames(entries: readonly SimplifiedEntry[]): number {
  const ids = new Set<string>()
  for (const entry of entries) {
    if (entry.kind === 'series') {
      for (const step of entry.steps) ids.add(step.game.id)
    } else {
      ids.add(entry.game.id)
    }
  }
  return ids.size
}

function singleGameFamily(game: Game, position: FinderPositionId, side: FinderSide, label: string, thread: SimplifiedGameEntry['thread']): FinderFamily {
  return {
    key: `simplified-single|${position}|${game.id}`,
    title: game.title,
    position,
    side,
    problem: label,
    thread,
    mirror: false,
    versions: [{ game, starts: [], roundShape: 'terminal', scope: 'general' }],
    representative: game.id,
    cohesion: 1,
  }
}

function filterSimplifiedEntry(entry: SimplifiedEntry, matchingIds: ReadonlySet<string>, alignment: string): SimplifiedEntry | null {
  if (alignment !== 'all' && entry.alignment && entry.alignment !== alignment) return null
  if (entry.kind === 'game') {
    return matchingIds.has(entry.game.id) ? entry : null
  }
  const steps = entry.steps.filter(step => matchingIds.has(step.game.id))
  if (!steps.length) return null
  return { ...entry, steps }
}

function describeSimplifiedItems(items: readonly SimplifiedEntry[]): string {
  const totalGames = countSimplifiedGames(items)
  let progressions = 0
  for (const item of items) {
    if (item.kind === 'series') progressions += 1
  }
  const parts = [`${totalGames} ${totalGames === 1 ? 'game' : 'games'}`]
  if (progressions > 0) parts.push(`${progressions} ${progressions === 1 ? 'progression' : 'progressions'}`)
  return parts.join(' · ')
}

const EMPTY_PROBLEMS = new Map<FinderPositionId, FinderProblem[]>()
const EMPTY_THREADS = new Map<CommonThreadId, { engagement: typeof FINDER_POSITIONS[number]; families: FinderFamily[] }[]>()
const EMPTY_SIMPLIFIED_SECTIONS = new Map<FinderPositionId, SimplifiedSection[]>()
const EMPTY_SIMPLIFIED_THREADS = new Map<CommonThreadId, { engagement: typeof FINDER_POSITIONS[number]; items: { side: FinderSide; entry: SimplifiedEntry }[] }[]>()

export default function GameFinder({ index: providedIndex, simplifiedIndex: providedSimplified, savantIndex: providedSavant, activeGames, savantGames, matchingIds, savantMatchingIds: providedSavantMatchingIds, searching, usageCounts, onOpen, onAdd, addedIds, onEnsureFullCatalogue, headerTitle, headerActions, headerSearch, headerDrawers, storageKey = STORAGE_KEY, resultsId = 'finder-results' }: {
  index?: FinderIndex
  simplifiedIndex?: SimplifiedIndex
  savantIndex?: FinderIndex
  activeGames?: readonly Game[]
  savantGames?: readonly Game[]
  matchingIds: ReadonlySet<string>
  savantMatchingIds?: ReadonlySet<string>
  searching: boolean
  usageCounts: Readonly<Record<string, number>>
  onOpen: (game: Game, family: FinderFamily, trigger: HTMLElement) => void
  onAdd?: (game: Game) => void
  addedIds?: ReadonlySet<string>
  onEnsureFullCatalogue?: () => void
  headerTitle?: React.ReactNode
  headerActions?: React.ReactNode
  headerSearch?: React.ReactNode
  headerDrawers?: React.ReactNode
  storageKey?: string | null
  resultsId?: string
}) {
  const [saved] = useState(() => readSaved(storageKey))
  const [depth, setDepth] = useState<FinderDepth>(saved.depth)
  const [mode, setMode] = useState<FinderMode>(saved.mode)
  const [position, setPosition] = useState<FinderPositionId | null>(saved.position)
  const [problemKey, setProblemKey] = useState<string | null>(saved.problem)
  const [threadId, setThreadId] = useState<CommonThreadId | null>(saved.thread)
  const [simpleSide, setSimpleSide] = useState<FinderSide | null>(saved.simpleSide)
  const [simpleSection, setSimpleSection] = useState<string>('all')
  const [econautView, setEconautView] = useState<EconautView>(saved.econautView)
  const [alignment, setAlignment] = useState('all')
  const [subfocus, setSubfocus] = useState('all')
  const [roundShape, setRoundShape] = useState<RoundShape | 'all'>('all')
  const [scope, setScope] = useState<GameScope | 'all'>('all')
  const [start, setStart] = useState('all')
  const [distinctOnly, setDistinctOnly] = useState(false)
  const [practiceFiltersOpen, setPracticeFiltersOpen] = useState(false)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [depthGuideOpen, setDepthGuideOpen] = useState(false)

  const needsEconautIndex = depth === 'econaut' || searching || depthGuideOpen
  useEffect(() => {
    if (needsEconautIndex) onEnsureFullCatalogue?.()
  }, [needsEconautIndex, onEnsureFullCatalogue])

  const econautPoolGames = savantGames ?? activeGames
  const econautIndex = useMemo(() => {
    if (providedSavant && (!providedIndex || providedSavant.families.length >= providedIndex.families.length)) {
      return providedSavant
    }
    if (providedIndex) return providedIndex
    if (needsEconautIndex && econautPoolGames) return buildFinderIndex(econautPoolGames)
    return EMPTY_FINDER_INDEX
  }, [providedSavant, providedIndex, needsEconautIndex, econautPoolGames])

  const fallbackSimplified = useMemo(() => {
    if (providedSimplified) return providedSimplified
    if (activeGames) return buildSimplifiedIndex(activeGames, providedIndex ?? null, usageCounts, undefined, econautPoolGames, econautIndex)
    const unique = new Map<string, Game>()
    for (const family of econautIndex.families) for (const version of family.versions) unique.set(version.game.id, version.game)
    return buildSimplifiedIndex([...unique.values()], econautIndex, usageCounts)
  }, [providedSimplified, activeGames, providedIndex, econautPoolGames, econautIndex, usageCounts])

  const simplified = providedSimplified ?? fallbackSimplified
  const econautMatchingIds = providedSavantMatchingIds ?? matchingIds

  // Include promoted distinct-constraint games when they match active Simplified filters/search.
  const simplifiedMatchingIds = useMemo(() => {
    if (econautMatchingIds === matchingIds) return matchingIds
    let hasPromotedExtra = false
    for (const id of simplified.gameIds) {
      if (!matchingIds.has(id) && econautMatchingIds.has(id)) {
        hasPromotedExtra = true
        break
      }
    }
    if (!hasPromotedExtra) return matchingIds
    const combined = new Set(matchingIds)
    for (const id of simplified.gameIds) {
      if (econautMatchingIds.has(id)) combined.add(id)
    }
    return combined
  }, [matchingIds, econautMatchingIds, simplified])

  const depthCounts = useMemo(() => {
    if (!depthGuideOpen) return { simplified: 0, econaut: 0 }
    const simpleIds = new Set<string>()
    for (const sections of simplified.sections.values()) {
      for (const section of sections) {
        for (const item of section.items) {
          if (item.kind === 'series') {
            for (const step of item.steps) simpleIds.add(step.game.id)
          } else {
            simpleIds.add(item.game.id)
          }
        }
      }
    }
    const econautIds = new Set<string>()
    for (const family of econautIndex.families) {
      for (const version of family.versions) econautIds.add(version.game.id)
    }
    return { simplified: simpleIds.size, econaut: econautIds.size }
  }, [depthGuideOpen, simplified, econautIndex])

  useEffect(
    () => writeSaved(storageKey, { depth, mode, position, problem: problemKey, thread: threadId, simpleSide, econautView }),
    [storageKey, depth, mode, position, problemKey, threadId, simpleSide, econautView],
  )

  const resetProblemFilters = () => {
    setSubfocus('all')
    setRoundShape('all')
    setScope('all')
    setStart('all')
    setDistinctOnly(false)
  }

  const resetAllLocalFilters = () => {
    setAlignment('all')
    setSimpleSection('all')
    setPracticeFiltersOpen(false)
    resetProblemFilters()
  }

  // ---- Econaut visibility ----
  const matchesEconautPool = (game: Game) => econautMatchingIds.has(game.id)

  const visibleProblems = useMemo(() => {
    if (depth === 'simplified' || mode !== 'engagement') return EMPTY_PROBLEMS
    const result = new Map<FinderPositionId, FinderProblem[]>()
    for (const [id, problems] of econautIndex.problems) {
      result.set(id, problems.flatMap(problem => {
        const families = problem.families.flatMap(family => filterFamily(family, matchesEconautPool) ?? [])
        return families.length ? [{ ...problem, families }] : []
      }))
    }
    return result
  }, [econautIndex, econautMatchingIds, depth, mode])

  const visibleThreads = useMemo(() => {
    if (depth === 'simplified' || mode !== 'thread') return EMPTY_THREADS
    const result = new Map<CommonThreadId, { engagement: typeof FINDER_POSITIONS[number]; families: FinderFamily[] }[]>()
    for (const [id, groups] of econautIndex.threads) {
      result.set(id, groups.flatMap(group => {
        const families = group.families.flatMap(family => filterFamily(family, matchesEconautPool) ?? [])
        return families.length ? [{ engagement: group.engagement, families }] : []
      }))
    }
    return result
  }, [econautIndex, econautMatchingIds, depth, mode])

  // ---- Simplified visibility ----
  const visibleSimplifiedSections = useMemo(() => {
    if (depth !== 'simplified' || mode !== 'engagement') return EMPTY_SIMPLIFIED_SECTIONS
    const result = new Map<FinderPositionId, SimplifiedSection[]>()
    for (const [id, sections] of simplified.sections) {
      result.set(id, sections.flatMap(section => {
        const items = section.items.flatMap(entry => filterSimplifiedEntry(entry, simplifiedMatchingIds, 'all') ?? [])
        return items.length ? [{ ...section, items }] : []
      }))
    }
    return result
  }, [depth, mode, simplified, simplifiedMatchingIds])

  const visibleSimplifiedThreads = useMemo(() => {
    if (depth !== 'simplified' || mode !== 'thread') return EMPTY_SIMPLIFIED_THREADS
    const result = new Map<CommonThreadId, { engagement: typeof FINDER_POSITIONS[number]; items: { side: FinderSide; entry: SimplifiedEntry }[] }[]>()
    for (const [id, groups] of simplified.threads) {
      result.set(id, groups.flatMap(group => {
        const items = group.items.flatMap(item => {
          const kept = filterSimplifiedEntry(item.entry, simplifiedMatchingIds, 'all')
          return kept ? [{ side: item.side, entry: kept }] : []
        })
        return items.length ? [{ engagement: group.engagement, items }] : []
      }))
    }
    return result
  }, [depth, mode, simplified, simplifiedMatchingIds])

  const positionMeta = FINDER_POSITIONS.find(item => item.id === position) ?? null
  const rawProblems = position ? visibleProblems.get(position) ?? [] : []
  const threadMeta = COMMON_THREADS.find(item => item.id === threadId) ?? null
  const threadGroups = threadId ? visibleThreads.get(threadId) ?? [] : []

  // Engagement-level alignments for Econaut (persist across problem switches).
  const engagementAlignmentOptions = useMemo(() => {
    if (depth !== 'econaut' || mode !== 'engagement' || !positionMeta?.alignments) return []
    const order = positionMeta.alignments
    const idsByAlignment = new Map<string, Set<string>>()
    for (const item of rawProblems) {
      for (const family of item.families) {
        if (family.mirror) continue
        for (const version of family.versions) {
          if (!version.alignment) continue
          const set = idsByAlignment.get(version.alignment) ?? new Set<string>()
          set.add(version.game.id)
          idsByAlignment.set(version.alignment, set)
        }
      }
    }
    return order
      .filter(label => (idsByAlignment.get(label)?.size ?? 0) > 0)
      .map(label => [label, idsByAlignment.get(label)!.size] as const)
  }, [depth, mode, positionMeta, rawProblems])

  const activeAlignment = engagementAlignmentOptions.some(([label]) => label === alignment) ? alignment : 'all'

  // Problems narrowed by the persistent engagement-level alignment filter.
  const problems = useMemo(() => {
    if (activeAlignment === 'all') return rawProblems
    return rawProblems.flatMap(item => {
      const families = item.families.flatMap(family =>
        filterFamily(family, (_game, _starts, version) => version.alignment === activeAlignment) ?? [],
      )
      return families.length ? [{ ...item, families }] : []
    })
  }, [rawProblems, activeAlignment])

  const isAllProblems = problemKey === ALL_PROBLEMS_KEY
  const problem = !isAllProblems && problemKey ? problems.find(item => item.key === problemKey) ?? null : null
  const engagementGameCount = useMemo(() => uniqueGamesInProblems(problems), [problems])

  // Active Simplified side & sections
  const posSimpleSections = position ? visibleSimplifiedSections.get(position) ?? [] : []
  const availableSimpleSides = positionMeta
    ? positionMeta.sides.filter(side => posSimpleSections.some(section => section.side === side.id))
    : []
  const activeSimpleSide: FinderSide | null = positionMeta
    ? (simpleSide && availableSimpleSides.some(side => side.id === simpleSide)
        ? simpleSide
        : availableSimpleSides[0]?.id ?? positionMeta.sides[0]?.id ?? null)
    : null
  const sideSimpleSections = activeSimpleSide
    ? posSimpleSections.filter(section => section.side === activeSimpleSide)
    : posSimpleSections
  const activeSimpleSectionId = sideSimpleSections.some(section => section.id === simpleSection) ? simpleSection : 'all'

  const simpleAlignmentOptions = useMemo(() => {
    if (depth !== 'simplified' || mode !== 'engagement' || !positionMeta?.alignments) return []
    const order = positionMeta.alignments
    const present = new Set<string>()
    for (const section of sideSimpleSections) {
      if (activeSimpleSectionId !== 'all' && section.id !== activeSimpleSectionId) continue
      for (const entry of section.items) {
        if (entry.alignment) present.add(entry.alignment)
      }
    }
    return order.filter(label => present.has(label))
  }, [depth, mode, positionMeta, sideSimpleSections, activeSimpleSectionId])

  const activeSimpleAlignment = simpleAlignmentOptions.includes(alignment) ? alignment : 'all'

  const filteredSideSections = useMemo(() => (
    depth === 'simplified' && mode === 'engagement'
      ? sideSimpleSections
          .map(section => ({
            ...section,
            items: section.items.flatMap(entry => filterSimplifiedEntry(entry, simplifiedMatchingIds, activeSimpleAlignment) ?? []),
          }))
          .filter(section => section.items.length > 0)
      : []
  ), [depth, mode, sideSimpleSections, simplifiedMatchingIds, activeSimpleAlignment])

  // Econaut practice controls (scoped to active problem, all problems in engagement, or active thread).
  const activePool: FinderFamily[] = mode === 'thread'
    ? threadGroups.flatMap(group => group.families)
    : isAllProblems
      ? problems.flatMap(item => item.families.filter(family => !family.mirror))
      : problem?.families ?? []

  const subfocusOptions = useMemo(() => {
    if (depth !== 'econaut' || mode !== 'engagement' || !problem) return []
    const counts = new Map<string, number>()
    for (const family of problem.families) for (const version of family.versions) {
      if (version.subfocus) counts.set(version.subfocus, (counts.get(version.subfocus) ?? 0) + 1)
    }
    return [...counts].sort((a, b) => b[1] - a[1])
  }, [depth, mode, problem])

  const shapeOptions = useMemo(() => {
    const present = new Set<RoundShape>()
    for (const family of activePool) for (const version of family.versions) present.add(version.roundShape)
    return ROUND_SHAPES.filter(item => present.has(item.id))
  }, [activePool])

  const scopeOptions = useMemo(() => {
    const present = new Set<GameScope>()
    for (const family of activePool) for (const version of family.versions) present.add(version.scope)
    return GAME_SCOPES.filter(item => present.has(item.id))
  }, [activePool])

  const distinctOptionCount = useMemo(() => {
    const ids = new Set<string>()
    for (const family of activePool) for (const version of family.versions) {
      if (version.savantExtra) ids.add(version.game.id)
    }
    return ids.size
  }, [activePool])

  const startOptions = useMemo(() => {
    if (depth !== 'econaut' || mode !== 'engagement' || !problem) return []
    const counts = new Map<string, number>()
    for (const family of problem.families) for (const version of family.versions) {
      for (const label of version.starts) counts.set(label, (counts.get(label) ?? 0) + 1)
    }
    return [...counts].sort((a, b) => b[1] - a[1])
  }, [depth, mode, problem])

  const activeSubfocus = subfocusOptions.some(([label]) => label === subfocus) ? subfocus : 'all'
  const activeShape = shapeOptions.some(item => item.id === roundShape) ? roundShape : 'all'
  const activeScope = scopeOptions.some(item => item.id === scope) ? scope : 'all'
  const activeStart = startOptions.some(([label]) => label === start) ? start : 'all'
  const activeDistinctOnly = distinctOnly && distinctOptionCount > 0

  const matchesPracticeFilters = (_game: Game, starts: readonly string[], version: FinderVersion) =>
    (activeSubfocus === 'all' || version.subfocus === activeSubfocus)
    && (activeShape === 'all' || version.roundShape === activeShape)
    && (activeScope === 'all' || version.scope === activeScope)
    && (activeStart === 'all' || starts.includes(activeStart))
    && (!activeDistinctOnly || Boolean(version.savantExtra))

  const activePracticeFiltersCount =
    Number(activeSubfocus !== 'all')
    + Number(activeShape !== 'all')
    + Number(activeScope !== 'all')
    + Number(activeStart !== 'all')
    + Number(activeDistinctOnly)

  const hasPracticeControlOptions =
    subfocusOptions.length > 1
    || shapeOptions.length > 1
    || scopeOptions.length > 1
    || startOptions.length > 1
    || distinctOptionCount > 0

  // Navigation handlers
  const chooseDepth = (next: FinderDepth) => {
    if (next !== 'simplified') onEnsureFullCatalogue?.()
    setDepth(next)
    resetProblemFilters()
    setPracticeFiltersOpen(false)
  }
  const chooseMode = (next: FinderMode) => {
    setMode(next)
    resetAllLocalFilters()
  }
  const choosePosition = (id: FinderPositionId | null) => {
    setMode('engagement')
    setPosition(id)
    setProblemKey(null)
    setSimpleSide(id ? FINDER_POSITIONS.find(item => item.id === id)?.sides[0]?.id ?? null : null)
    resetAllLocalFilters()
  }
  const jumpToSimplified = (id: FinderPositionId, side: FinderSide, sectionId = 'all') => {
    setMode('engagement')
    setPosition(id)
    setProblemKey(null)
    setSimpleSide(side)
    resetAllLocalFilters()
    setSimpleSection(sectionId)
  }
  const jumpToEconautProblem = (id: FinderPositionId, key: string) => {
    setMode('engagement')
    setPosition(id)
    setSimpleSide(FINDER_POSITIONS.find(item => item.id === id)?.sides[0]?.id ?? null)
    resetAllLocalFilters()
    setProblemKey(key)
  }
  const chooseProblem = (key: string | null) => {
    setProblemKey(key)
    // Preserve engagement-level alignment and view density across problem switches.
    resetProblemFilters()
    if (key) {
      window.requestAnimationFrame(() => {
        const target = document.getElementById(resultsId)
        if (!target) return
        const top = target.getBoundingClientRect().top
        if (top > window.innerHeight * 0.45) {
          target.scrollIntoView({ block: 'start', behavior: 'smooth' })
        }
      })
    }
  }
  const chooseThread = (id: CommonThreadId | null) => {
    setMode('thread')
    setThreadId(id)
    resetAllLocalFilters()
    if (id) window.requestAnimationFrame(() => document.getElementById(resultsId)?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  const toggleInSet = (setter: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>, key: string) => setter(current => {
    const next = new Set(current)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })

  const renderAddButton = (game: Game) => {
    if (!onAdd) return null
    const added = addedIds?.has(game.id) ?? false
    return (
      <button
        type="button"
        className={added ? 'builder-add-btn finder-add-btn is-added' : 'builder-add-btn finder-add-btn'}
        disabled={added}
        aria-label={added ? `${game.title} is in this session` : `Add ${game.title}`}
        onClick={() => onAdd(game)}
      >
        {added ? 'Added' : '+ Add'}
      </button>
    )
  }

  // ---- Simplified entry renderers ----
  const openSimplifiedGame = (entry: SimplifiedGameEntry, positionId: FinderPositionId, side: FinderSide, sectionLabel: string, trigger: HTMLElement) => {
    let openFamily = entry.advancedFamily
    if (!openFamily && econautPoolGames) {
      const idx = providedIndex ?? buildFinderIndex(econautPoolGames)
      openFamily = idx.families.find(f => f.position === positionId && f.versions.some(v => v.game.id === entry.game.id))
        ?? idx.families.find(f => f.versions.some(v => v.game.id === entry.game.id))
        ?? null
    }
    onOpen(entry.game, openFamily ?? singleGameFamily(entry.game, positionId, side, sectionLabel, entry.thread), trigger)
  }

  const renderSimplifiedGame = (entry: SimplifiedGameEntry, positionId: FinderPositionId, side: FinderSide, sectionLabel: string) => {
    const { game } = entry
    const goalRows = playerGoalRows(game, side)
    const hasCardMeta = Boolean(entry.concept || entry.mirrored || entry.promotedToSimplified || entry.autoFromSession)

    return (
      <article className="finder-card" key={entry.key}>
        <header className="finder-card-head">
          <button type="button" className="finder-card-open" aria-label={game.title} onClick={event => openSimplifiedGame(entry, positionId, side, sectionLabel, event.currentTarget)}>
            <span className="finder-card-title">{game.title}</span>
            <span className="finder-card-trail">
              <LevelTag level={game.level} />
              <span className="game-card-arrow" aria-hidden="true">→</span>
            </span>
            {hasCardMeta && (
              <span className="finder-card-meta">
                {entry.concept && <span>{entry.concept}</span>}
                {entry.mirrored && <span>Mirrored</span>}
                {entry.promotedToSimplified && <span>From Econaut</span>}
                {entry.autoFromSession && <span>From sessions</span>}
              </span>
            )}
          </button>
          {renderAddButton(game)}
        </header>
        <dl className="finder-card-rules">
          {game.startingPosition && <div className="finder-rule-start"><dt>Start</dt><dd>{game.startingPosition}</dd></div>}
          {goalRows.map((row, rowIndex) => (
            <div key={rowIndex}><dt>{row.label}</dt><dd>{row.text}</dd></div>
          ))}
        </dl>
      </article>
    )
  }

  const renderSimplifiedSeries = (series: SimplifiedSeriesEntry, positionId: FinderPositionId, side: FinderSide, sectionLabel: string) => {
    const seriesFamily = simplifiedSeriesAsFamily(series, positionId, side, sectionLabel)
    return (
      <article className="finder-series" key={series.key}>
        <header className="finder-series-head">
          <h4>{series.label}</h4>
          <span className="finder-series-label">{series.steps.length} {series.steps.length === 1 ? 'step' : 'steps'}</span>
        </header>
        <ol className="finder-series-steps">
          {series.steps.map(step => (
            <li key={step.game.id} className="finder-series-step">
              <button type="button" className="finder-step-open" aria-label={step.game.title} onClick={event => onOpen(step.game, seriesFamily, event.currentTarget)}>
                <span className="finder-step-num" aria-hidden="true">{step.stepNumber}</span>
                <span className="finder-step-title">{step.game.title}</span>
                <LevelTag level={step.game.level} />
                <span className="game-card-arrow" aria-hidden="true">→</span>
              </button>
              {renderAddButton(step.game)}
            </li>
          ))}
        </ol>
        {series.crossLink && (
          <footer className="finder-series-foot">
            <button type="button" className="finder-cross-link" onClick={() => choosePosition(series.crossLink!.position)}>
              {series.crossLink.label} →
            </button>
          </footer>
        )}
      </article>
    )
  }

  const renderSimplifiedItems = (items: readonly SimplifiedEntry[], positionId: FinderPositionId, side: FinderSide, sectionLabel: string) => {
    const seriesItems = items.filter((entry): entry is SimplifiedSeriesEntry => entry.kind === 'series')
    const gameItems = items.filter((entry): entry is SimplifiedGameEntry => entry.kind === 'game')
    return (
      <>
        {seriesItems.length > 0 && (
          <div className="finder-series-grid">
            {seriesItems.map(series => renderSimplifiedSeries(series, positionId, side, sectionLabel))}
          </div>
        )}
        {gameItems.length > 0 && (
          <div className="finder-simple-grid">
            {gameItems.map(entry => renderSimplifiedGame(entry, positionId, side, sectionLabel))}
          </div>
        )}
      </>
    )
  }

  // ---- Econaut renderers (Cards & List) ----
  const renderVersions = (family: FinderFamily, excludeId?: string) => {
    const versions = excludeId ? family.versions.filter(version => version.game.id !== excludeId) : family.versions
    const mixedStarts = new Set(family.versions.map(version => mainStart(version.starts))).size > 1
    return <ol className="finder-ladder">
      {versions.map(version => (
        <li key={version.game.id} className={onAdd ? 'finder-ladder-row' : undefined}>
          <button type="button" className="finder-ladder-open" onClick={event => onOpen(version.game, family, event.currentTarget)}>
            <LevelTag level={version.game.level} />
            <span className="finder-ladder-title">{version.game.title}</span>
            <span className="finder-ladder-note">
              {version.savantNote ? version.savantNote : versionNote(version.game, family.side)}
            </span>
            <span className="finder-ladder-meta">
              {version.savantExtra && <span className="finder-tag finder-tag-savant">Distinct</span>}
              {version.roundShape !== 'terminal' && <span className="finder-tag finder-tag-shape">{SHAPE_SHORT[version.roundShape]}</span>}
              <span className="finder-scope-text">
                {version.savantExtra || version.roundShape !== 'terminal' ? `· ${SCOPE_SHORT[version.scope]}` : SCOPE_SHORT[version.scope]}
              </span>
              {!excludeId && version.game.id === family.representative && hasDefaultGame(family) && <span className="finder-default">default</span>}
              {mixedStarts && mainStart(version.starts) && <span>{mainStart(version.starts)}</span>}
            </span>
          </button>
          {renderAddButton(version.game)}
        </li>
      ))}
    </ol>
  }

  const renderListFamily = (family: FinderFamily) => {
    const [low, high] = levelSpan(family)
    return (
      <section className="finder-list-family" key={family.key}>
        <header className="finder-list-family-head">
          <h4>{family.title}</h4>
          <span>
            {family.versions.length} {family.versions.length === 1 ? 'game' : 'games'}
            {' · '}
            {LEVEL_META[low]?.label ?? low}{high !== low && <> → {LEVEL_META[high]?.label ?? high}</>}
          </span>
        </header>
        {renderVersions(family)}
      </section>
    )
  }

  const renderFamily = (family: FinderFamily) => {
    const choice = family.versions.length > 1 && !hasDefaultGame(family)
    const pickVersion = family.versions.find(version => version.game.id === family.representative) ?? family.versions[0]
    const pick = pickVersion.game
    const [low, high] = levelSpan(family)
    const open = expanded.has(family.key)
    const otherVersions = family.versions.filter(version => version.game.id !== pick.id)
    const others = otherVersions.length
    const hiddenDistinctCount = otherVersions.filter(version => version.savantExtra).length
    const pickButton = (
      <button type="button" className="finder-pick" onClick={event => onOpen(pick, family, event.currentTarget)}>
        <span className="finder-pick-title">{pick.title}</span>
        <span className="game-card-arrow" aria-hidden="true">→</span>
        {others > 0 && <span className="finder-default">Default game</span>}
        <LevelTag level={pick.level} />
        <PracticeTags version={pickVersion} />
      </button>
    )
    return (
      <article className="finder-family" key={family.key}>
        <header className="finder-family-head">
          <h3>{family.title}</h3>
          <span>
            {family.versions.length > 1 && <>{family.versions.length} games · </>}
            {LEVEL_META[low]?.label ?? low}{high !== low && <> → {LEVEL_META[high]?.label ?? high}</>}
          </span>
        </header>
        {choice ? <>
          <p className="finder-choice-note">Pick one: these games share a goal but play differently.</p>
          {renderVersions(family)}
        </> : <>
          {onAdd ? <div className="finder-pick-row">{pickButton}{renderAddButton(pick)}</div> : pickButton}
          {pickVersion.savantExtra && pickVersion.savantNote && (
            <p className="finder-savant-callout">
              <strong>Distinct constraint:</strong> {pickVersion.savantNote}
            </p>
          )}
          <dl className="finder-rules">
            {pick.startingPosition && <div className="finder-rule-start"><dt>Start</dt><dd>{pick.startingPosition}</dd></div>}
            {playerGoalRows(pick, family.side).map((row, rowIndex) => (
              <div key={rowIndex}><dt>{row.label}</dt><dd>{row.text}</dd></div>
            ))}
          </dl>
          {others > 0 && (
            <button type="button" className="finder-more" aria-expanded={open} onClick={() => toggleInSet(setExpanded, family.key)}>
              {open
                ? `Hide ${others} other ${others === 1 ? 'version' : 'versions'}`
                : `Show ${others} other ${others === 1 ? 'version' : 'versions'}${spread(family, pick)}${hiddenDistinctCount > 0 ? ` · ${hiddenDistinctCount} distinct` : ''}`}
            </button>
          )}
          {open && renderVersions(family, pick.id)}
        </>}
      </article>
    )
  }

  const renderFamilySet = (families: FinderFamily[], forceList = false) => {
    if (forceList || econautView === 'list') {
      return <div className="finder-list-view">{families.map(renderListFamily)}</div>
    }
    const few = families.length <= 3
    const grouped = families.filter(family => few || family.versions.length > 1)
    const singles = families.filter(family => !few && family.versions.length === 1)
    return <>
      {grouped.map(renderFamily)}
      {singles.length > 0 && (
        <section className="finder-singles" aria-label="Single games">
          <h3>{grouped.length ? 'More single games' : 'Single games'} <span>{singles.length}</span></h3>
          {singles.map(family => <div key={family.key}>{renderVersions(family)}</div>)}
        </section>
      )}
    </>
  }

  const renderFamilies = (families: FinderFamily[], forceList = false) => {
    const own = families.filter(family => !family.mirror)
    const borrowed = families.filter(family => family.mirror)
    if (!own.length || !borrowed.length) return renderFamilySet(families, forceList)
    const other = positionMeta?.sides.find(side => side.id !== borrowed[0].side)?.label ?? 'Other player'
    return <>
      {renderFamilySet(own, forceList)}
      <h3 className="finder-borrowed">{other}&apos;s games <span>{sideLabel(borrowed[0].side).toLowerCase()} task first · {borrowed.length}</span></h3>
      {renderFamilySet(borrowed, forceList)}
    </>
  }

  const renderViewAndFilterActions = () => (
    <div className="finder-results-actions">
      <div className="finder-view-switch" role="group" aria-label="View layout">
        <button type="button" aria-pressed={econautView === 'cards'} onClick={() => setEconautView('cards')}>Cards</button>
        <button type="button" aria-pressed={econautView === 'list'} onClick={() => setEconautView('list')}>List</button>
      </div>
      {hasPracticeControlOptions && (
        <button
          type="button"
          className={activePracticeFiltersCount > 0 ? 'finder-refine-toggle has-active' : 'finder-refine-toggle'}
          aria-expanded={practiceFiltersOpen}
          onClick={() => setPracticeFiltersOpen(open => !open)}
        >
          Refine{activePracticeFiltersCount > 0 ? ` (${activePracticeFiltersCount})` : ''}
        </button>
      )}
    </div>
  )

  const renderActivePracticeChips = () => {
    if (practiceFiltersOpen || activePracticeFiltersCount === 0) return null
    return (
      <div className="finder-active-chips" aria-label="Active practice filters">
        {activeSubfocus !== 'all' && <button type="button" onClick={() => setSubfocus('all')}>Focus: {activeSubfocus} <span aria-hidden="true">×</span></button>}
        {activeShape !== 'all' && <button type="button" onClick={() => setRoundShape('all')}>Round: {SHAPE_SHORT[activeShape]} <span aria-hidden="true">×</span></button>}
        {activeScope !== 'all' && <button type="button" onClick={() => setScope('all')}>Scope: {SCOPE_SHORT[activeScope]} <span aria-hidden="true">×</span></button>}
        {activeStart !== 'all' && <button type="button" onClick={() => setStart('all')}>Start: {activeStart} <span aria-hidden="true">×</span></button>}
        {activeDistinctOnly && <button type="button" onClick={() => setDistinctOnly(false)}>Distinct constraints <span aria-hidden="true">×</span></button>}
        <button type="button" className="finder-chip-clear" onClick={resetProblemFilters}>Reset</button>
      </div>
    )
  }

  const renderPracticeControls = () => {
    if (!practiceFiltersOpen || !hasPracticeControlOptions) return null
    const showSubfocus = subfocusOptions.length > 1
    const showShapes = shapeOptions.length > 1
    const showScopes = scopeOptions.length > 1
    const showStarts = startOptions.length > 1
    const showDistinct = distinctOptionCount > 0
    return (
      <div className="finder-controls" aria-label="Practice design filters">
        {showSubfocus && (
          <div className="finder-control-group" role="group" aria-label="Focus">
            <span className="finder-control-label">Focus</span>
            <div className="finder-pills">
              <button type="button" aria-pressed={activeSubfocus === 'all'} onClick={() => setSubfocus('all')}>All</button>
              {subfocusOptions.map(([label]) => (
                <button key={label} type="button" aria-pressed={activeSubfocus === label} onClick={() => setSubfocus(label)}>{label}</button>
              ))}
            </div>
          </div>
        )}
        {showShapes && (
          <div className="finder-control-group" role="group" aria-label="Round shape">
            <span className="finder-control-label">Round</span>
            <div className="finder-pills">
              <button type="button" aria-pressed={activeShape === 'all'} onClick={() => setRoundShape('all')}>Any</button>
              {shapeOptions.map(item => (
                <button key={item.id} type="button" title={item.hint} aria-pressed={activeShape === item.id} onClick={() => setRoundShape(item.id)}>{item.short}</button>
              ))}
            </div>
          </div>
        )}
        {showScopes && (
          <div className="finder-control-group" role="group" aria-label="Constraint scope">
            <span className="finder-control-label">Scope</span>
            <div className="finder-pills">
              <button type="button" aria-pressed={activeScope === 'all'} onClick={() => setScope('all')}>Any</button>
              {scopeOptions.map(item => (
                <button key={item.id} type="button" title={item.hint} aria-pressed={activeScope === item.id} onClick={() => setScope(item.id)}>{item.short}</button>
              ))}
            </div>
          </div>
        )}
        {showDistinct && (
          <div className="finder-control-group" role="group" aria-label="Variants">
            <span className="finder-control-label">Variants</span>
            <div className="finder-pills">
              <button type="button" aria-pressed={!activeDistinctOnly} onClick={() => setDistinctOnly(false)}>All</button>
              <button type="button" aria-pressed={activeDistinctOnly} onClick={() => setDistinctOnly(true)}>Distinct only ({distinctOptionCount})</button>
            </div>
          </div>
        )}
        {showStarts && (
          <label className="finder-start">
            <span>Start</span>
            <select value={activeStart} onChange={event => setStart(event.target.value)}>
              <option value="all">Any start</option>
              {startOptions.map(([label, count]) => <option key={label} value={label}>{label} ({count})</option>)}
            </select>
          </label>
        )}
        {activePracticeFiltersCount > 0 && (
          <button type="button" className="finder-control-reset" onClick={resetProblemFilters}>Reset</button>
        )}
      </div>
    )
  }

  const sideLabel = (side: FinderSide) => positionMeta?.sides.find(item => item.id === side)?.label ?? ''
  const problemsBySide = positionMeta ? positionMeta.sides.map(side => ({ side, items: problems.filter(item => item.side === side.id) })).filter(group => group.items.length) : []
  const flatProblemKeys = useMemo(
    () => [ALL_PROBLEMS_KEY, ...problemsBySide.flatMap(group => group.items.map(item => item.key))],
    [problemsBySide],
  )

  const hasGames = (id: FinderPositionId) => depth === 'simplified'
    ? (visibleSimplifiedSections.get(id) ?? []).length > 0
    : (visibleProblems.get(id) ?? []).length > 0
  const hasThreadGames = (id: CommonThreadId) => depth === 'simplified'
    ? (visibleSimplifiedThreads.get(id) ?? []).length > 0
    : (visibleThreads.get(id) ?? []).length > 0

  const depthDescriptions: Record<FinderDepth, string> = {
    simplified: 'A shorter, hand-picked set of go-to games and progressions — start here for quick class planning.',
    econaut: 'The complete library of every game and variation, organized by specific grappling problem.',
  }

  const hasUnifiedHeader = Boolean(headerTitle || headerActions || headerSearch)

  const depthGuidePanel = depthGuideOpen ? (
    <div className="finder-depth-guide" id="finder-depth-guide" role="region" aria-label="Finder depth comparison">
      <button
        type="button"
        className="finder-depth-guide-item"
        aria-current={depth === 'simplified' ? 'true' : undefined}
        onClick={() => chooseDepth('simplified')}
      >
        <span className="finder-depth-guide-head">
          <strong>Simplified</strong>
          <small>{depthCounts.simplified} games</small>
        </span>
        <span>A smaller, hand-picked set of go-to games and step-by-step progressions. Best for quick, everyday class planning without extra noise.</span>
      </button>
      <button
        type="button"
        className="finder-depth-guide-item"
        aria-current={depth === 'econaut' ? 'true' : undefined}
        onClick={() => chooseDepth('econaut')}
      >
        <span className="finder-depth-guide-head">
          <strong>Econaut</strong>
          <small>{depthCounts.econaut} games</small>
        </span>
        <span>The complete library of every game and rule variation, grouped by the exact problem you want to train. Best when you want to dig deeper or find new twists.</span>
      </button>
    </div>
  ) : null

  const depthSwitch = (
    <div className="finder-depth-switch" role="group" aria-label="Finder depth">
      <button type="button" aria-pressed={depth === 'simplified'} onClick={() => chooseDepth('simplified')}>Simplified</button>
      <button type="button" aria-pressed={depth === 'econaut'} onClick={() => chooseDepth('econaut')}>Econaut</button>
    </div>
  )

  const depthHelpIconButton = (
    <button
      type="button"
      className="finder-depth-help-toggle finder-depth-help-icon"
      aria-expanded={depthGuideOpen}
      aria-controls="finder-depth-guide"
      aria-label={depthGuideOpen ? 'Hide mode guide' : 'Compare modes'}
      title={depthGuideOpen ? 'Hide mode guide' : 'Compare Simplified and Econaut modes'}
      onClick={() => setDepthGuideOpen(open => !open)}
    >
      ?
    </button>
  )

  const modeControl = (
    <div className="atlas-head-mode">
      {depthSwitch}
      {depthHelpIconButton}
    </div>
  )

  // Row 1: Page identity + mode switch on the left, Search/Filters + admin actions on the right.
  const renderLibraryTopChrome = () => (
    <div className="finder-top-chrome">
      <div className="atlas-head-bar">
        <div className="atlas-head-lead">
          {headerTitle && <header className="atlas-hero">{headerTitle}</header>}
          {modeControl}
        </div>
        {(headerSearch || headerActions) && (
          <div className="atlas-head-controls">
            {headerSearch && <div className="atlas-toolbar-actions">{headerSearch}</div>}
            {headerActions && <div className="atlas-head-actions">{headerActions}</div>}
          </div>
        )}
      </div>
      {depthGuidePanel}
      {headerDrawers}
    </div>
  )

  const threadToggle = (
    <div className="finder-mode-controls">
      <button
        type="button"
        className="finder-thread-link"
        aria-pressed={mode === 'thread'}
        onClick={() => chooseMode(mode === 'thread' ? 'engagement' : 'thread')}
      >
        {mode === 'thread' ? 'By engagement' : 'By common thread'}
      </button>
    </div>
  )

  // Quiet right-hand context summary for the horizontal engagement tab bar.
  const renderEngagementMeta = () => {
    if (!position) return null
    if (depth === 'simplified') {
      const total = countSimplifiedGames(filteredSideSections.flatMap(section => section.items))
      if (!total) return null
      const focusCount = filteredSideSections.length
      return (
        <span className="finder-header-meta">
          {total} {total === 1 ? 'game' : 'games'}
          {focusCount > 1 ? ` · ${focusCount} focus areas` : ''}
        </span>
      )
    }
    if (!engagementGameCount) return null
    return (
      <span className="finder-header-meta">
        {engagementGameCount} {engagementGameCount === 1 ? 'game' : 'games'}
        {problems.length > 0 ? ` · ${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}` : ''}
      </span>
    )
  }

  // Unified sticky command chrome in Library; compact merged header bar in Class Builder.
  const renderUnifiedHeader = (showEngagementTabs: boolean, hideLandingHead = false) => {
    if (hasUnifiedHeader) {
      return (
        <>
          <div className="finder-sticky-chrome">
            {renderLibraryTopChrome()}
            {showEngagementTabs && (
              <div className="finder-header-bar atlas-toolbar atlas-toolbar-nav">
                <nav className="finder-tabs" aria-label="Engagement">
                  <button type="button" className="finder-tab-home" aria-label="All engagements" onClick={() => choosePosition(null)}>← All</button>
                  {FINDER_POSITIONS.map(item => (
                    <button key={item.id} type="button" aria-pressed={item.id === position} disabled={!hasGames(item.id)} onClick={() => choosePosition(item.id)}>
                      {item.label}
                    </button>
                  ))}
                </nav>
                {renderEngagementMeta()}
                {SHOW_COMMON_THREAD_MODE && threadToggle}
              </div>
            )}
          </div>
          {!showEngagementTabs && !hideLandingHead && (
            <div className="finder-landing-head">
              <span className="finder-header-lead">
                {mode === 'thread' ? 'Pick a common thread across all engagements' : 'Choose an engagement'}
              </span>
              <p className="finder-depth-hint">{depthDescriptions[depth]}</p>
            </div>
          )}
        </>
      )
    }

    if (showEngagementTabs) {
      return (
        <>
          <div className="finder-header-bar">
            <nav className="finder-tabs" aria-label="Engagement">
              <button type="button" className="finder-tab-home" aria-label="All engagements" onClick={() => choosePosition(null)}>← All</button>
              {FINDER_POSITIONS.map(item => (
                <button key={item.id} type="button" aria-pressed={item.id === position} disabled={!hasGames(item.id)} onClick={() => choosePosition(item.id)}>
                  {item.label}
                </button>
              ))}
            </nav>
            {modeControl}
            {SHOW_COMMON_THREAD_MODE && threadToggle}
          </div>
          {depthGuidePanel}
        </>
      )
    }

    if (hideLandingHead) return null

    return (
      <>
        <div className="finder-landing-head">
          <span className="finder-header-lead">
            {mode === 'thread' ? 'Pick a common thread across all engagements' : 'Choose an engagement'}
          </span>
          <p className="finder-depth-hint">{depthDescriptions[depth]}</p>
          {modeControl}
          {SHOW_COMMON_THREAD_MODE && threadToggle}
        </div>
        {depthGuidePanel}
      </>
    )
  }

  // Count additional matching games in Econaut for the Simplified search spillover prompt.
  const extraEconautMatches = useMemo(() => {
    if (!searching || depth !== 'simplified') return 0
    const seen = new Set<string>()
    for (const family of econautIndex.families) {
      for (const version of family.versions) {
        if (econautMatchingIds.has(version.game.id) && !simplified.gameIds.has(version.game.id)) {
          seen.add(version.game.id)
        }
      }
    }
    return seen.size
  }, [searching, depth, econautIndex, econautMatchingIds, simplified])

  // Engagement-level alignment bar for Econaut (persists across problem switches).
  const renderEconautContextBar = (showBrowseAllAction: boolean) => {
    const showAlignments = engagementAlignmentOptions.length > 1
    if (!showAlignments && !showBrowseAllAction) return null
    return (
      <div className="finder-econaut-bar">
        {showAlignments && (
          <div className="finder-econaut-alignments" role="group" aria-label="Alignment">
            <button
              type="button"
              aria-pressed={activeAlignment === 'all'}
              onClick={() => { setAlignment('all'); setStart('all') }}
            >
              All alignments
            </button>
            {engagementAlignmentOptions.map(([label, count]) => (
              <button
                key={label}
                type="button"
                aria-pressed={activeAlignment === label}
                onClick={() => { setAlignment(activeAlignment === label ? 'all' : label); setStart('all') }}
              >
                {label} <span className="finder-pill-count">{count}</span>
              </button>
            ))}
          </div>
        )}
        {showBrowseAllAction && engagementGameCount > 0 && (
          <button
            type="button"
            className="finder-browse-all"
            onClick={() => chooseProblem(ALL_PROBLEMS_KEY)}
          >
            {activeAlignment !== 'all'
              ? `View all ${engagementGameCount} ${activeAlignment} games →`
              : `Browse all ${engagementGameCount} games →`}
          </button>
        )}
      </div>
    )
  }

  // Search without a selected engagement or thread.
  if (searching && ((mode === 'engagement' && !position) || (mode === 'thread' && !threadId))) {
    if (depth === 'simplified') {
      const hits = FINDER_POSITIONS.flatMap(item => (visibleSimplifiedSections.get(item.id) ?? [])
        .map(section => ({
          position: item,
          section,
          items: section.items.filter(entry => entry.kind === 'series' || !entry.mirrored),
        }))
        .filter(entry => entry.items.length))
      const total = countSimplifiedGames(hits.flatMap(hit => hit.items))
      return (
        <section className="finder" aria-label="Find a game">
          {renderUnifiedHeader(false, true)}
          <div className="finder-search-bar">
            <p className="finder-summary">
              {total ? `${total} ${total === 1 ? 'game matches' : 'games match'} in Simplified.` : 'No games match in Simplified.'}
            </p>
            {(extraEconautMatches > 0 || !hasUnifiedHeader) && (
              <div className="finder-search-actions">
                {extraEconautMatches > 0 && (
                  <button type="button" className="finder-search-spillover" onClick={() => chooseDepth('econaut')}>
                    Show {extraEconautMatches} more in Econaut →
                  </button>
                )}
                {!hasUnifiedHeader && modeControl}
              </div>
            )}
          </div>
          {!hasUnifiedHeader && depthGuidePanel}
          {hits.map(hit => (
            <section className="finder-hit" key={hit.section.id}>
              <h2 className="finder-hit-head">
                <button type="button" onClick={() => jumpToSimplified(hit.position.id, hit.section.side, hit.section.id)}>{hit.position.label}</button>
                <span aria-hidden="true">›</span> {hit.section.label}
              </h2>
              {renderSimplifiedItems(hit.items, hit.position.id, hit.section.side, hit.section.label)}
            </section>
          ))}
          {extraEconautMatches > 0 && (
            <div className="finder-spillover">
              <span>{extraEconautMatches} more matching {extraEconautMatches === 1 ? 'game' : 'games'} in Econaut.</span>
              <button type="button" onClick={() => chooseDepth('econaut')}>Show in Econaut →</button>
            </div>
          )}
        </section>
      )
    }

    const hits = FINDER_POSITIONS.flatMap(item => (visibleProblems.get(item.id) ?? [])
      .map(entry => ({ position: item, problem: entry, families: entry.families.filter(family => !family.mirror) }))
      .filter(entry => entry.families.length))
    const hitIds = new Set<string>()
    for (const { families } of hits) {
      for (const family of families) for (const { game } of family.versions) hitIds.add(game.id)
    }
    const total = hitIds.size
    return (
      <section className="finder" aria-label="Find a game">
        {renderUnifiedHeader(false, true)}
        <div className="finder-search-bar">
          <p className="finder-summary">
            {total
              ? `${total} ${total === 1 ? 'game matches' : 'games match'} the search.`
              : 'No games match the search.'}
          </p>
          {!hasUnifiedHeader && (
            <div className="finder-search-actions">
              {modeControl}
            </div>
          )}
        </div>
        {!hasUnifiedHeader && depthGuidePanel}
        {hits.map(hit => (
          <section className="finder-hit" key={`${hit.position.id}|${hit.problem.key}`}>
            <h2 className="finder-hit-head">
              <button type="button" onClick={() => jumpToEconautProblem(hit.position.id, hit.problem.key)}>{hit.position.label}</button>
              <span aria-hidden="true">›</span> {hit.problem.label}
            </h2>
            {renderFamilies(hit.families, true)}
          </section>
        ))}
      </section>
    )
  }

  // ---- Common Thread lens (Simplified & Econaut) ----
  if (mode === 'thread') {
    const simpleThreadGroups = threadId ? visibleSimplifiedThreads.get(threadId) ?? [] : []
    return (
      <section className="finder" aria-label="Find a game">
        {!threadId ? (
          <>
            {renderUnifiedHeader(false)}
            <div className="finder-positions finder-threads">
              {COMMON_THREADS.map(item => {
                const count = depth === 'econaut'
                  ? uniqueGameCount((visibleThreads.get(item.id) ?? []).flatMap(group => group.families))
                  : countSimplifiedGames((visibleSimplifiedThreads.get(item.id) ?? []).flatMap(group => group.items.map(entry => entry.entry)))
                return (
                  <button key={item.id} type="button" className="finder-position" disabled={!hasThreadGames(item.id)} onClick={() => chooseThread(item.id)}>
                    <span className="finder-position-head">
                      <strong>{item.label}</strong>
                      {count > 0 && <span className="finder-position-count">{count} {count === 1 ? 'game' : 'games'}</span>}
                    </span>
                    <span>{item.hint}</span>
                  </button>
                )
              })}
            </div>
          </>
        ) : (
          <>
            {hasUnifiedHeader ? (
              <div className="finder-sticky-chrome">
                {renderLibraryTopChrome()}
                <div className="finder-header-bar atlas-toolbar atlas-toolbar-nav">
                  <nav className="finder-tabs" aria-label="Common thread">
                    <button type="button" className="finder-tab-home" onClick={() => chooseThread(null)}>← Threads</button>
                    {COMMON_THREADS.map(item => (
                      <button key={item.id} type="button" aria-pressed={item.id === threadId} disabled={!hasThreadGames(item.id)} onClick={() => chooseThread(item.id)}>{item.label}</button>
                    ))}
                  </nav>
                  {SHOW_COMMON_THREAD_MODE && threadToggle}
                </div>
              </div>
            ) : (
              <>
                <div className="finder-header-bar">
                  <nav className="finder-tabs" aria-label="Common thread">
                    <button type="button" className="finder-tab-home" onClick={() => chooseThread(null)}>← Threads</button>
                    {COMMON_THREADS.map(item => (
                      <button key={item.id} type="button" aria-pressed={item.id === threadId} disabled={!hasThreadGames(item.id)} onClick={() => chooseThread(item.id)}>{item.label}</button>
                    ))}
                  </nav>
                  {modeControl}
                  {SHOW_COMMON_THREAD_MODE && threadToggle}
                </div>
                {depthGuidePanel}
              </>
            )}
            <div className="finder-results finder-thread-results" id={resultsId}>
              {depth === 'simplified' ? (() => {
                const countInGroup = (items: readonly { entry: SimplifiedEntry }[]) =>
                  countSimplifiedGames(items.map(({ entry }) => entry))
                const total = countSimplifiedGames(simpleThreadGroups.flatMap(group => group.items.map(({ entry }) => entry)))
                return <>
                  <header className="finder-results-head">
                    <div>
                      <h2>{threadMeta?.label}</h2>
                      <p>{threadMeta?.hint} · {total} {total === 1 ? 'game' : 'games'}</p>
                    </div>
                  </header>
                  {simpleThreadGroups.length > 0 ? simpleThreadGroups.map(group => (
                    <section className="finder-thread-group" key={group.engagement.id}>
                      <h3 className="finder-thread-heading">
                        <button type="button" onClick={() => choosePosition(group.engagement.id)}>{group.engagement.label}</button>
                        <span>{countInGroup(group.items)} {countInGroup(group.items) === 1 ? 'game' : 'games'}</span>
                      </h3>
                      {renderSimplifiedItems(group.items.map(({ entry }) => entry), group.engagement.id, group.items[0]?.side ?? 'any', threadMeta?.label ?? group.engagement.label)}
                    </section>
                  )) : (
                    <p className="finder-summary">No simplified games in this thread match the current filters.</p>
                  )}
                </>
              })() : (() => {
                const filteredGroups = threadGroups.map(group => ({
                  engagement: group.engagement,
                  families: group.families.flatMap(family => filterFamily(family, matchesPracticeFilters) ?? []),
                })).filter(group => group.families.length > 0)
                const total = uniqueGameCount(filteredGroups.flatMap(group => group.families))
                return <>
                  <header className="finder-results-head">
                    <div>
                      <h2>{threadMeta?.label}</h2>
                      <p>{threadMeta?.hint} · {total} {total === 1 ? 'game' : 'games'}</p>
                    </div>
                    {renderViewAndFilterActions()}
                  </header>
                  {renderActivePracticeChips()}
                  {renderPracticeControls()}
                  {filteredGroups.length > 0 ? filteredGroups.map(group => {
                    const groupTotal = uniqueGameCount(group.families)
                    return (
                      <section className="finder-thread-group" key={group.engagement.id}>
                        <h3 className="finder-thread-heading">
                          <button type="button" onClick={() => choosePosition(group.engagement.id)}>{group.engagement.label}</button>
                          <span>{groupTotal} {groupTotal === 1 ? 'game' : 'games'}</span>
                        </h3>
                        {renderFamilySet(group.families)}
                      </section>
                    )
                  }) : (
                    <p className="finder-summary">No games in this thread match those practice filters.</p>
                  )}
                </>
              })()}
            </div>
          </>
        )}
      </section>
    )
  }

  // ---- Engagement lens: Landing ----
  if (!position) {
    return (
      <section className="finder" aria-label="Find a game">
        {renderUnifiedHeader(false)}
        <div className="finder-positions finder-engagements">
          {FINDER_POSITIONS.map(item => {
            const jumps: { key: string; label: string; onClick: () => void }[] = []
            let gameCount = 0

            if (depth === 'simplified') {
              const simpleSections = visibleSimplifiedSections.get(item.id) ?? []
              gameCount = countSimplifiedGames(simpleSections.flatMap(sec => sec.items))
              if (item.sides.length > 1) {
                const activeSides = item.sides.filter(side => simpleSections.some(sec => sec.side === side.id))
                for (const side of activeSides) {
                  jumps.push({
                    key: `side-${side.id}`,
                    label: side.label,
                    onClick: () => jumpToSimplified(item.id, side.id, 'all'),
                  })
                }
                const perSide = activeSides.map(side => simpleSections.filter(sec => sec.side === side.id))
                for (let idx = 0; jumps.length < 5; idx++) {
                  let added = false
                  for (const list of perSide) {
                    const sec = list[idx]
                    if (sec && jumps.length < 5) {
                      jumps.push({
                        key: sec.id,
                        label: sec.label,
                        onClick: () => jumpToSimplified(item.id, sec.side, sec.id),
                      })
                      added = true
                    }
                  }
                  if (!added) break
                }
              } else {
                for (const sec of simpleSections.slice(0, 5)) {
                  jumps.push({
                    key: sec.id,
                    label: sec.label,
                    onClick: () => jumpToSimplified(item.id, sec.side, sec.id),
                  })
                }
              }
            } else {
              const posProblems = visibleProblems.get(item.id) ?? []
              gameCount = uniqueGamesInProblems(posProblems)
              if (item.sides.length > 1) {
                const perSide = item.sides.map(side => posProblems.filter(prob => prob.side === side.id))
                for (let idx = 0; jumps.length < 5; idx++) {
                  let added = false
                  for (const list of perSide) {
                    const prob = list[idx]
                    if (prob && jumps.length < 5) {
                      jumps.push({
                        key: prob.key,
                        label: prob.label,
                        onClick: () => jumpToEconautProblem(item.id, prob.key),
                      })
                      added = true
                    }
                  }
                  if (!added) break
                }
              } else {
                for (const prob of posProblems.slice(0, 5)) {
                  jumps.push({
                    key: prob.key,
                    label: prob.label,
                    onClick: () => jumpToEconautProblem(item.id, prob.key),
                  })
                }
              }
            }

            return (
              <div key={item.id} className="finder-position-card">
                <button type="button" className="finder-position" disabled={!hasGames(item.id)} onClick={() => choosePosition(item.id)}>
                  <span className="finder-position-head">
                    <strong>{item.label}</strong>
                    <span className="finder-position-meta">
                      {gameCount > 0 && (
                        <span className="finder-position-count">{gameCount} {gameCount === 1 ? 'game' : 'games'}</span>
                      )}
                      <span className="game-card-arrow" aria-hidden="true">→</span>
                    </span>
                  </span>
                  <span>{item.hint}</span>
                </button>
                {jumps.length > 0 && (
                  <div className="finder-position-jumps" role="group" aria-label={`${item.label} focus areas`}>
                    {jumps.map(jump => (
                      <button key={jump.key} type="button" onClick={jump.onClick}>
                        {jump.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>
    )
  }

  // ---- Engagement lens: Simplified workspace split (horizontal engagements + left focus rail) ----
  if (depth === 'simplified') {
    const resolvedSimpleSectionId = filteredSideSections.some(section => section.id === activeSimpleSectionId)
      ? activeSimpleSectionId
      : 'all'

    const displayedSections = filteredSideSections.filter(
      section => resolvedSimpleSectionId === 'all' || section.id === resolvedSimpleSectionId,
    )

    const hasMirroredInView = displayedSections.some(section => section.items.some(entry => entry.kind === 'game' && entry.mirrored))
    const showRail = availableSimpleSides.length > 1 || filteredSideSections.length > 1 || simpleAlignmentOptions.length > 1
    const totalSideGames = countSimplifiedGames(filteredSideSections.flatMap(section => section.items))
    const allFocusLabel = availableSimpleSides.length > 1 && activeSimpleSide
      ? `All ${sideLabel(activeSimpleSide).toLowerCase()}`
      : `All ${positionMeta?.label.toLowerCase() ?? 'games'}`
    const isSingleFocused = resolvedSimpleSectionId !== 'all'

    return (
      <section className="finder" aria-label="Find a game">
        {renderUnifiedHeader(true)}

        <div className={showRail ? 'finder-simple-body' : 'finder-simple-body finder-simple-body-single'}>
          {showRail && (
            <aside className="finder-simple-rail" aria-label={`${positionMeta?.label ?? ''} focus navigation`}>
              {positionMeta && availableSimpleSides.length > 1 ? (
                <div className="finder-simple-sides" role="group" aria-label="Player side">
                  {availableSimpleSides.map(side => (
                    <button
                      key={side.id}
                      type="button"
                      aria-pressed={activeSimpleSide === side.id}
                      onClick={() => { setSimpleSide(side.id); setSimpleSection('all'); setAlignment('all') }}
                    >
                      {side.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="finder-rail-eyebrow">{positionMeta?.label} focus</div>
              )}

              {filteredSideSections.length > 1 && (
                <nav className="finder-section-links" aria-label="Focus sections">
                  <button
                    type="button"
                    className="finder-rail-all"
                    aria-pressed={resolvedSimpleSectionId === 'all'}
                    onClick={() => setSimpleSection('all')}
                  >
                    <span>{allFocusLabel}</span>
                    <span className="finder-side-count">{totalSideGames}</span>
                  </button>
                  <span className="finder-rail-divider" aria-hidden="true" />
                  {filteredSideSections.map(section => (
                    <button
                      key={section.id}
                      type="button"
                      aria-pressed={resolvedSimpleSectionId === section.id}
                      onClick={() => setSimpleSection(section.id)}
                    >
                      <span>{section.label}</span>
                      <span className="finder-side-count">{countSimplifiedGames(section.items)}</span>
                    </button>
                  ))}
                </nav>
              )}

              {simpleAlignmentOptions.length > 1 && (
                <>
                  <span className="finder-rail-divider" aria-hidden="true" />
                  <label className="finder-alignment-select">
                    <span className="finder-rail-eyebrow">Alignment</span>
                    <select aria-label="Alignment" value={activeSimpleAlignment} onChange={event => setAlignment(event.target.value)}>
                      <option value="all">All alignments</option>
                      {simpleAlignmentOptions.map(label => <option key={label} value={label}>{label}</option>)}
                    </select>
                  </label>
                </>
              )}
            </aside>
          )}

          <div className="finder-simple-results" id={resultsId}>
            {showRail && (
              <div className="finder-simple-mobile-bar" aria-label="Focus controls">
                {positionMeta && availableSimpleSides.length > 1 && (
                  <div className="finder-mobile-sides" role="group" aria-label="Player side">
                    {availableSimpleSides.map(side => (
                      <button
                        key={side.id}
                        type="button"
                        aria-pressed={activeSimpleSide === side.id}
                        onClick={() => { setSimpleSide(side.id); setSimpleSection('all'); setAlignment('all') }}
                      >
                        {side.label}
                      </button>
                    ))}
                  </div>
                )}
                {(filteredSideSections.length > 1 || simpleAlignmentOptions.length > 1) && (
                  <div className="finder-mobile-focus-row">
                    {filteredSideSections.length > 1 && (
                      <select
                        aria-label="Focus section"
                        className="finder-mobile-problem-select"
                        value={resolvedSimpleSectionId}
                        onChange={event => setSimpleSection(event.target.value)}
                      >
                        <option value="all">{allFocusLabel} ({totalSideGames})</option>
                        {filteredSideSections.map(section => (
                          <option key={section.id} value={section.id}>
                            {section.label} ({countSimplifiedGames(section.items)})
                          </option>
                        ))}
                      </select>
                    )}
                    {simpleAlignmentOptions.length > 1 && (
                      <select
                        aria-label="Alignment"
                        className="finder-mobile-alignment-select"
                        value={activeSimpleAlignment}
                        onChange={event => setAlignment(event.target.value)}
                      >
                        <option value="all">All alignments</option>
                        {simpleAlignmentOptions.map(label => <option key={label} value={label}>{label}</option>)}
                      </select>
                    )}
                  </div>
                )}
              </div>
            )}

            {hasMirroredInView && activeSimpleSide && (
              <p className="finder-note">
                Mirrored games come from the opposite side&apos;s playbook — here the {sideLabel(activeSimpleSide).toLowerCase()} task is listed first.
              </p>
            )}
            {displayedSections.length > 0 ? displayedSections.map(section => (
              <section className="finder-simple-section" key={section.id}>
                <header className={isSingleFocused ? 'finder-simple-section-head is-focused' : 'finder-simple-section-head'}>
                  <div className="finder-simple-section-copy">
                    {isSingleFocused ? <h2>{section.label}</h2> : <h3>{section.label}</h3>}
                    <p>
                      {availableSimpleSides.length > 1 && activeSimpleSide ? `${sideLabel(activeSimpleSide)} · ` : ''}
                      {section.hint}
                    </p>
                  </div>
                  <span className="finder-section-count">{describeSimplifiedItems(section.items)}</span>
                </header>
                {renderSimplifiedItems(section.items, position, section.side, section.label)}
              </section>
            )) : (
              <p className="finder-summary">No simplified {positionMeta?.label.toLowerCase()} games match these filters.</p>
            )}
            {searching && extraEconautMatches > 0 && (
              <div className="finder-spillover">
                <span>{extraEconautMatches} more matching {extraEconautMatches === 1 ? 'game' : 'games'} in Econaut.</span>
                <button type="button" onClick={() => chooseDepth('econaut')}>Show in Econaut →</button>
              </div>
            )}
          </div>
        </div>
      </section>
    )
  }

  // ---- Engagement lens: Econaut (problem map, sticky rail / mobile picker, Cards/List & practice filters) ----
  const activeProblemSelected = isAllProblems || Boolean(problem)
  const currentKeyIndex = problemKey ? flatProblemKeys.indexOf(problemKey) : -1
  const prevProblemKey = currentKeyIndex > 0 ? flatProblemKeys[currentKeyIndex - 1] : null
  const nextProblemKey = currentKeyIndex >= 0 && currentKeyIndex < flatProblemKeys.length - 1 ? flatProblemKeys[currentKeyIndex + 1] : null

  return (
    <section className="finder" aria-label="Find a game">
      {renderUnifiedHeader(true)}
      {renderEconautContextBar(!activeProblemSelected)}
      {activeProblemSelected ? (
        <div className="finder-body">
          <nav className="finder-problems" aria-label={`${positionMeta?.label} problems`}>
            <div className="finder-side finder-side-all">
              <ul>
                <li>
                  <button
                    type="button"
                    aria-pressed={isAllProblems}
                    onClick={() => chooseProblem(isAllProblems ? null : ALL_PROBLEMS_KEY)}
                  >
                    <span>All {positionMeta?.label.toLowerCase()}</span>
                    <span className="finder-side-count">{engagementGameCount}</span>
                  </button>
                </li>
              </ul>
            </div>
            {problemsBySide.map(({ side, items }) => (
              <div className="finder-side" key={side.id}>
                {positionMeta && positionMeta.sides.length > 1 && <h2>{side.label}</h2>}
                <ul>
                  {items.map(item => {
                    const count = uniqueGameCount(item.families)
                    return (
                      <li key={item.key}>
                        <button type="button" aria-pressed={item.key === problemKey} onClick={() => chooseProblem(item.key === problemKey ? null : item.key)}>
                          <span>{item.label}</span>
                          <span className="finder-side-count">{count}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <div className="finder-results" id={resultsId}>
            <div className="finder-mobile-problem-bar" aria-label="Switch problem">
              <button
                type="button"
                className="finder-mobile-step"
                aria-label="Previous problem"
                disabled={!prevProblemKey}
                onClick={() => prevProblemKey && chooseProblem(prevProblemKey)}
              >
                ‹
              </button>
              <select
                aria-label="Problem"
                className="finder-mobile-problem-select"
                value={problemKey ?? ALL_PROBLEMS_KEY}
                onChange={event => chooseProblem(event.target.value)}
              >
                <option value={ALL_PROBLEMS_KEY}>All {positionMeta?.label.toLowerCase()} ({engagementGameCount})</option>
                {problemsBySide.map(({ side, items }) => (
                  positionMeta && positionMeta.sides.length > 1 ? (
                    <optgroup key={side.id} label={side.label}>
                      {items.map(item => (
                        <option key={item.key} value={item.key}>
                          {item.label} ({uniqueGameCount(item.families)})
                        </option>
                      ))}
                    </optgroup>
                  ) : (
                    items.map(item => (
                      <option key={item.key} value={item.key}>
                        {item.label} ({uniqueGameCount(item.families)})
                      </option>
                    ))
                  )
                ))}
              </select>
              <button
                type="button"
                className="finder-mobile-step"
                aria-label="Next problem"
                disabled={!nextProblemKey}
                onClick={() => nextProblemKey && chooseProblem(nextProblemKey)}
              >
                ›
              </button>
            </div>

            {isAllProblems ? (() => {
              const filteredProblems = problems
                .map(item => ({
                  problem: item,
                  families: item.families
                    .filter(family => !family.mirror)
                    .flatMap(family => filterFamily(family, matchesPracticeFilters) ?? []),
                }))
                .filter(entry => entry.families.length > 0)
              const totalGames = uniqueGameCount(filteredProblems.flatMap(entry => entry.families))
              const totalFamilies = filteredProblems.reduce((sum, entry) => sum + entry.families.length, 0)
              return <>
                <header className="finder-results-head">
                  <div>
                    <button type="button" className="finder-back" onClick={() => chooseProblem(null)}>Problem map</button>
                    <h2>{activeAlignment !== 'all' ? `${positionMeta?.label} · ${activeAlignment}` : `All ${positionMeta?.label.toLowerCase()}`}</h2>
                    <p>{totalGames} {totalGames === 1 ? 'game' : 'games'} · {totalFamilies} {totalFamilies === 1 ? 'family' : 'families'}</p>
                  </div>
                  {renderViewAndFilterActions()}
                </header>
                {renderActivePracticeChips()}
                {renderPracticeControls()}
                {filteredProblems.length > 0 ? filteredProblems.map(({ problem: item, families }) => {
                  const groupCount = uniqueGameCount(families)
                  return (
                    <section className="finder-thread-group" key={item.key}>
                      <h3 className="finder-thread-heading">
                        <button type="button" onClick={() => chooseProblem(item.key)}>
                          {positionMeta && positionMeta.sides.length > 1 ? `${sideLabel(item.side)} · ${item.label}` : item.label}
                        </button>
                        <span>{groupCount} {groupCount === 1 ? 'game' : 'games'}</span>
                      </h3>
                      {renderFamilySet(families)}
                    </section>
                  )
                }) : (
                  <p className="finder-summary">No games in {positionMeta?.label.toLowerCase()} match those practice filters.</p>
                )}
              </>
            })() : problem && (() => {
              const families = problem.families.flatMap(family => filterFamily(family, matchesPracticeFilters) ?? [])
              const gamesCount = uniqueGameCount(families)
              return <>
                <header className="finder-results-head">
                  <div>
                    <button type="button" className="finder-back" onClick={() => chooseProblem(null)}>All {positionMeta?.label.toLowerCase()} problems</button>
                    <h2>{problem.label}</h2>
                    <p>
                      {positionMeta?.label}
                      {positionMeta && positionMeta.sides.length > 1 && <> · {sideLabel(problem.side)}</>}
                      {activeAlignment !== 'all' && <> · {activeAlignment}</>}
                      {' · '}{gamesCount} {gamesCount === 1 ? 'game' : 'games'}
                      {' · '}{families.length} {families.length === 1 ? 'family' : 'families'}
                    </p>
                  </div>
                  {renderViewAndFilterActions()}
                </header>
                {renderActivePracticeChips()}
                {renderPracticeControls()}
                {problem.families.some(family => family.mirror) && <p className="finder-note">{problem.mirror ? 'These games are' : 'Some of these games are'} written from the other player&apos;s task. Here you play the {sideLabel(problem.side).toLowerCase()}, so that player&apos;s task is listed first.</p>}
                {families.length > 0 ? renderFamilies(families) : (
                  <p className="finder-summary">No games in this problem match those practice filters.</p>
                )}
              </>
            })()}
          </div>
        </div>
      ) : (
        <div className="finder-overview">
          {problemsBySide.length > 0 ? (
            <div className={problemsBySide.length > 1 ? 'finder-overview-columns' : 'finder-overview-single'}>
              {problemsBySide.map(({ side, items }) => (
                <section key={side.id}>
                  {positionMeta && positionMeta.sides.length > 1 && <h2>{side.label}</h2>}
                  <div className={problemsBySide.length === 1 ? 'finder-overview-grid' : undefined}>
                    {items.map(item => {
                      const count = uniqueGameCount(item.families)
                      return (
                        <button type="button" className="finder-overview-row" key={item.key} onClick={() => chooseProblem(item.key)}>
                          <strong className="finder-overview-title">
                            <span>{item.label}</span>
                            <span className="finder-overview-count">{count} {count === 1 ? 'game' : 'games'}</span>
                          </strong>
                          <span className="finder-overview-preview">{item.families.slice(0, 4).map(family => family.title).join(' · ')}{item.families.length > 4 && ` · +${item.families.length - 4} more`}</span>
                        </button>
                      )
                    })}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <p className="finder-summary">No {positionMeta?.label.toLowerCase()} games match these filters.</p>
          )}
        </div>
      )}
    </section>
  )
}
