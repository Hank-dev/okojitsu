import { useEffect, useRef } from 'react'

const FOCUS_AFTER_VISIBILITY_DEDUPE_MS = 250

/**
 * Runs `refresh` now, every `intervalMs` while the page is visible, and when the
 * window regains focus or the network returns. Deduplicates concurrent in-flight
 * refreshes and avoids firing a redundant focus burst right after visibilitychange.
 */
export function usePolling(refresh: () => unknown, intervalMs: number, enabled = true) {
  const latest = useRef(refresh)
  latest.current = refresh
  useEffect(() => {
    if (!enabled) return
    let inFlight = false
    let lastVisibilityAt = -Infinity
    const invoke = () => {
      if (document.visibilityState === 'hidden' || inFlight) return
      const result = latest.current()
      if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
        inFlight = true
        void Promise.resolve(result).finally(() => { inFlight = false })
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') return
      lastVisibilityAt = Date.now()
      invoke()
    }
    const onFocus = () => {
      if (Date.now() - lastVisibilityAt < FOCUS_AFTER_VISIBILITY_DEDUPE_MS) return
      invoke()
    }
    invoke()
    const interval = window.setInterval(invoke, intervalMs)
    window.addEventListener('focus', onFocus)
    window.addEventListener('online', invoke)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('online', invoke)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, intervalMs])
}
