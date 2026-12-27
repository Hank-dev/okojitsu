import type { PrecomputedSeedFinderMeta } from '../finderIndex'

// The Vite build fills this in (vite.config.ts); tests leave it empty and classify every game as they run.
export const PRECOMPUTED_SEED_FINDER_META: Readonly<Record<string, PrecomputedSeedFinderMeta>> | null = null
