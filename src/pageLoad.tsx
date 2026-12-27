import { Component, lazy, type ComponentType, type ReactNode } from 'react'

const RELOADED_AT_KEY = 'okojitsu:missing-file-reload'
const RELOAD_GUARD_MS = 60_000
const REFRESH_LIMIT_MS = 8_000

/** Fetch this page's code files past the browser cache, so a bad copy cannot survive the reload. */
async function refreshCodeFiles(): Promise<void> {
  const urls = new Set(performance.getEntriesByType('resource').map(entry => entry.name)
    .filter(name => name.startsWith(`${window.location.origin}/assets/`)))
  await Promise.race([
    Promise.allSettled([...urls].map(url => fetch(url, { cache: 'reload' }))),
    new Promise(resolve => setTimeout(resolve, REFRESH_LIMIT_MS)),
  ])
}

export async function reloadPage(): Promise<void> {
  await refreshCodeFiles()
  window.location.reload()
}

/**
 * A code file can be gone after a deploy (old tab) or not there yet (during one). Reload once to get matching files.
 * Returns false when offline or just reloaded, so the caller shows the error instead of looping.
 */
export function reloadOnceForMissingFile(): boolean {
  if (!navigator.onLine) return false
  try {
    if (Date.now() - Number(window.sessionStorage.getItem(RELOADED_AT_KEY)) < RELOAD_GUARD_MS) return false
    window.sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()))
  } catch {
    return false
  }
  void reloadPage()
  return true
}

/**
 * One shared load, tried again after a failure. Prefetching a page and showing it must wait for the same import:
 * Vite makes only the first import of a page wait for its stylesheet.
 */
export function loadOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | null = null
  return () => loading ??= load().catch((cause: unknown) => {
    loading = null
    throw cause
  })
}

/** For whole pages only: they load before anything can be typed. Dialogs must not reload the page under open work. */
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => load().catch((cause: unknown) => {
    if (reloadOnceForMissingFile()) return new Promise<never>(() => {})
    throw cause
  }))
}

export function LoadError({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div className={`load-error${onClose ? ' is-floating' : ''}`} role="alert">
      <span>{children}</span>
      <button type="button" className="btn btn-secondary" onClick={() => void reloadPage()}>Reload</button>
      {onClose && <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>}
    </div>
  )
}

/** Keeps the rest of the app usable when one page or dialog fails to load. */
export class LoadErrorBoundary extends Component<{ message: string; onClose?: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? <LoadError onClose={this.props.onClose}>{this.props.message}</LoadError> : this.props.children
  }
}
