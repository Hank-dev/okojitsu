export type Page =
  | 'home'
  | 'guide'
  | 'library'
  | 'seminars'
  | 'builder'
  | 'sessions'
  | 'memes'
  | 'resources'
  | 'account'

export type AppRoute = {
  page: Page
  itemId?: string
}

const VALID_PAGES = new Set<Page>([
  'home', 'guide', 'library', 'seminars', 'builder', 'sessions', 'memes', 'resources', 'account',
])

const ITEM_PAGES = new Set<Page>(['guide', 'library', 'seminars', 'sessions'])

const PAGE_TITLES: Record<Page, string> = {
  home: 'ØkoJitsu 4Lyfe — Ecological Jiu-Jitsu',
  guide: 'Guide — ØkoJitsu',
  library: 'Game Library — ØkoJitsu',
  seminars: 'Seminars — ØkoJitsu',
  builder: 'Class Builder — ØkoJitsu',
  sessions: 'Sessions — ØkoJitsu',
  memes: 'Memes — ØkoJitsu',
  resources: 'Resources — ØkoJitsu',
  account: 'Account — ØkoJitsu',
}

function decodeSegment(segment: string): string | undefined {
  if (!segment) return undefined
  try {
    const decoded = decodeURIComponent(segment).trim()
    return decoded || undefined
  } catch {
    return undefined
  }
}

export function parseRoute(location: { pathname: string; search?: string }): AppRoute {
  const params = new URLSearchParams(location.search ?? '')
  if (params.has('account')) return { page: 'account' }

  const segments = location.pathname.split('/').filter(Boolean)
  if (!segments.length) return { page: 'home' }

  const raw = segments[0].toLowerCase()
  if (raw === 'home') return { page: 'home' }

  if (raw === 'theory' || raw === 'coaching') {
    const fromPath = segments[1] ? decodeSegment(segments[1]) : undefined
    const itemId = fromPath ?? (raw === 'coaching' ? 'design-games' : undefined)
    return itemId ? { page: 'guide', itemId } : { page: 'guide' }
  }

  const candidate = raw as Page
  if (!VALID_PAGES.has(candidate)) return { page: 'home' }

  if (ITEM_PAGES.has(candidate)) {
    const fromPath = segments[1] ? decodeSegment(segments[1]) : undefined
    const fallbackParam = candidate === 'library'
      ? params.get('game')
      : candidate === 'sessions'
        ? params.get('session')
        : candidate === 'seminars'
          ? params.get('seminar')
          : null
    const itemId = fromPath ?? (fallbackParam?.trim() || undefined)
    return itemId ? { page: candidate, itemId } : { page: candidate }
  }

  return { page: candidate }
}

export function formatRouteUrl(route: AppRoute, currentSearch = '', hash = ''): string {
  const pathname = route.page === 'home'
    ? '/'
    : route.itemId && ITEM_PAGES.has(route.page)
      ? `/${route.page}/${encodeURIComponent(route.itemId)}`
      : `/${route.page}`

  const existing = new URLSearchParams(currentSearch)
  const preserved = new URLSearchParams()
  const theme = existing.get('theme')
  if (theme) preserved.set('theme', theme)

  const query = preserved.toString()
  const cleanHash = hash ? (hash.startsWith('#') ? hash : `#${hash}`) : ''
  return `${pathname}${query ? `?${query}` : ''}${cleanHash}`
}

export function sameRoute(a: AppRoute, b: AppRoute): boolean {
  return a.page === b.page && (a.itemId ?? undefined) === (b.itemId ?? undefined)
}

export function pageDocumentTitle(route: AppRoute): string {
  return PAGE_TITLES[route.page]
}
