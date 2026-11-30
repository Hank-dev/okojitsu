import { useEffect, useRef } from 'react'

/**
 * Runs `refresh` now, every `intervalMs` while the page is visible, and when the
 * window regains focus or the network returns. Stale responses are the caller's
 * concern: each refresh guards its own results.
 */
export function usePolling(refresh: () => unknown, intervalMs: number, enabled = true) {
  const latest = useRef(refresh)
  latest.current = refresh
  useEffect(() => {
    if (!enabled) return
    const run = () => { if (document.visibilityState !== 'hidden') void latest.current() }
    run()
    const interval = window.setInterval(run, intervalMs)
    window.addEventListener('focus', run)
    window.addEventListener('online', run)
    document.addEventListener('visibilitychange', run)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', run)
      window.removeEventListener('online', run)
      document.removeEventListener('visibilitychange', run)
    }
  }, [enabled, intervalMs])
}
