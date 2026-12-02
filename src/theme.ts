export type ThemeMode = 'vercel-dark' | 'vercel-light' | 'nordic-cobalt' | 'graphite'

export const THEME_OPTIONS: readonly { id: ThemeMode; label: string; dot: string }[] = [
  { id: 'vercel-dark', label: 'Dark', dot: '#111111' },
  { id: 'vercel-light', label: 'Light', dot: '#ffffff' },
  { id: 'nordic-cobalt', label: 'Cobalt', dot: '#5e9eff' },
  { id: 'graphite', label: 'Green', dot: '#27d990' },
]

const STORAGE_KEY = 'okojitsu:theme'

function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'vercel-dark' || value === 'vercel-light' || value === 'nordic-cobalt' || value === 'graphite'
}

export function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'vercel-dark'
  try {
    const query = new URLSearchParams(window.location.search).get('theme')
    if (isThemeMode(query)) return query
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (isThemeMode(saved)) return saved
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return 'vercel-dark'
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return
  if (mode === 'graphite') document.documentElement.removeAttribute('data-theme')
  else document.documentElement.setAttribute('data-theme', mode)
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // Ignore storage write errors in restricted contexts.
  }
}
