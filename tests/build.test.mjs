import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { splitSeedGames } from '../src/seedGames.ts'

test('builds the static app into dist/client for Cloudflare assets', () => {
  assert.equal(existsSync('dist/client/index.html'), true)
  assert.equal(existsSync('dist/client/og.png'), true)
})

test('each page has its own HTML that loads its code and styles along with the main script', () => {
  const main = readFileSync('dist/client/index.html', 'utf8')
  for (const [page, file] of [['library', 'LibraryPage'], ['sessions', 'SessionsPage'], ['seminars', 'SeminarsPage'], ['guide', 'GuidePage'], ['resources', 'ResourcesPage']]) {
    const html = readFileSync(`dist/client/${page}.html`, 'utf8')
    assert.match(html, new RegExp(`rel="modulepreload" crossorigin href="/assets/${file}-`))
    for (const [link, href] of html.matchAll(/<link rel="(?:modulepreload|stylesheet)" crossorigin href="\/([^"]+)">/g)) {
      assert.ok(existsSync(`dist/client/${href}`), href)
      assert.equal(html.split(link).length, 2, `${href} is listed once`)
    }
    assert.equal(html.replace(/ *<link rel="(?:modulepreload|stylesheet)"[^\n]*\n/g, ''), main.replace(/ *<link rel="(?:modulepreload|stylesheet)"[^\n]*\n/g, ''))
  }
  assert.match(readFileSync('dist/client/sessions.html', 'utf8'), /rel="stylesheet" crossorigin href="\/assets\/SessionsPage-/)
})

test('games outside the library and original texts are small files of their own', () => {
  const read = path => JSON.parse(readFileSync(path, 'utf8'))
  const { library, archived } = splitSeedGames(read('src/data/games.json'))
  assert.ok(library.length > 0 && archived.length > 0)
  for (const game of archived) assert.deepEqual(read(`dist/client/archive/${game.id}.json`).game, JSON.parse(JSON.stringify(game)))
  for (const game of library) assert.ok(!existsSync(`dist/client/archive/${game.id}.json`), game.id)
  const originals = read('src/data/originalGameTexts.json')
  for (const [id, original] of Object.entries(originals)) assert.deepEqual(read(`dist/client/original/${id}.json`), original)
})

test('Cloudflare config serves /api from the Worker with the D1 binding and migrations', () => {
  const config = readFileSync('wrangler.toml', 'utf8')
  assert.match(config, /^main = "src\/server\/entry\.ts"$/m)
  assert.match(config, /^directory = "dist\/client"$/m)
  assert.match(config, /^run_worker_first = \["\/api\/\*"\]$/m)
  assert.match(config, /^not_found_handling = "none"$/m)
  assert.match(config, /^binding = "DB"$/m)
  assert.match(config, /^migrations_dir = "drizzle"$/m)
  assert.match(config, /"nodejs_compat"/)
  assert.doesNotMatch(config, /TRUST_SITES_IDENTITY/)
})

test('Cloudflare entry exports only the fetch handler', () => {
  assert.equal(readFileSync('src/server/entry.ts', 'utf8').match(/^export /gm)?.length, 1)
})

test('ships the finished ØkoJitsu social preview and metadata', () => {
  const html = readFileSync('dist/client/index.html', 'utf8')
  assert.match(html, /property="og:title" content="ØkoJitsu 4Lyfe"/)
  assert.match(html, /property="og:image" content="https:\/\/[^"]+\/og\.png"/)
  assert.match(html, /name="twitter:card" content="summary_large_image"/)
})
