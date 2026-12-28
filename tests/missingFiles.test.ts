import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../src/server/worker.ts'

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')

function site() {
  const asked: string[] = []
  const env = { ASSETS: { fetch: async (request: Request) => { asked.push(new URL(request.url).pathname); return new Response('<!doctype html>') } } }
  return { asked, get: (path: string) => worker.fetch(new Request(`https://example.test${path}`), env as unknown as Parameters<typeof worker.fetch>[1]) }
}

test('a missing static file is an uncached 404, never a page', async () => {
  const { asked, get } = site()
  for (const path of ['/assets/BuilderPage-gone.js', '/fonts/gone.woff2', '/img/gone.avif', '/audio/gone.wav', '/archive/gone.json']) {
    const response = await get(path)
    assert.equal(response.status, 404, path)
    assert.equal(response.headers.get('Cache-Control'), 'no-store', path)
    assert.doesNotMatch(await response.text(), /doctype/)
  }
  assert.deepEqual(asked, [])
})

test('client-side routes get the HTML of their page', async () => {
  const { asked, get } = site()
  for (const path of ['/builder', '/library/some-game', '/sessions/abc?run=1', '/theory/some-article']) assert.equal((await get(path)).status, 200, path)
  assert.deepEqual(asked, ['/', '/library', '/sessions', '/'])
})

test('only whole pages reload themselves; dialogs and prefetching never do', () => {
  const app = read('App.tsx')
  assert.doesNotMatch(app, /= lazy\(/)
  assert.match(app, /<LoadErrorBoundary key=\{page\}/)
  for (const file of ['LazyGameForm.tsx', 'LazyGameDetailModal.tsx']) {
    assert.match(read(file), /<LoadErrorBoundary [^>]*onClose=\{props\.onClose\}/)
    assert.doesNotMatch(read(file), /lazyPage|reloadOnce/)
  }
})

test('the game editor loads with the page, so a deploy cannot take it away from an open tab', () => {
  assert.match(read('LibraryPage.tsx'), /if \(isAdmin\) preloadGameForm\(\)/)
  assert.match(read('BuilderPage.tsx'), /useEffect\(preloadGameForm, \[\]\)/)
})
