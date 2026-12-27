import { useEffect, useMemo, useRef, useState } from 'react'
import {
  COMMON_THREADS, EMPTY_FINDER_INDEX, FINDER_POSITIONS, GAME_SCOPES, ROUND_SHAPES,
  buildFinderIndex, buildSimplifiedIndex, filterFamily, hasDefaultGame, levelRank, mainStart, playerGoal, simplifiedSeriesAsFamily,
  type CommonThreadId, type FinderFamily, type FinderIndex, type FinderPositionId,
  type FinderProblem, type FinderSide, type FinderVersion, type GameScope, type RoundShape,
  type SimplifiedEntry, type SimplifiedGameEntry, type SimplifiedIndex, type SimplifiedSection, type SimplifiedSeriesEntry,
} from './finderIndex'
import { listenForFinderKeys } from './finderKeyboard'
import type { SeriesPlaces } from './seriesPlaces'
import { REVIEW_LABEL, type Game } from './types'
import { getWinType, winSentence } from './winType'
import { usePositionNames } from './AshiNames'
import { withPositionNames } from './positionNames'

const STORAGE_KEY = 'okojitsu:finder'
const SHOW_COMMON_THREAD_MODE = false
/** Off here: Simplified already lists every game in this library, so a second view would only repeat it. */
const SHOW_ECONAUT: boolean = false
const SHAPE_SHORT: Record<RoundShape, string> = { 'cont-term': 'Cont/Term', terminal: 'Terminal', 'cont-cont': 'Cont/Cont' }
const SCOPE_SHORT: Record<GameScope, string> = { general: 'General', narrow: 'Narrow', expanded: 'Expanded', 'self-scaled': 'Scaled' }

type FinderDepth = 'simplified' | 'econaut'
type FinderMode = 'engagement' | 'thread'
type EconautView = 'cards' | 'list'
type Saved = {
  depth?: FinderDepth | 'advanced' | 'savant'
  econautView?: EconautView
}
/** Where the coach is. Kept for the browser session only, so a new visit starts on the category cards. */
type Place = {
  position: FinderPositionId | null
  problem: string | null
  simpleSide: FinderSide | null
}

function readSaved(storageKey: string | null): Place & { depth: FinderDepth; econautView: EconautView } {
  const saved = {
    depth: 'simplified' as FinderDepth,
    econautView: 'cards' as EconautView,
    position: null as FinderPositionId | null,
    problem: null as string | null,
    simpleSide: null as FinderSide | null,
  }
  if (!storageKey) return saved
  try {
    const kept = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null') as Saved | null
    if (SHOW_ECONAUT && (kept?.depth === 'econaut' || kept?.depth === 'advanced' || kept?.depth === 'savant')) saved.depth = 'econaut'
    if (kept?.econautView === 'list') saved.econautView = 'list'
  } catch { /* storage unavailable */ }
  try {
    const place = JSON.parse(window.sessionStorage.getItem(storageKey) ?? 'null') as Place | null
    const meta = FINDER_POSITIONS.find(item => item.id === place?.position)
    if (place && meta) {
      saved.position = meta.id
      saved.problem = place.problem ?? null
      saved.simpleSide = meta.sides.some(side => side.id === place.simpleSide) ? place.simpleSide : null
    }
  } catch { /* storage unavailable */ }
  return saved
}

function writeSaved(storageKey: string | null, saved: Saved, place: Place) {
  if (!storageKey) return
  try { window.localStorage.setItem(storageKey, JSON.stringify(saved)) } catch { /* storage unavailable */ }
  try { window.sessionStorage.setItem(storageKey, JSON.stringify(place)) } catch { /* storage unavailable */ }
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

const symmetricGoal = /^same(?:\s+(?:as|task|objective|goal|rules?)|\s*[-—:])/i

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

function playerGoalRows(game: Game, side: FinderSide): { label: string; text: string; win: { label: string; text: string } | null }[] {
  const rows = playersFor(game, side)
    .slice(0, 2)
    .map(player => {
      const text = playerGoal(player)
      const type = getWinType(game, game.players.indexOf(player))
      return { label: roleShort(player.role), text, win: type && text === player.winCondition.trim() ? winSentence(type, text) : null }
    })
    .filter(row => Boolean(row.text))
  if (rows.length === 2) {
    const first = rows[0].text.trim()
    const second = rows[1].text.trim()
    if (symmetricGoal.test(second) || first.toLowerCase() === second.toLowerCase()) {
      return [{ ...rows[0], label: 'Both' }]
    }
    if (symmetricGoal.test(first)) {
      return [{ ...rows[1], label: 'Both' }]
    }
  }
  return rows
}

/** " (easier and harder)", " (harder)", " (easier)" or nothing, from the levels around the default game. */
function spread(family: FinderFamily, pick: Game) {
  const rank = levelRank(pick.level)
  const easier = family.versions.some(version => levelRank(version.game.level) < rank)
  const harder = family.versions.some(version => levelRank(version.game.level) > rank)
  return easier && harder ? ' (easier and harder)' : harder ? ' (harder)' : easier ? ' (easier)' : ''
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
      for (const step of entry.steps) if (!step.removed) ids.add(step.game.id)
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
    versions: [{ game, starts: [], roundShape: 'terminal', scope: 'general' }],
    representative: game.id,
    cohesion: 1,
  }
}

function filterSimplifiedEntry(entry: SimplifiedEntry, matchingIds: ReadonlySet<string>): SimplifiedEntry | null {
  if (entry.kind === 'game') {
    return matchingIds.has(entry.game.id) ? entry : null
  }
  const steps = entry.steps.filter(step => !step.removed && matchingIds.has(step.game.id))
  if (!steps.length) return null
  // Removed games show in the whole series, but are never a search hit of their own.
  return entry.steps.every(step => step.removed || matchingIds.has(step.game.id)) ? entry : { ...entry, steps }
}

const EMPTY_PROBLEMS = new Map<FinderPositionId, FinderProblem[]>()
const EMPTY_THREADS = new Map<CommonThreadId, { engagement: typeof FINDER_POSITIONS[number]; families: FinderFamily[] }[]>()
const EMPTY_SIMPLIFIED_SECTIONS = new Map<FinderPositionId, SimplifiedSection[]>()
const EMPTY_SIMPLIFIED_THREADS = new Map<CommonThreadId, { engagement: typeof FINDER_POSITIONS[number]; items: { side: FinderSide; entry: SimplifiedEntry }[] }[]>()

/** One subcategory in the stack. It fades in the first time it comes on screen. */
function Subcategory({ id, className, children }: { id: string; className: string; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      element.dataset.seen = ''
      observer.disconnect()
    }, { rootMargin: '0px 0px -120px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return <section ref={ref} className={`finder-subcategory ${className}`} data-subcategory={id}>{children}</section>
}

/** Which subcategory of the stack is being read, and a way to scroll to another one. */
function useCurrentSubcategory(containerId: string, keys: readonly string[]) {
  const [current, setCurrent] = useState<string | null>(null)
  // Set while a jump is scrolling, so the chosen subcategory stays marked even if the page ends before it reaches the top.
  const jump = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdJump = () => {
    if (jump.current) clearTimeout(jump.current)
    jump.current = setTimeout(() => { jump.current = null }, 250)
  }

  const signature = keys.join('\n')
  useEffect(() => {
    if (!signature) return
    let frame = 0
    const read = () => {
      frame = 0
      if (jump.current) return
      const sections = [...document.querySelectorAll<HTMLElement>(`#${containerId} [data-subcategory]`)]
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      const reached = atEnd ? sections : sections.filter(section => section.getBoundingClientRect().top <= window.innerHeight * 0.4)
      setCurrent((reached[reached.length - 1] ?? sections[0])?.dataset.subcategory ?? null)
    }
    const onScroll = () => {
      if (jump.current) holdJump()
      else frame ||= window.requestAnimationFrame(read)
    }
    read()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.cancelAnimationFrame(frame)
    }
  }, [containerId, signature])

  const jumpTo = (key: string) => {
    setCurrent(key)
    holdJump()
    window.requestAnimationFrame(() => {
      const target = [...document.querySelectorAll<HTMLElement>(`#${containerId} [data-subcategory]`)].find(section => section.dataset.subcategory === key)
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      target?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
    })
  }
  return { current: current !== null && keys.includes(current) ? current : keys[0] ?? null, jumpTo }
}

export default function GameFinder({ index: providedIndex, simplifiedIndex: providedSimplified, reviewIds, savantIndex: providedSavant, activeGames, savantGames, matchingIds, savantMatchingIds: providedSavantMatchingIds, searching, usageCounts, seriesPlaces, onOpen, onOpenSeries, onAdd, addedIds, onEnsureFullCatalogue, headerTitle, headerActions, headerSearch, headerDrawers, storageKey = STORAGE_KEY, resultsId = 'finder-results' }: {
  index?: FinderIndex
  simplifiedIndex?: SimplifiedIndex
  /** Games from Eirik's collection that the coaches have not yet decided to keep. */
  reviewIds?: ReadonlySet<string>
  savantIndex?: FinderIndex
  activeGames?: readonly Game[]
  savantGames?: readonly Game[]
  matchingIds: ReadonlySet<string>
  savantMatchingIds?: ReadonlySet<string>
  searching: boolean
  usageCounts: Readonly<Record<string, number>>
  onOpen: (game: Game, family: FinderFamily, trigger: HTMLElement) => void
  /** Series an admin moved to another subcategory. */
  seriesPlaces?: SeriesPlaces
  /** Opens the overview of a numbered series. */
  onOpenSeries?: (seriesId: string, trigger: HTMLElement) => void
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
  const names = usePositionNames()
  const [saved] = useState(() => readSaved(storageKey))
  const [depth, setDepth] = useState<FinderDepth>(saved.depth)
  const [mode, setMode] = useState<FinderMode>('engagement')
  const [position, setPosition] = useState<FinderPositionId | null>(saved.position)
  const [problemKey, setProblemKey] = useState<string | null>(saved.problem)
  const [threadId, setThreadId] = useState<CommonThreadId | null>(null)
  const [simpleSide, setSimpleSide] = useState<FinderSide | null>(saved.simpleSide)
  const [econautView, setEconautView] = useState<EconautView>(saved.econautView)
  const [alignment, setAlignment] = useState('all')
  const [subfocus, setSubfocus] = useState('all')
  const [roundShape, setRoundShape] = useState<RoundShape | 'all'>('all')
  const [scope, setScope] = useState<GameScope | 'all'>('all')
  const [start, setStart] = useState('all')
  const [distinctOnly, setDistinctOnly] = useState(false)
  const [practiceFiltersOpen, setPracticeFiltersOpen] = useState(false)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => listenForFinderKeys(), [])

  const needsEconautIndex = depth === 'econaut' || searching
  useEffect(() => {
    if (needsEconautIndex) onEnsureFullCatalogue?.()
  }, [needsEconautIndex, onEnsureFullCatalogue])

  const econautPoolGames = savantGames ?? activeGames
  const econautIndex = useMemo(() => {
    if (providedSavant && (!providedIndex || providedSavant.families.length >= providedIndex.families.length)) {
      return providedSavant
    }
    if (providedIndex) return providedIndex
    if (needsEconautIndex && econautPoolGames) return buildFinderIndex(econautPoolGames, seriesPlaces)
    return EMPTY_FINDER_INDEX
  }, [providedSavant, providedIndex, needsEconautIndex, econautPoolGames, seriesPlaces])

  const fallbackSimplified = useMemo(() => {
    if (providedSimplified) return providedSimplified
    if (activeGames) return buildSimplifiedIndex(activeGames, providedIndex ?? null, usageCounts, undefined, econautPoolGames, econautIndex, [], seriesPlaces)
    const unique = new Map<string, Game>()
    for (const family of econautIndex.families) for (const version of family.versions) unique.set(version.game.id, version.game)
    return buildSimplifiedIndex([...unique.values()], econautIndex, usageCounts, undefined, undefined, undefined, [], seriesPlaces)
  }, [providedSimplified, activeGames, providedIndex, econautPoolGames, econautIndex, usageCounts, seriesPlaces])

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

  useEffect(
    () => writeSaved(storageKey, { depth, econautView }, { position, problem: problemKey, simpleSide }),
    [storageKey, depth, econautView, position, problemKey, simpleSide],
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
        const items = section.items.flatMap(entry => filterSimplifiedEntry(entry, simplifiedMatchingIds) ?? [])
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
          const kept = filterSimplifiedEntry(item.entry, simplifiedMatchingIds)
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

  const problem = problemKey ? problems.find(item => item.key === problemKey) ?? null : null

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

  const filteredSideSections = useMemo(() => (
    depth === 'simplified' && mode === 'engagement'
      ? sideSimpleSections
          .map(section => ({
            ...section,
            items: section.items.flatMap(entry => filterSimplifiedEntry(entry, simplifiedMatchingIds) ?? []),
          }))
          .filter(section => section.items.length > 0)
      : []
  ), [depth, mode, sideSimpleSections, simplifiedMatchingIds])

  // Econaut practice controls (scoped to active problem, all problems in engagement, or active thread).
  const activePool: FinderFamily[] = mode === 'thread'
    ? threadGroups.flatMap(group => group.families)
    : problem?.families ?? problems.flatMap(item => item.families)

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
  /** A new category, side or single subcategory starts at its first game, also when the page was scrolled down. */
  const startAtTop = () => window.requestAnimationFrame(() => {
    const finder = document.getElementById(resultsId)?.closest('.finder')
    if (finder && finder.getBoundingClientRect().top < 120) finder.scrollIntoView({ block: 'start' })
  })
  const choosePosition = (id: FinderPositionId | null) => {
    setMode('engagement')
    setPosition(id)
    setProblemKey(null)
    setSimpleSide(id ? FINDER_POSITIONS.find(item => item.id === id)?.sides[0]?.id ?? null : null)
    resetAllLocalFilters()
    startAtTop()
  }
  const chooseSimpleSide = (side: FinderSide) => {
    setSimpleSide(side)
    startAtTop()
  }
  const jumpToSimplified = (id: FinderPositionId, side: FinderSide, sectionId: string) => {
    setMode('engagement')
    setPosition(id)
    setProblemKey(null)
    setSimpleSide(side)
    resetAllLocalFilters()
    jumpTo(sectionId)
  }
  const jumpToEconautProblem = (id: FinderPositionId, key: string) => {
    setMode('engagement')
    setPosition(id)
    setProblemKey(null)
    setSimpleSide(FINDER_POSITIONS.find(item => item.id === id)?.sides[0]?.id ?? null)
    resetAllLocalFilters()
    jumpTo(key)
  }
  /** Shows one subcategory alone, with its own Focus and Start filters. Alignment and view density stay. */
  const showOnlyProblem = (key: string) => {
    setProblemKey(key)
    resetProblemFilters()
    startAtTop()
  }
  const goToProblem = (key: string) => {
    if (problem) {
      setProblemKey(null)
      resetProblemFilters()
    }
    jumpTo(key)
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
        className="finder-add-btn"
        disabled={added}
        aria-label={added ? `${game.title} is in this session` : `Add ${game.title}`}
        title={added ? 'In this session' : 'Add to session'}
        onClick={() => onAdd(game)}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={added ? 'M3 8.5 6.5 12 13 4.5' : 'M8 2.5v11M2.5 8h11'} />
        </svg>
      </button>
    )
  }

  // ---- Simplified entry renderers ----
  const openSimplifiedGame = (entry: SimplifiedGameEntry, positionId: FinderPositionId, side: FinderSide, sectionLabel: string, trigger: HTMLElement) => {
    let openFamily = entry.advancedFamily
    if (!openFamily && econautPoolGames) {
      const idx = providedIndex ?? buildFinderIndex(econautPoolGames, seriesPlaces)
      openFamily = idx.families.find(f => f.position === positionId && f.versions.some(v => v.game.id === entry.game.id))
        ?? idx.families.find(f => f.versions.some(v => v.game.id === entry.game.id))
        ?? null
    }
    onOpen(entry.game, openFamily ?? singleGameFamily(entry.game, positionId, side, sectionLabel, entry.thread), trigger)
  }

  const renderSimplifiedGame = (entry: SimplifiedGameEntry, positionId: FinderPositionId, side: FinderSide, sectionLabel: string) => {
    const { game } = entry
    const shown = withPositionNames(game, names)
    const goalRows = playerGoalRows(shown, side)
    const inReview = Boolean(entry.promotedToSimplified && reviewIds?.has(game.id))
    const hasCardMeta = Boolean(entry.promotedToSimplified && !inReview)

    return (
      <article className="finder-card" key={entry.key}>
        <header className="finder-card-head">
          <button type="button" className="finder-card-open" aria-label={inReview ? `${game.title}. ${REVIEW_LABEL}` : game.title} onClick={event => openSimplifiedGame(entry, positionId, side, sectionLabel, event.currentTarget)}>
            <span className="finder-card-title">{game.title}{inReview && <> <span className="review-tag" title={REVIEW_LABEL}>E</span></>}</span>
            {hasCardMeta && (
              <span className="finder-card-meta">
                {entry.promotedToSimplified && !inReview && <span>From Econaut</span>}
              </span>
            )}
          </button>
          {renderAddButton(game)}
        </header>
        <dl className="finder-card-rules">
          {shown.startingPosition && <div className="finder-rule-start"><dt>Start</dt><dd>{shown.startingPosition}</dd></div>}
          {goalRows.map((row, rowIndex) => (
            <div key={rowIndex}><dt>{row.label}</dt><dd>{row.win && <span className="win-type">{row.win.label} </span>}{row.win?.text ?? row.text}</dd></div>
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
          <h4>{onOpenSeries ? <button type="button" className="finder-series-open" onClick={event => onOpenSeries(series.id, event.currentTarget)}>{series.label}</button> : series.label}</h4>
        </header>
        <ol className="finder-series-steps">
          {series.steps.map(step => (
            <li key={step.game.id} className={step.removed ? 'finder-series-step is-removed' : 'finder-series-step'} title={step.removed ? 'Only shown in this series' : undefined}>
              <button type="button" className="finder-step-open" aria-label={step.game.title} onClick={event => onOpen(step.game, seriesFamily, event.currentTarget)}>
                <span className="finder-step-num" aria-hidden="true">{step.stepNumber}</span>
                <span className="finder-step-title">{step.game.title}</span>
              </button>
              {renderAddButton(step.game)}
            </li>
          ))}
        </ol>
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
            <span className="finder-ladder-title">{version.game.title}</span>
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

  const renderListFamily = (family: FinderFamily) => (
    <section className="finder-list-family" key={family.key}>
      <header className="finder-list-family-head">
        <h4>{family.title}</h4>
      </header>
      {renderVersions(family)}
    </section>
  )

  const renderFamily = (family: FinderFamily) => {
    const choice = family.versions.length > 1 && !hasDefaultGame(family)
    const pickVersion = family.versions.find(version => version.game.id === family.representative) ?? family.versions[0]
    const pick = pickVersion.game
    const open = expanded.has(family.key)
    const otherVersions = family.versions.filter(version => version.game.id !== pick.id)
    const others = otherVersions.length
    const hiddenDistinctCount = otherVersions.filter(version => version.savantExtra).length
    const pickButton = (
      <button type="button" className="finder-pick" onClick={event => onOpen(pick, family, event.currentTarget)}>
        <span className="finder-pick-title">{pick.title}</span>
        {others > 0 && <span className="finder-default">Default game</span>}
        <PracticeTags version={pickVersion} />
      </button>
    )
    return (
      <article className="finder-family" key={family.key}>
        <header className="finder-family-head">
          <h3>{family.title}</h3>
        </header>
        {choice ? renderVersions(family) : <>
          {onAdd ? <div className="finder-pick-row">{pickButton}{renderAddButton(pick)}</div> : pickButton}
          <dl className="finder-rules">
            {pick.startingPosition && <div className="finder-rule-start"><dt>Start</dt><dd>{withPositionNames(pick, names).startingPosition}</dd></div>}
            {playerGoalRows(withPositionNames(pick, names), family.side).map((row, rowIndex) => (
              <div key={rowIndex}><dt>{row.label}</dt><dd>{row.win && <span className="win-type">{row.win.label} </span>}{row.win?.text ?? row.text}</dd></div>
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
          <h3>{grouped.length ? 'More single games' : 'Single games'}</h3>
          {singles.map(family => <div key={family.key}>{renderVersions(family)}</div>)}
        </section>
      )}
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
  // Every subcategory of the category under each other, in the order of the rail.
  const stackedProblems = depth === 'econaut' && !problem
    ? problemsBySide.flatMap(group => group.items).flatMap(item => {
        const families = item.families.flatMap(family => filterFamily(family, matchesPracticeFilters) ?? [])
        return families.length ? [{ problem: item, families }] : []
      })
    : []
  const stackKeys = mode !== 'engagement' || !position ? []
    : depth === 'simplified' ? filteredSideSections.map(section => section.id)
    : stackedProblems.map(item => item.problem.key)
  const { current: currentSubcategory, jumpTo } = useCurrentSubcategory(resultsId, stackKeys)

  const hasGames = (id: FinderPositionId) => depth === 'simplified'
    ? (visibleSimplifiedSections.get(id) ?? []).length > 0
    : (visibleProblems.get(id) ?? []).length > 0
  const hasThreadGames = (id: CommonThreadId) => depth === 'simplified'
    ? (visibleSimplifiedThreads.get(id) ?? []).length > 0
    : (visibleThreads.get(id) ?? []).length > 0

  const hasUnifiedHeader = Boolean(headerTitle || headerActions || headerSearch)

  const econautExit = depth === 'econaut' ? (
    <button type="button" className="finder-econaut-exit" onClick={() => chooseDepth('simplified')}>
      Econaut · Back to Simplified
    </button>
  ) : null

  const renderDepthFooter = () => SHOW_ECONAUT && (
    <footer className="finder-depth-footer">
      {depth === 'simplified' ? (
        <button type="button" className="finder-depth-link" onClick={() => chooseDepth('econaut')}>
          Full archive (Econaut)
        </button>
      ) : (
        <button type="button" className="finder-depth-link" onClick={() => chooseDepth('simplified')}>
          ← Back to Simplified
        </button>
      )}
    </footer>
  )

  // Single 3-column sticky header when engagement tabs are shown; 2-column title + search on landing.
  const renderLibraryTopChrome = (centerTabs?: React.ReactNode) => (
    <div className="finder-top-chrome">
      <div className={centerTabs ? 'atlas-head-bar has-tabs' : 'atlas-head-bar'}>
        <div className="atlas-head-lead">
          {headerTitle && <header className="atlas-hero">{headerTitle}</header>}
          {econautExit}
        </div>
        {centerTabs}
        {(headerSearch || headerActions) && (
          <div className="atlas-head-controls">
            {headerSearch && <div className="atlas-toolbar-actions">{headerSearch}</div>}
            {headerActions && <div className="atlas-head-actions">{headerActions}</div>}
          </div>
        )}
      </div>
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

  // Unified sticky command chrome in Library; compact merged header bar in Class Builder.
  const renderUnifiedHeader = (showEngagementTabs: boolean) => {
    const engagementTabs = showEngagementTabs ? (
      <nav className="finder-tabs" aria-label="Engagement">
        {FINDER_POSITIONS.map(item => (
          <button key={item.id} type="button" aria-pressed={item.id === position} disabled={!hasGames(item.id)} onClick={() => choosePosition(item.id)}>
            {item.label}
          </button>
        ))}
      </nav>
    ) : undefined

    if (hasUnifiedHeader) {
      return (
        <div className="finder-sticky-chrome">
          {renderLibraryTopChrome(engagementTabs)}
        </div>
      )
    }

    if (showEngagementTabs) {
      return (
        <div className="finder-header-bar">
          {engagementTabs}
          {econautExit}
          {SHOW_COMMON_THREAD_MODE && threadToggle}
        </div>
      )
    }

    if (!econautExit && !SHOW_COMMON_THREAD_MODE) return null

    return (
      <div className="finder-landing-bar">
        {econautExit}
        {SHOW_COMMON_THREAD_MODE && threadToggle}
      </div>
    )
  }

  // Count additional matching games in Econaut for the Simplified search spillover prompt.
  const extraEconautMatches = useMemo(() => {
    if (!SHOW_ECONAUT || !searching || depth !== 'simplified') return 0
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
  const renderEconautContextBar = () => {
    const showAlignments = engagementAlignmentOptions.length > 1
    if (!showAlignments && (problem || !problems.length)) return null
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
            {engagementAlignmentOptions.map(([label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={activeAlignment === label}
                onClick={() => { setAlignment(activeAlignment === label ? 'all' : label); setStart('all') }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {!problem && problems.length > 0 && renderViewAndFilterActions()}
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
          items: section.items,
        }))
        .filter(entry => entry.items.length))
      const total = countSimplifiedGames(hits.flatMap(hit => hit.items))
      return (
        <section className="finder" aria-label="Find a game">
          {renderUnifiedHeader(false)}
          <div className="finder-search-bar">
            <p className="finder-summary">
              {total ? `${total} ${total === 1 ? 'game matches' : 'games match'} in Simplified.` : 'No games match in Simplified.'}
            </p>
            {extraEconautMatches > 0 && (
              <div className="finder-search-actions">
                <button type="button" className="finder-search-spillover" onClick={() => chooseDepth('econaut')}>
                  Show {extraEconautMatches} more in Econaut →
                </button>
              </div>
            )}
          </div>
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
          {renderDepthFooter()}
        </section>
      )
    }

    const hits = FINDER_POSITIONS.flatMap(item => (visibleProblems.get(item.id) ?? [])
      .map(entry => ({ position: item, problem: entry, families: entry.families }))
      .filter(entry => entry.families.length))
    const hitIds = new Set<string>()
    for (const { families } of hits) {
      for (const family of families) for (const { game } of family.versions) hitIds.add(game.id)
    }
    const total = hitIds.size
    return (
      <section className="finder" aria-label="Find a game">
        {renderUnifiedHeader(false)}
        <div className="finder-search-bar">
          <p className="finder-summary">
            {total
              ? `${total} ${total === 1 ? 'game matches' : 'games match'} the search.`
              : 'No games match the search.'}
          </p>
        </div>
        {hits.map(hit => (
          <section className="finder-hit" key={`${hit.position.id}|${hit.problem.key}`}>
            <h2 className="finder-hit-head">
              <button type="button" onClick={() => jumpToEconautProblem(hit.position.id, hit.problem.key)}>{hit.position.label}</button>
              <span aria-hidden="true">›</span> {hit.problem.label}
            </h2>
            {renderFamilySet(hit.families, true)}
          </section>
        ))}
        {renderDepthFooter()}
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
              {COMMON_THREADS.map(item => (
                <button key={item.id} type="button" className="finder-position" disabled={!hasThreadGames(item.id)} onClick={() => chooseThread(item.id)}>
                  <span className="finder-position-head">
                    <strong>{item.label}</strong>
                  </span>
                </button>
              ))}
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
              <div className="finder-header-bar">
                <nav className="finder-tabs" aria-label="Common thread">
                  <button type="button" className="finder-tab-home" onClick={() => chooseThread(null)}>← Threads</button>
                  {COMMON_THREADS.map(item => (
                    <button key={item.id} type="button" aria-pressed={item.id === threadId} disabled={!hasThreadGames(item.id)} onClick={() => chooseThread(item.id)}>{item.label}</button>
                  ))}
                </nav>
                {econautExit}
                {SHOW_COMMON_THREAD_MODE && threadToggle}
              </div>
            )}
            <div className="finder-results finder-thread-results" id={resultsId}>
              {depth === 'simplified' ? (
                <>
                  <header className="finder-results-head">
                    <div>
                      <h2>{threadMeta?.label}</h2>
                    </div>
                  </header>
                  {simpleThreadGroups.length > 0 ? simpleThreadGroups.map(group => (
                    <section className="finder-thread-group" key={group.engagement.id}>
                      <h3 className="finder-thread-heading">
                        <button type="button" onClick={() => choosePosition(group.engagement.id)}>{group.engagement.label}</button>
                      </h3>
                      {renderSimplifiedItems(group.items.map(({ entry }) => entry), group.engagement.id, group.items[0]?.side ?? 'any', threadMeta?.label ?? group.engagement.label)}
                    </section>
                  )) : (
                    <p className="finder-summary">No simplified games in this thread match the current filters.</p>
                  )}
                </>
              ) : (() => {
                const filteredGroups = threadGroups.map(group => ({
                  engagement: group.engagement,
                  families: group.families.flatMap(family => filterFamily(family, matchesPracticeFilters) ?? []),
                })).filter(group => group.families.length > 0)
                return <>
                  <header className="finder-results-head">
                    <div>
                      <h2>{threadMeta?.label}</h2>
                    </div>
                    {renderViewAndFilterActions()}
                  </header>
                  {renderActivePracticeChips()}
                  {renderPracticeControls()}
                  {filteredGroups.length > 0 ? filteredGroups.map(group => (
                    <section className="finder-thread-group" key={group.engagement.id}>
                      <h3 className="finder-thread-heading">
                        <button type="button" onClick={() => choosePosition(group.engagement.id)}>{group.engagement.label}</button>
                      </h3>
                      {renderFamilySet(group.families)}
                    </section>
                  )) : (
                    <p className="finder-summary">No games in this thread match those practice filters.</p>
                  )}
                </>
              })()}
            </div>
          </>
        )}
        {renderDepthFooter()}
      </section>
    )
  }

  // ---- Engagement lens: Landing ----
  if (!position) {
    return (
      <section className="finder" aria-label="Find a game">
        {renderUnifiedHeader(false)}
        <div className="finder-positions finder-engagements">
          {FINDER_POSITIONS.map(item => (
            <div key={item.id} className="finder-position-card">
              <button type="button" className="finder-position" disabled={!hasGames(item.id)} onClick={() => choosePosition(item.id)}>
                <span className="finder-position-head">
                  <strong>{item.label}</strong>
                </span>
              </button>
            </div>
          ))}
        </div>
        {renderDepthFooter()}
      </section>
    )
  }

  // ---- Engagement lens: Simplified workspace split (horizontal engagements + left focus rail) ----
  if (depth === 'simplified') {
    const showRail = availableSimpleSides.length > 1 || filteredSideSections.length > 1

    return (
      <section className="finder" aria-label="Find a game">
        {renderUnifiedHeader(true)}

        <div className={showRail ? 'finder-simple-body' : 'finder-simple-body finder-simple-body-single'}>
          {showRail && (
            <aside className="finder-simple-rail" aria-label={`${positionMeta?.label ?? ''} focus navigation`}>
              {positionMeta && availableSimpleSides.length > 1 && (
                <div className="finder-simple-sides" role="group" aria-label="Player side">
                  {availableSimpleSides.map(side => (
                    <button
                      key={side.id}
                      type="button"
                      aria-pressed={activeSimpleSide === side.id}
                      onClick={() => chooseSimpleSide(side.id)}
                    >
                      {side.label}
                    </button>
                  ))}
                </div>
              )}

              {filteredSideSections.length > 1 && (
                <nav className="finder-section-links" aria-label="Focus sections">
                  {filteredSideSections.map(section => (
                    <button
                      key={section.id}
                      type="button"
                      data-rail-section={section.id}
                      aria-pressed={currentSubcategory === section.id}
                      onClick={() => jumpTo(section.id)}
                    >
                      <span>{section.label}</span>
                    </button>
                  ))}
                </nav>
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
                        onClick={() => chooseSimpleSide(side.id)}
                      >
                        {side.label}
                      </button>
                    ))}
                  </div>
                )}
                {filteredSideSections.length > 1 && (
                  <div className="finder-mobile-focus-row">
                    <select
                      aria-label="Focus section"
                      className="finder-mobile-problem-select"
                      value={currentSubcategory ?? undefined}
                      onChange={event => jumpTo(event.target.value)}
                    >
                      {filteredSideSections.map(section => (
                        <option key={section.id} value={section.id}>
                          {section.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {filteredSideSections.length > 0 ? filteredSideSections.map(section => (
              <Subcategory className="finder-simple-section" key={section.id} id={section.id}>
                <header className="finder-simple-section-head">
                  <div className="finder-simple-section-copy">
                    <h3>{section.label}</h3>
                  </div>
                </header>
                {renderSimplifiedItems(section.items, position, section.side, section.label)}
              </Subcategory>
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
        {renderDepthFooter()}
      </section>
    )
  }

  // ---- Engagement lens: Econaut (stacked subcategories, sticky rail / mobile picker, Cards/List & practice filters) ----
  const markedProblemKey = problem?.key ?? currentSubcategory
  const stepKeys = problem ? problemsBySide.flatMap(group => group.items.map(item => item.key)) : stackKeys
  const markedIndex = markedProblemKey ? stepKeys.indexOf(markedProblemKey) : -1
  const previousProblemKey = markedIndex > 0 ? stepKeys[markedIndex - 1] : null
  const nextProblemKey = markedIndex >= 0 ? stepKeys[markedIndex + 1] ?? null : null
  /** The practice filters can leave a subcategory without games; there is nothing to scroll to then. */
  const isEmptyProblem = (key: string) => !problem && !stackKeys.includes(key)

  return (
    <section className="finder" aria-label="Find a game">
      {renderUnifiedHeader(true)}
      {renderEconautContextBar()}
      <div className="finder-body">
        <nav className="finder-problems" aria-label={`${positionMeta?.label} problems`}>
          {problemsBySide.map(({ side, items }) => (
            <div className="finder-side" key={side.id}>
              {positionMeta && positionMeta.sides.length > 1 && <h2>{side.label}</h2>}
              <ul>
                {items.map(item => (
                  <li key={item.key}>
                    <button type="button" data-rail-section={item.key} aria-pressed={item.key === markedProblemKey} disabled={isEmptyProblem(item.key)} onClick={() => goToProblem(item.key)}>
                      <span>{item.label}</span>
                    </button>
                  </li>
                ))}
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
              disabled={!previousProblemKey}
              onClick={() => previousProblemKey && goToProblem(previousProblemKey)}
            >
              ‹
            </button>
            <select
              aria-label="Problem"
              className="finder-mobile-problem-select"
              value={markedProblemKey ?? undefined}
              onChange={event => goToProblem(event.target.value)}
            >
              {problemsBySide.map(({ side, items }) => (
                positionMeta && positionMeta.sides.length > 1 ? (
                  <optgroup key={side.id} label={side.label}>
                    {items.map(item => (
                      <option key={item.key} value={item.key} disabled={isEmptyProblem(item.key)}>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                ) : (
                  items.map(item => (
                    <option key={item.key} value={item.key} disabled={isEmptyProblem(item.key)}>
                      {item.label}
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
              onClick={() => nextProblemKey && goToProblem(nextProblemKey)}
            >
              ›
            </button>
          </div>

          {!problem ? <>
            {renderActivePracticeChips()}
            {renderPracticeControls()}
            {stackedProblems.length > 0 ? stackedProblems.map(({ problem: item, families }) => (
              <Subcategory className="finder-simple-section" key={`${position}|${item.key}`} id={item.key}>
                <header className="finder-simple-section-head">
                  <div className="finder-simple-section-copy">
                    <h3>
                      <button type="button" title="Show only this subcategory" onClick={() => showOnlyProblem(item.key)}>
                        {positionMeta && positionMeta.sides.length > 1 ? `${sideLabel(item.side)} · ${item.label}` : item.label}
                      </button>
                    </h3>
                  </div>
                </header>
                {renderFamilySet(families)}
              </Subcategory>
            )) : (
              <p className="finder-summary">No {positionMeta?.label.toLowerCase()} games match these filters.</p>
            )}
          </> : (() => {
            const families = problem.families.flatMap(family => filterFamily(family, matchesPracticeFilters) ?? [])
            return <>
              <header className="finder-results-head">
                <div>
                  <button type="button" className="finder-back" onClick={() => goToProblem(problem.key)}>All {positionMeta?.label.toLowerCase()}</button>
                  <h2>{problem.label}</h2>
                  <p>
                    {positionMeta?.label}
                    {positionMeta && positionMeta.sides.length > 1 && <> · {sideLabel(problem.side)}</>}
                    {activeAlignment !== 'all' && <> · {activeAlignment}</>}
                  </p>
                </div>
                {renderViewAndFilterActions()}
              </header>
              {renderActivePracticeChips()}
              {renderPracticeControls()}
              {families.length > 0 ? renderFamilySet(families) : (
                <p className="finder-summary">No games in this problem match those practice filters.</p>
              )}
            </>
          })()}
        </div>
      </div>
      {renderDepthFooter()}
    </section>
  )
}
