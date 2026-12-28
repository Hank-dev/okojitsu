import { useSyncExternalStore } from 'react'
import { hasPositionNames, type PositionNames } from './positionNames'
import type { Game } from './types'

const STORAGE_KEY = 'okojitsu:position-names'
const listeners = new Set<() => void>()
let current: PositionNames | null = null

function read(): PositionNames {
  if (current) return current
  try {
    current = window.localStorage.getItem(STORAGE_KEY) === 'eco' ? 'eco' : 'ashi'
  } catch {
    current = 'ashi'
  }
  return current
}

function save(names: PositionNames) {
  current = names
  try { window.localStorage.setItem(STORAGE_KEY, names) } catch { /* storage unavailable */ }
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The coach's choice, shared by every page and remembered in this browser. */
export function usePositionNames(): PositionNames {
  return useSyncExternalStore(subscribe, read, () => 'ashi')
}

/** Switches every game between ashi names and explained positions. Shows only where it changes something. */
export function AshiNamesToggle({ games }: { games: readonly Game[] }) {
  const names = usePositionNames()
  if (!games.some(hasPositionNames)) return null
  return (
    <label className="ashi-toggle">
      <input type="checkbox" role="switch" checked={names === 'ashi'} onChange={event => save(event.target.checked ? 'ashi' : 'eco')} />
      <span>I have autism and do of course know the ashi names</span>
    </label>
  )
}
