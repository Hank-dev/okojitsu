import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { RETIRED_SEED_GAMES } from './src/retiredGames'
import { ECO_SAVANT_EXTRA_IDS } from './src/finderCuration'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * Strips permanently retired seed games (retired and not surfaced in Eco Savant)
 * from the client bundle while leaving src/data/games.json intact on disk for
 * one-line restoration and source-fidelity tests. Emits JSON.parse(...) so V8
 * avoids parsing hundreds of large object literals as JS AST.
 */
function pruneDeadRetiredGames(): Plugin {
  const gamesJsonPath = path.resolve(__dirname, 'src/data/games.json')
  return {
    name: 'okojitsu-prune-dead-retired-games',
    enforce: 'pre',
    load(id) {
      if (path.resolve(id.split('?')[0]) !== gamesJsonPath) return null
      const raw = JSON.parse(readFileSync(gamesJsonPath, 'utf8')) as { id: string }[]
      const kept = raw.filter(game => !Object.hasOwn(RETIRED_SEED_GAMES, game.id) || ECO_SAVANT_EXTRA_IDS.has(game.id))
      return JSON.stringify(kept)
    },
  }
}

export default defineConfig({
  plugins: [pruneDeadRetiredGames(), react()],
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
          if (id.includes('/src/data/games.json')) {
            return 'games-data'
          }
          if (id.includes('/src/data/seminars.json')) {
            return 'seminars-data'
          }
          if (id.includes('/src/finderCuration.ts') || id.includes('/src/retiredGames.ts')) {
            return 'finder-curation'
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
