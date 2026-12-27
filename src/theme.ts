export type ThemeMode = 'nordic-cobalt' | 'vercel-light' | 'leica-vermilion' | 'eco-autism' | 'stone' | 'coal'

// Orange (leica-vermilion) and Light (vercel-light) are hidden: their styles stay, but
// they are not offered, and a saved choice of either falls back to the default.
export const THEME_OPTIONS: readonly { id: ThemeMode; label: string; dot: string }[] = [
  { id: 'coal', label: 'Coal', dot: '#e0838f' },
  { id: 'stone', label: 'Stone', dot: '#7d2433' },
  { id: 'nordic-cobalt', label: 'Blue', dot: '#5e9eff' },
  { id: 'eco-autism', label: 'Eco-Autism', dot: '#00ec83' },
]

const DEFAULT_THEME: ThemeMode = 'coal'
const STORAGE_KEY = 'okojitsu:theme'

function parseThemeMode(value: string | null): ThemeMode | null {
  if (value === 'omarchy' || value === 'graphite') return 'eco-autism'
  if (value === 'blue' || value === 'cobalt' || value === 'vercel-dark' || value === 'dark') {
    return 'nordic-cobalt'
  }
  return THEME_OPTIONS.find(option => option.id === value)?.id ?? null
}

export function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return DEFAULT_THEME
  try {
    const query = parseThemeMode(new URLSearchParams(window.location.search).get('theme'))
    if (query) return query
    const saved = parseThemeMode(window.localStorage.getItem(STORAGE_KEY))
    if (saved) return saved
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return DEFAULT_THEME
}

export function applyTheme(mode: ThemeMode, persist = true): void {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('data-theme', mode)
  if (!persist) return
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // Ignore storage write errors in restricted contexts.
  }
}
