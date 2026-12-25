import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { RETIRED_SEED_GAMES } from './src/retiredGames.ts'
import { SIMPLIFIED_SECTIONS } from './src/finderCuration.ts'
import { inferGameSubcategory, normalizeGameTaxonomy } from './src/gameSubcategories.ts'
import { normalizeGameTitles } from './src/gameTitles.ts'
import { getFinderPlacements, getGameScope, getRoundShape, type PrecomputedSeedFinderMeta } from './src/finderIndex.ts'
import { findRemovedSeriesGames } from './src/seriesSteps.ts'
import type { Game } from './src/types.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function encodeFinderMetaTable(meta: Record<string, PrecomputedSeedFinderMeta>) {
  const strings: string[] = []
  const index = new Map<string, number>()
  const intern = (value: string | undefined): number => {
    if (value === undefined) return -1
    let idx = index.get(value)
    if (idx === undefined) {
      idx = strings.length
      strings.push(value)
      index.set(value, idx)
    }
    return idx
  }
  const rows: Record<string, [number, number, [number, number, number, number, number[], number, number, number][]]> = {}
  for (const [id, entry] of Object.entries(meta)) {
    rows[id] = [
      intern(entry.scope),
      intern(entry.roundShape),
      entry.placements.map(p => [
        intern(p.position),
        intern(p.side),
        intern(p.problem),
        intern(p.family),
        p.starts.map(s => intern(s)),
        intern(p.alignment),
        intern(p.subfocus),
        intern(p.thread),
      ]),
    ]
  }
  return { s: strings, r: rows }
}

/**
 * At build time:
 * 1. Moves retired seed games to a separate archive chunk and
 *    pre-normalizes taxonomy/subcategories/titles once so browsers skip ~130-400 ms
 *    of runtime startup normalization.
 * 2. Splits static seeds into a lean ~174-game Core chunk (Simplified + Seminars)
 *    and a deferred Extended chunk (Advanced-only + Eco Savant retired).
 * 3. Precomputes compact string-interned finder placements, scope, and roundShape
 *    for unmodified seed games so Game Finder index builds skip regex classification.
 */
function precomputeSeedCatalogue(): Plugin {
  const gamesJsonPath = path.resolve(__dirname, 'src/data/games.json')
  const seminarsJsonPath = path.resolve(__dirname, 'src/data/seminars.json')
  const seedDataPath = path.resolve(__dirname, 'src/data/seedCatalogueData.ts')
  const coreSeedDataPath = path.resolve(__dirname, 'src/data/coreSeedData.ts')
  const extendedSeedDataPath = path.resolve(__dirname, 'src/data/extendedSeedData.ts')
  const archivedSeedDataPath = path.resolve(__dirname, 'src/data/archivedSeedData.ts')
  const seedMetaPath = path.resolve(__dirname, 'src/data/seedFinderMeta.ts')

  let cached: {
    seedGames: Game[]
    coreSeedGames: Game[]
    extendedSeedGames: Game[]
    savantGames: Game[]
    archivedGames: Game[]
    finderMeta: Record<string, PrecomputedSeedFinderMeta>
  } | null = null

  function compute() {
    if (cached) return cached
    const raw = JSON.parse(readFileSync(gamesJsonPath, 'utf8')) as Game[]
    const seminars = JSON.parse(readFileSync(seminarsJsonPath, 'utf8')) as Array<{ blocks?: Array<{ kind?: string; gameId?: string }> }>
    const coreIds = new Set<string>()
    for (const section of SIMPLIFIED_SECTIONS) {
      for (const item of section.items) {
        if (item.kind === 'series') {
          for (const id of item.stepIds) coreIds.add(id)
        } else {
          coreIds.add(item.gameId)
          if (item.preferIds) for (const id of item.preferIds) coreIds.add(id)
        }
      }
    }
    for (const seminar of seminars) {
      for (const block of seminar.blocks ?? []) {
        if (block.kind === 'game' && block.gameId) coreIds.add(block.gameId)
      }
    }

    const normalize = (game: Game): Game => {
      const normalized = normalizeGameTaxonomy(game)
      return normalizeGameTitles({
        ...normalized,
        subcategory: normalized.subcategory === undefined
          ? inferGameSubcategory(normalized)
          : normalized.subcategory.trim(),
      })
    }
    const seedGames: Game[] = []
    const coreSeedGames: Game[] = []
    const extendedSeedGames: Game[] = []
    const savantGames: Game[] = [] // retired games never return as Econaut extras in this library
    const archivedGames: Game[] = []
    const finderMeta: Record<string, PrecomputedSeedFinderMeta> = {}
    for (const game of raw) {
      const retired = Object.hasOwn(RETIRED_SEED_GAMES, game.id)
      const normalized = normalize(game)
      if (retired) {
        archivedGames.push(normalized)
        continue
      } else {
        seedGames.push(normalized)
        if (coreIds.has(normalized.id)) coreSeedGames.push(normalized)
        else extendedSeedGames.push(normalized)
      }
      finderMeta[normalized.id] = {
        placements: getFinderPlacements(normalized),
        scope: getGameScope(normalized),
        roundShape: getRoundShape(normalized),
      }
    }
    cached = { seedGames, coreSeedGames, extendedSeedGames, savantGames, archivedGames, finderMeta }
    return cached
  }

  return {
    name: 'okojitsu-precompute-seed-catalogue',
    enforce: 'pre',
    load(id) {
      const clean = path.resolve(id.split('?')[0])
      if (clean === archivedSeedDataPath) {
        return `export const ARCHIVED_SEED_GAMES = JSON.parse(${JSON.stringify(JSON.stringify(compute().archivedGames))})\n`
      }
      if (clean === coreSeedDataPath) {
        const { coreSeedGames, seedGames, archivedGames } = compute()
        return [
          `export const CORE_SEED_GAMES = JSON.parse(${JSON.stringify(JSON.stringify(coreSeedGames))})`,
          `export const REMOVED_SERIES_GAMES = JSON.parse(${JSON.stringify(JSON.stringify(findRemovedSeriesGames(seedGames, archivedGames)))})`,
        ].join('\n')
      }
      if (clean === extendedSeedDataPath) {
        const { extendedSeedGames, savantGames } = compute()
        return [
          `export const EXTENDED_SEED_GAMES = JSON.parse(${JSON.stringify(JSON.stringify(extendedSeedGames))})`,
          `export const EXTENDED_SAVANT_RETIRED_GAMES = JSON.parse(${JSON.stringify(JSON.stringify(savantGames))})`,
        ].join('\n')
      }
      if (clean === seedDataPath) {
        const { seedGames, savantGames } = compute()
        const seedJson = JSON.stringify(JSON.stringify(seedGames))
        const savantJson = JSON.stringify(JSON.stringify(savantGames))
        return [
          `export const SEED_GAMES = JSON.parse(${seedJson})`,
          `export const ECO_SAVANT_RETIRED_SEED_GAMES = JSON.parse(${savantJson})`,
        ].join('\n')
      }
      if (clean === seedMetaPath) {
        const encoded = encodeFinderMetaTable(compute().finderMeta)
        const payload = JSON.stringify(JSON.stringify(encoded))
        return [
          `const _d = JSON.parse(${payload});`,
          `const _s = _d.s;`,
          `const _m = Object.create(null);`,
          `for (const id in _d.r) {`,
          `  const row = _d.r[id];`,
          `  _m[id] = {`,
          `    scope: _s[row[0]],`,
          `    roundShape: _s[row[1]],`,
          `    placements: row[2].map(p => ({`,
          `      position: _s[p[0]],`,
          `      side: _s[p[1]],`,
          `      problem: _s[p[2]],`,
          `      ...(p[3] >= 0 ? { family: _s[p[3]] } : {}),`,
          `      starts: p[4].map(i => _s[i]),`,
          `      ...(p[5] >= 0 ? { alignment: _s[p[5]] } : {}),`,
          `      ...(p[6] >= 0 ? { subfocus: _s[p[6]] } : {}),`,
          `      thread: _s[p[7]],`,
          `    })),`,
          `  };`,
          `}`,
          `export const PRECOMPUTED_SEED_FINDER_META = _m;`,
        ].join('\n')
      }
      if (clean === gamesJsonPath) {
        const { seedGames, savantGames } = compute()
        return JSON.stringify([...seedGames, ...savantGames])
      }
      return null
    },
  }
}

export default defineConfig({
  plugins: [precomputeSeedCatalogue(), react()],
  json: {
    stringify: true,
  },
  build: {
    outDir: 'dist/client',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/') || id.includes('/node_modules/scheduler/')) {
            return 'vendor-react'
          }
          if (id.includes('/node_modules/@dnd-kit/')) {
            return 'vendor-dnd'
          }
          if (id.includes('/src/data/coreSeedData.ts')) {
            return 'core-games-data'
          }
          if (id.includes('/src/data/archivedSeedData.ts')) {
            return 'archived-games-data'
          }
          if (id.includes('/src/data/extendedSeedData.ts')) {
            return 'extended-games-data'
          }
          if (id.includes('/src/data/seedCatalogueData.ts') || id.includes('/src/data/games.json')) {
            return 'games-data'
          }
          if (id.includes('/src/data/seedFinderMeta.ts')) {
            return 'seed-finder-meta'
          }
          if (id.includes('/src/data/seminars.json')) {
            return 'seminars-data'
          }
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3099,
  },
  preview: {
    host: '0.0.0.0',
    port: 3099,
    allowedHosts: true,
  },
})
