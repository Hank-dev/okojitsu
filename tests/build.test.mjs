import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

test('builds the static app into dist/client for Cloudflare assets', () => {
  assert.equal(existsSync('dist/client/index.html'), true)
  assert.equal(existsSync('dist/client/og.png'), true)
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
