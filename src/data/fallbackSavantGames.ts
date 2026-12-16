import type { Game } from '../types'

// Runtime pages always receive savantGames from App.tsx; this empty fallback keeps
// LibraryPage decoupled from the full 1.16 MB seed catalogue chunk.
export const ECO_SAVANT_RETIRED_SEED_GAMES: readonly Game[] = []
