export type ThemeMode = 'vercel-dark' | 'vercel-light' | 'nordic-cobalt' | 'eco-autism'

export const THEME_OPTIONS: readonly { id: ThemeMode; label: string; dot: string }[] = [
  { id: 'vercel-dark', label: 'Dark', dot: '#111111' },
  { id: 'vercel-light', label: 'Light', dot: '#ffffff' },
  { id: 'nordic-cobalt', label: 'Cobalt', dot: '#5e9eff' },
  { id: 'eco-autism', label: 'Eco-Autism', dot: '#00ec83' },
]

const STORAGE_KEY = 'okojitsu:theme'

function parseThemeMode(value: string | null): ThemeMode | null {
  if (value === 'omarchy' || value === 'graphite') return 'eco-autism'
  if (value === 'vercel-dark' || value === 'vercel-light' || value === 'nordic-cobalt' || value === 'eco-autism') {
    return value
  }
  return null
}

export function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'vercel-dark'
  try {
    const query = parseThemeMode(new URLSearchParams(window.location.search).get('theme'))
    if (query) return query
    const saved = parseThemeMode(window.localStorage.getItem(STORAGE_KEY))
    if (saved) return saved
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return 'vercel-dark'
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('data-theme', mode)
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // Ignore storage write errors in restricted contexts.
  }
}
