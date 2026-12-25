/**
 * Arrow keys for the game finder (Game Library and Class Builder).
 * They move the normal browser focus between three zones: category tabs, subcategory rail and games.
 * Enter opens a game, or chooses a category or subcategory and goes to its first game.
 */

export type Arrow = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'
export type Box = { left: number; right: number; top: number; bottom: number }

const TABS = '.finder-tabs button'
const RAIL = '.finder-simple-rail button, .finder-problems button'
const CATEGORY_CARDS = '.finder-position'
const SERIES = '.finder-series-open'
const GAMES = '.finder-card-open, .finder-step-open, .finder-pick, .finder-ladder-open, .finder-more'
const ADD = '.finder-add-btn'
const ITEMS = `${CATEGORY_CARDS}, ${SERIES}, ${GAMES}, .finder-depth-link`
const SEARCH = '.atlas-search input'

/** Neighbouring boxes can overlap by a rounding error. */
const SLACK = 2

/**
 * Index of the box to move to, or -1. Boxes in the same column (up/down) or row (left/right) come first,
 * nearest first; if there are none, the one closest to that column or row.
 */
export function nextInDirection(from: Box, boxes: readonly Box[], arrow: Arrow): number {
  const vertical = arrow === 'ArrowUp' || arrow === 'ArrowDown'
  let best = -1
  let bestRank: readonly number[] = []
  boxes.forEach((box, index) => {
    const ahead = arrow === 'ArrowDown' ? box.top - from.bottom
      : arrow === 'ArrowUp' ? from.top - box.bottom
      : arrow === 'ArrowRight' ? box.left - from.right
      : from.left - box.right
    if (ahead < -SLACK) return
    const aside = Math.max(0, vertical
      ? Math.max(box.left - from.right, from.left - box.right)
      : Math.max(box.top - from.bottom, from.top - box.bottom))
    const offset = vertical ? Math.abs(box.left - from.left) : Math.abs(box.top - from.top)
    // Out of line up or down: the nearest row wins. Out of line sideways: the nearest height wins.
    const rank = aside === 0 ? [0, ahead, offset] : vertical ? [1, ahead, aside] : [1, aside, ahead]
    const difference = rank.map((value, i) => value - bestRank[i]).find(value => value !== 0) ?? 0
    if (best === -1 || difference < 0) {
      best = index
      bestRank = rank
    }
  })
  return best
}

function usable(root: ParentNode, selector: string) {
  return [...root.querySelectorAll<HTMLElement>(selector)]
    .filter(element => !element.matches(':disabled') && element.getClientRects().length > 0)
}

function neighbour(from: HTMLElement, candidates: HTMLElement[], arrow: Arrow): HTMLElement | null {
  const others = candidates.filter(element => element !== from)
  return others[nextInDirection(from.getBoundingClientRect(), others.map(element => element.getBoundingClientRect()), arrow)] ?? null
}

function moveTo(element: HTMLElement) {
  element.focus({ preventScroll: true })
  const card = element.closest<HTMLElement>('.finder-card') ?? element
  card.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function isOnScreen(element: HTMLElement) {
  const box = element.getBoundingClientRect()
  return box.bottom > 0 && box.top < window.innerHeight
}

function currentTab(finder: HTMLElement) {
  const tabs = usable(finder, TABS)
  return tabs.find(tab => tab.getAttribute('aria-pressed') === 'true') ?? tabs[0] ?? null
}

const subcategoryOf = (game: HTMLElement) => game.closest<HTMLElement>('[data-subcategory]')?.dataset.subcategory

/** The subcategory in the rail that a game belongs to. */
function railButtonFor(finder: HTMLElement, game: HTMLElement) {
  const buttons = usable(finder, RAIL)
  const section = subcategoryOf(game)
  return buttons.find(button => section !== undefined && button.dataset.railSection === section)
    ?? buttons.find(button => button.dataset.railSection !== undefined && button.getAttribute('aria-pressed') === 'true')
    ?? buttons[0] ?? null
}

/** Presses a category or subcategory button, then goes to the first game it shows. */
function choose(button: HTMLElement) {
  const section = button.dataset.railSection
  button.click()
  // The click scrolls in an animation frame that is already queued, so this runs after it.
  window.requestAnimationFrame(() => {
    const games = usable(document, GAMES)
    const first = games.find(game => section !== undefined && subcategoryOf(game) === section) ?? games[0]
    first?.focus({ preventScroll: true })
  })
}

/** Starts listening; returns the function that stops it. */
export function listenForFinderKeys() {
  let last: HTMLElement | null = null

  const onKeyDown = (event: KeyboardEvent) => {
    const { key } = event
    const isArrow = key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight'
    if (!isArrow && key !== 'Enter' && key !== 'Escape') return
    if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    const finder = document.querySelector<HTMLElement>('.finder')
    if (!finder || finder.closest('[inert]') || document.querySelector('[aria-modal="true"]')) return

    const go = (element: HTMLElement | null | undefined) => {
      if (!element) return false
      event.preventDefault()
      moveTo(element)
      last = element
      return true
    }
    /** Back to the last game if it is still on screen, otherwise the first one on screen. */
    const enterGames = () => {
      if (last?.isConnected && last.matches(`${SERIES}, ${GAMES}`) && isOnScreen(last)) return go(last)
      const items = usable(finder, ITEMS).filter(item => !item.matches(SERIES))
      const chrome = finder.querySelector('.finder-sticky-chrome')?.getBoundingClientRect().bottom ?? 0
      return go(items.find(item => item.getBoundingClientRect().top >= chrome && isOnScreen(item)) ?? items[0])
    }

    const active = document.activeElement instanceof HTMLElement ? document.activeElement : document.body
    const focused = finder.contains(active) ? active : null
    if (focused?.matches('input, select, textarea, [contenteditable]')) {
      if (key === 'ArrowDown' && focused.matches(SEARCH)) enterGames()
      return
    }

    if (!focused) {
      // Nothing chosen yet, or focus is still on the page link that led here. Elsewhere the keys keep their normal job.
      if (!isArrow || (active !== document.body && !active.closest('.header-nav, .header-logo'))) return
      if (finder.getBoundingClientRect().top > window.innerHeight * 0.6) return
      // Adding a game disables its button, which drops the focus: carry on from there.
      if (!last || !finder.contains(last) || !last.matches(':disabled') || !isOnScreen(last)) {
        enterGames()
        return
      }
    }
    const from = focused ?? last!

    if (key === 'Enter') {
      // Holding Enter must not open the game that choosing a category just moved to.
      if (event.repeat) event.preventDefault()
      else if (from.matches(`${TABS}, ${RAIL}, ${CATEGORY_CARDS}`)) {
        event.preventDefault()
        choose(from)
      }
      return
    }
    if (key === 'Escape') {
      if (!from.matches(TABS)) go(currentTab(finder))
      return
    }
    const arrow = key as Arrow

    if (from.matches(TABS)) {
      if (arrow === 'ArrowDown') enterGames()
      else if (arrow !== 'ArrowUp') go(neighbour(from, usable(finder, TABS), arrow))
      return
    }

    if (from.matches(RAIL)) {
      event.preventDefault()
      if (go(neighbour(from, usable(finder, RAIL), arrow))) return
      if (arrow === 'ArrowUp') go(currentTab(finder))
      else if (arrow === 'ArrowRight') {
        if (from.dataset.railSection !== undefined) choose(from)
        else enterGames()
      }
      return
    }

    if (arrow === 'ArrowLeft' || arrow === 'ArrowRight') {
      const block = from.closest<HTMLElement>('[data-subcategory], .finder-hit') ?? finder
      if (go(neighbour(from, usable(block, `${ITEMS}, ${ADD}`), arrow))) return
      if (arrow === 'ArrowLeft' && !from.matches(CATEGORY_CARDS)) go(railButtonFor(finder, from))
      return
    }
    if (from.matches(ADD) && go(neighbour(from, usable(finder, ADD), arrow))) return
    if (go(neighbour(from, usable(finder, ITEMS), arrow))) return
    if (arrow === 'ArrowUp') go(currentTab(finder) ?? finder.querySelector<HTMLElement>(SEARCH))
  }

  window.addEventListener('keydown', onKeyDown)
  return () => window.removeEventListener('keydown', onKeyDown)
}
