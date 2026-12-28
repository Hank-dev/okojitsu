import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FINDER_POSITIONS, playerGoal, simplifiedSeriesAsFamily,
  type FinderFamily, type FinderPositionId, type FinderSide,
  type SimplifiedEntry, type SimplifiedGameEntry, type SimplifiedIndex, type SimplifiedSection, type SimplifiedSeriesEntry,
} from './finderIndex'
import { listenForFinderKeys } from './finderKeyboard'
import { splitGroup } from './gameGroups'
import type { Game } from './types'
import { getWinType, winSentence } from './winType'
import { usePositionNames } from './AshiNames'
import { withPositionNames } from './positionNames'

/** Where the coach is. Kept for the browser session only, so a new visit starts on the category cards. */
type Place = { position: FinderPositionId | null; side: FinderSide | null }

function readPlace(storageKey: string): Place {
  try {
    const place = JSON.parse(window.sessionStorage.getItem(storageKey) ?? 'null') as Place | null
    if (FINDER_POSITIONS.some(item => item.id === place?.position)) return place!
  } catch { /* storage unavailable */ }
  return { position: null, side: null }
}

function writePlace(storageKey: string, place: Place) {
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

function filterSimplifiedEntry(entry: SimplifiedEntry, matchingIds: ReadonlySet<string>): SimplifiedEntry | null {
  if (entry.kind === 'game') {
    return matchingIds.has(entry.game.id) ? entry : null
  }
  const steps = entry.steps.filter(step => !step.removed && matchingIds.has(step.game.id))
  if (!steps.length) return null
  // Removed games show in the whole series, but are never a search hit of their own.
  return entry.steps.every(step => step.removed || matchingIds.has(step.game.id)) ? entry : { ...entry, steps }
}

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

export default function GameFinder({ simplifiedIndex, matchingIds, searching, onOpen, onOpenSeries, onAdd, addedIds, cardAction, headerActions, headerSearch, headerDrawers, footer, listName = 'the library', storageKey = 'okojitsu:finder', resultsId = 'finder-results' }: {
  simplifiedIndex: SimplifiedIndex
  matchingIds: ReadonlySet<string>
  searching: boolean
  onOpen: (game: Game, family: FinderFamily, trigger: HTMLElement) => void
  /** Opens the overview of a numbered series. */
  onOpenSeries: (seriesId: string, trigger: HTMLElement) => void
  onAdd?: (game: Game) => void
  addedIds?: ReadonlySet<string>
  /** A small button on every game and step, for admins. */
  cardAction?: (game: Game) => React.ReactNode
  headerActions?: React.ReactNode
  headerSearch: React.ReactNode
  headerDrawers?: React.ReactNode
  footer?: React.ReactNode
  /** What the search result calls the games searched. */
  listName?: string
  storageKey?: string
  resultsId?: string
}) {
  const names = usePositionNames()
  const [saved] = useState(() => readPlace(storageKey))
  const [position, setPosition] = useState(saved.position)
  const [chosenSide, setChosenSide] = useState(saved.side)
  const [openGroup, setOpenGroup] = useState<string | null>(null)

  useEffect(() => listenForFinderKeys(), [])
  useEffect(() => writePlace(storageKey, { position, side: chosenSide }), [storageKey, position, chosenSide])

  const visibleSections = useMemo(() => {
    const result = new Map<FinderPositionId, SimplifiedSection[]>()
    for (const [id, sections] of simplifiedIndex.sections) {
      const visible = sections.flatMap(section => {
        const items = section.items.flatMap(entry => filterSimplifiedEntry(entry, matchingIds) ?? [])
        return items.length ? [{ ...section, items }] : []
      })
      if (visible.length) result.set(id, visible)
    }
    return result
  }, [simplifiedIndex, matchingIds])

  // The open category: its sides, and the subcategories of the side being read.
  const positionMeta = FINDER_POSITIONS.find(item => item.id === position)
  const positionSections = position ? visibleSections.get(position) ?? [] : []
  const sides = positionMeta?.sides.filter(side => positionSections.some(section => section.side === side.id)) ?? []
  const activeSide = (sides.find(side => side.id === chosenSide) ?? sides[0])?.id
  const sections = positionSections.filter(section => section.side === activeSide)
  const { current: currentSection, jumpTo } = useCurrentSubcategory(resultsId, sections.map(section => section.id))

  /** A new category or side starts at its first game, also when the page was scrolled down. */
  const startAtTop = () => window.requestAnimationFrame(() => {
    const finder = document.getElementById(resultsId)?.closest('.finder')
    if (finder && finder.getBoundingClientRect().top < 120) finder.scrollIntoView({ block: 'start' })
  })
  const choosePosition = (id: FinderPositionId) => {
    setPosition(id)
    setChosenSide(null)
    startAtTop()
  }
  const chooseSide = (side: FinderSide) => {
    setChosenSide(side)
    startAtTop()
  }
  const jumpToSection = (section: SimplifiedSection) => {
    setPosition(section.position)
    setChosenSide(section.side)
    jumpTo(section.id)
  }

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

  const renderGame = ({ key, game, family }: SimplifiedGameEntry, side: FinderSide) => {
    const shown = withPositionNames(game, names)
    return <article className="finder-card" key={key}>
      <header className="finder-card-head">
        <button type="button" className="finder-card-open" aria-label={game.title} onClick={event => onOpen(game, family, event.currentTarget)}>
          <span className="finder-card-title">{game.title}</span>
        </button>
        {renderAddButton(game)}
        {cardAction?.(game)}
      </header>
      <dl className="finder-card-rules">
        {shown.startingPosition && <div className="finder-rule-start"><dt>Start</dt><dd>{shown.startingPosition}</dd></div>}
        {playerGoalRows(shown, side).map((row, index) => (
          <div key={index}><dt>{row.label}</dt><dd>{row.win && <span className="win-type">{row.win.label} </span>}{row.win?.text ?? row.text}</dd></div>
        ))}
      </dl>
    </article>
  }

  const renderSeries = (series: SimplifiedSeriesEntry, section: SimplifiedSection) => {
    const family = simplifiedSeriesAsFamily(series, section)
    return (
      <article className="finder-series" key={series.key}>
        <header className="finder-series-head">
          <h4><button type="button" className="finder-series-open" onClick={event => onOpenSeries(series.id, event.currentTarget)}>{series.label}</button></h4>
        </header>
        <ol className="finder-series-steps">
          {series.steps.map(step => (
            <li key={step.game.id} className={step.removed ? 'finder-series-step is-removed' : 'finder-series-step'} title={step.removed ? 'Only shown in this series' : undefined}>
              <button type="button" className="finder-step-open" aria-label={step.game.title} onClick={event => onOpen(step.game, family, event.currentTarget)}>
                <span className="finder-step-num" aria-hidden="true">{step.stepNumber}</span>
                <span className="finder-step-title">{step.game.title}</span>
              </button>
              {renderAddButton(step.game)}
              {cardAction?.(step.game)}
            </li>
          ))}
        </ol>
      </article>
    )
  }

  const renderItems = (section: SimplifiedSection) => {
    const series = section.items.filter(entry => entry.kind === 'series')
    const games = section.items.filter(entry => entry.kind === 'game')
    // Search shows every hit, so nothing is folded away then.
    const { group, rest } = searching ? { group: null, rest: games } : splitGroup(section.id, games)
    const groupOpen = openGroup === section.id
    return <>
      {series.length > 0 && <div className="finder-series-grid">{series.map(entry => renderSeries(entry, section))}</div>}
      {group && (
        <div className="finder-group">
          <h4>
            <button type="button" className="finder-group-toggle" aria-expanded={groupOpen} onClick={() => setOpenGroup(groupOpen ? null : section.id)}>
              <span>{group.label}</span>
              <svg width="14" height="14" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
            </button>
          </h4>
          {groupOpen && <div className="finder-simple-grid">{group.games.map(entry => renderGame(entry, section.side))}</div>}
        </div>
      )}
      {rest.length > 0 && <div className="finder-simple-grid">{rest.map(entry => renderGame(entry, section.side))}</div>}
    </>
  }

  const renderSides = (className: string) => sides.length > 1 && (
    <div className={className} role="group" aria-label="Player side">
      {sides.map(side => (
        <button key={side.id} type="button" aria-pressed={activeSide === side.id} onClick={() => chooseSide(side.id)}>{side.label}</button>
      ))}
    </div>
  )

  const renderLanding = () => (
    <div className="finder-positions finder-engagements">
      {FINDER_POSITIONS.map(item => (
        <div key={item.id} className="finder-position-card">
          <button type="button" className="finder-position" disabled={!visibleSections.has(item.id)} onClick={() => choosePosition(item.id)}>
            <span className="finder-position-head">
              <strong>{item.label}</strong>
            </span>
          </button>
        </div>
      ))}
    </div>
  )

  const renderSearchHits = () => {
    const hits = FINDER_POSITIONS.flatMap(item => (visibleSections.get(item.id) ?? []).map(section => ({ label: item.label, section })))
    const total = countSimplifiedGames(hits.flatMap(hit => hit.section.items))
    return <>
      <div className="finder-search-bar">
        <p className="finder-summary">
          {total ? `${total} ${total === 1 ? 'game matches' : 'games match'} in ${listName}.` : `No games match in ${listName}.`}
        </p>
      </div>
      {hits.map(({ label, section }) => (
        <section className="finder-hit" key={section.id}>
          <h2 className="finder-hit-head">
            <button type="button" onClick={() => jumpToSection(section)}>{label}</button>
            <span aria-hidden="true">›</span> {section.label}
          </h2>
          {renderItems(section)}
        </section>
      ))}
    </>
  }

  const renderCategory = (label: string) => {
    const showRail = sides.length > 1 || sections.length > 1
    return (
      <div className={showRail ? 'finder-simple-body' : 'finder-simple-body finder-simple-body-single'}>
        {showRail && (
          <aside className="finder-simple-rail" aria-label={`${label} focus navigation`}>
            {renderSides('finder-simple-sides')}
            {sections.length > 1 && (
              <nav className="finder-section-links" aria-label="Focus sections">
                {sections.map(section => (
                  <button key={section.id} type="button" data-rail-section={section.id} aria-pressed={currentSection === section.id} onClick={() => jumpTo(section.id)}>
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
              {renderSides('finder-mobile-sides')}
              {sections.length > 1 && (
                <div className="finder-mobile-focus-row">
                  <select aria-label="Focus section" className="finder-mobile-problem-select" value={currentSection ?? undefined} onChange={event => jumpTo(event.target.value)}>
                    {sections.map(section => <option key={section.id} value={section.id}>{section.label}</option>)}
                  </select>
                </div>
              )}
            </div>
          )}

          {sections.length > 0 ? sections.map(section => (
            <Subcategory className="finder-simple-section" key={section.id} id={section.id}>
              <header className="finder-simple-section-head">
                <div className="finder-simple-section-copy">
                  <h3>{section.label}</h3>
                </div>
              </header>
              {renderItems(section)}
            </Subcategory>
          )) : (
            <p className="finder-summary">No {label.toLowerCase()} games match.</p>
          )}
        </div>
      </div>
    )
  }

  return (
    <section className="finder" aria-label="Find a game">
      <div className="finder-sticky-chrome">
        <div className="finder-top-chrome">
          <div className={positionMeta ? 'atlas-head-bar has-tabs' : 'atlas-head-bar'}>
            <div className="atlas-head-lead" />
            {positionMeta && (
              <nav className="finder-tabs" aria-label="Engagement">
                {FINDER_POSITIONS.map(item => (
                  <button key={item.id} type="button" aria-pressed={item.id === position} disabled={!visibleSections.has(item.id)} onClick={() => choosePosition(item.id)}>
                    {item.label}
                  </button>
                ))}
              </nav>
            )}
            <div className="atlas-head-controls">
              <div className="atlas-toolbar-actions">{headerSearch}</div>
              {headerActions && <div className="atlas-head-actions">{headerActions}</div>}
            </div>
          </div>
          {headerDrawers}
        </div>
      </div>
      {positionMeta ? renderCategory(positionMeta.label) : searching ? renderSearchHits() : renderLanding()}
      {footer}
    </section>
  )
}
