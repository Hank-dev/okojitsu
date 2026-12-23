export type ThemeMode = 'nordic-cobalt' | 'vercel-light' | 'leica-vermilion' | 'eco-autism' | 'stone' | 'coal'

export const THEME_OPTIONS: readonly { id: ThemeMode; label: string; dot: string }[] = [
  { id: 'nordic-cobalt', label: 'Blue', dot: '#5e9eff' },
  { id: 'vercel-light', label: 'Light', dot: '#ffffff' },
  { id: 'leica-vermilion', label: 'Orange', dot: '#f2553a' },
  { id: 'eco-autism', label: 'Eco-Autism', dot: '#00ec83' },
  { id: 'stone', label: 'Stone', dot: '#7d2433' },
  { id: 'coal', label: 'Coal', dot: '#e0838f' },
]

const STORAGE_KEY = 'okojitsu:theme'

function parseThemeMode(value: string | null): ThemeMode | null {
  if (value === 'omarchy' || value === 'graphite') return 'eco-autism'
  if (value === 'blue' || value === 'cobalt' || value === 'vercel-dark' || value === 'dark') {
    return 'nordic-cobalt'
  }
  if (value === 'orange' || value === 'vermilion' || value === 'leica') {
    return 'leica-vermilion'
  }
  if (
    value === 'vercel-light' ||
    value === 'nordic-cobalt' ||
    value === 'leica-vermilion' ||
    value === 'eco-autism' ||
    value === 'stone' ||
    value === 'coal'
  ) {
    return value
  }
  return null
}

export function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'nordic-cobalt'
  try {
    const query = parseThemeMode(new URLSearchParams(window.location.search).get('theme'))
    if (query) return query
    const saved = parseThemeMode(window.localStorage.getItem(STORAGE_KEY))
    if (saved) return saved
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return 'nordic-cobalt'
}

const THEME_FONT_URLS: Partial<Record<ThemeMode, string>> = {
  stone: 'https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Libre+Franklin:wght@500;600;700;800&family=Spline+Sans+Mono:wght@400;500;600;700&display=swap',
  coal: 'https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Libre+Franklin:wght@500;600;700;800&family=Spline+Sans+Mono:wght@400;500;600;700&display=swap',
  'nordic-cobalt': 'https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=JetBrains+Mono:wght@400;500;600;700&family=Outfit:wght@500;600;700;800&display=swap',
  'leica-vermilion': 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
  'eco-autism': 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap',
}

function ensureThemeFonts(mode: ThemeMode): void {
  const href = THEME_FONT_URLS[mode]
  if (!href || typeof document === 'undefined') return
  const id = `okojitsu-theme-fonts-${mode}`
  if (document.getElementById(id)) return
  const link = document.createElement('link')
  link.id = id
  link.rel = 'stylesheet'
  link.href = href
  document.head.appendChild(link)
}

export function applyTheme(mode: ThemeMode, persist = true): void {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('data-theme', mode)
  ensureThemeFonts(mode)
  if (!persist) return
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // Ignore storage write errors in restricted contexts.
  }
}
