import type { PrecomputedSeedFinderMeta } from '../finderIndex'

// Populated at build time by vite.config.ts; null in non-Vite test runs so runtime classification runs live.
export const PRECOMPUTED_SEED_FINDER_META: Readonly<Record<string, PrecomputedSeedFinderMeta>> | null = null
