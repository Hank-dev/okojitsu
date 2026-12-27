import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { getFinderPlacements, getGameScope, getRoundShape, placeArchive } from './src/finderIndex.ts'
import { splitSeedGames } from './src/seedGames.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * Prepares the game data once, so that browsers download only what a page shows:
 * - the modules in `modules` become ready-made JSON: the library, its places in the finder and its former titles;
 * - the finder's tables lose the lines of games that are not in the library;
 * - games outside the library and original texts become one small file each, fetched when needed;
 * - the games of the full archive are also in one file, archive/all.json, fetched when a coach opens the archive.
 */
function gameData(): Plugin {
  const readData = (name: string) => JSON.parse(readFileSync(path.resolve(__dirname, 'src/data', name), 'utf8'))
  const originals: Record<string, { title: string }> = readData('originalGameTexts.json')
  const { library, archived, removedSeriesGames, archive } = splitSeedGames(readData('games.json'))
  const shownIds = new Set([...library, ...removedSeriesGames].map(game => game.id))
  const hiddenIds = new Set(archived.map(game => game.id).filter(id => !shownIds.has(id)))

  const modules: Record<string, Record<string, unknown>> = {
    'seedCatalogueData.ts': { SEED_GAMES: library, REMOVED_SERIES_GAMES: removedSeriesGames },
    'seedFinderMeta.ts': {
      PRECOMPUTED_SEED_FINDER_META: Object.fromEntries(library.map(game => [game.id, {
        placements: getFinderPlacements(game), scope: getGameScope(game), roundShape: getRoundShape(game),
      }])),
    },
    'formerTitles.ts': {
      FORMER_TITLES: Object.fromEntries(Object.entries(originals)
        .filter(([id]) => shownIds.has(id) || id.startsWith('custom-')).map(([id, { title }]) => [id, title])),
    },
  }
  const files = new Map<string, unknown>([
    ['archive/all.json', placeArchive(library, archive).map(item => ({ ...item, formerTitle: originals[item.game.id]?.title }))],
    ...archived.map((game): [string, unknown] => [`archive/${game.id}.json`, { game, formerTitle: originals[game.id]?.title }]),
    ...Object.entries(originals).map(([id, original]): [string, unknown] => [`original/${id}.json`, original]),
  ])

  return {
    name: 'okojitsu-game-data',
    enforce: 'pre',
    load(id) {
      const file = path.relative(path.resolve(__dirname, 'src/data'), id.split('?')[0])
      return modules[file] && Object.entries(modules[file])
        .map(([name, value]) => `export const ${name} = JSON.parse(${JSON.stringify(JSON.stringify(value))})`).join('\n')
    },
    transform(code, id) {
      if (!/\/src\/(?:archivePlaces|finderCuration|\w+Groups|wrestling(?:Catalogue|HandLocks))\.ts$/.test(id)) return
      return code.replace(/^ *['"]([\w-]+)['"](?:: [^{[\n]*)?,?$/gm, (line, gameId) => hiddenIds.has(gameId) ? '' : line)
    },
    writeBundle({ dir }) {
      for (const folder of ['archive', 'original']) mkdirSync(path.join(dir!, folder), { recursive: true })
      for (const [name, value] of files) writeFileSync(path.join(dir!, name), JSON.stringify(value))
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const value = files.get(decodeURIComponent(request.url ?? '').slice(1))
        if (value) response.end(JSON.stringify(value))
        else next()
      })
    },
  }
}

/** The code each page shows first. The Class Builder is left out: it starts with a list of drafts that needs none. */
const PAGE_CODE: Record<string, string[]> = {
  library: ['LibraryPage.tsx', 'gameCatalogue.ts'],
  sessions: ['SessionsPage.tsx', 'gameCatalogue.ts'],
  seminars: ['SeminarsPage.tsx', 'gameCatalogue.ts'],
  guide: ['GuidePage.tsx'],
  resources: ['ResourcesPage.tsx'],
}

/** Writes library.html, sessions.html, … : index.html plus links to that page's code and styles, so they load along with the main script. */
function pagePreloads(): Plugin {
  return {
    name: 'okojitsu-page-preloads',
    writeBundle({ dir }, bundle) {
      const html = readFileSync(path.join(dir!, 'index.html'), 'utf8')
      const chunks = Object.values(bundle).filter(file => file.type === 'chunk')
      for (const [page, modules] of Object.entries(PAGE_CODE)) {
        const needed = new Set(modules.map(name => chunks.find(chunk => chunk.facadeModuleId === path.resolve(__dirname, 'src', name))!))
        for (const chunk of needed) for (const file of chunk.imports) needed.add(chunks.find(other => other.fileName === file)!)
        const links = [...needed].filter(chunk => !html.includes(chunk.fileName)).flatMap(chunk => [
          ...[...chunk.viteMetadata!.importedCss].map(file => `    <link rel="stylesheet" crossorigin href="/${file}">\n`),
          `    <link rel="modulepreload" crossorigin href="/${chunk.fileName}">\n`,
        ])
        writeFileSync(path.join(dir!, `${page}.html`), html.replace('  </head>', `${links.join('')}  </head>`))
      }
    },
  }
}

export default defineConfig({
  plugins: [gameData(), react(), pagePreloads()],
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
