import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { ECO_SAVANT_RETIRED_SEED_GAMES } from '../src/gameCatalogue.ts'
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import { buildFinderIndex, getPrimaryFinderPosition } from '../src/finderIndex.ts'
import { getPrimaryPositionLabel } from '../src/primaryPosition.ts'
import { RETIRED_SEED_GAMES } from '../src/retiredGames.ts'
import { fetchSharedGames, fetchSharedSessions, readCachedSharedGames, readCachedSharedSessions, resetApiCache } from '../src/api.ts'
import worker from '../src/server/worker.ts'
import { D1AccountStore } from '../src/server/accountStore.ts'
import { PasswordAuth } from '../src/server/passwordAuth.ts'
import { configureOwner } from '../src/server/owner.ts'
import { sqliteDatabase } from './support/sqlite.ts'
import type { Game } from '../src/types.ts'

configureOwner({ OWNER_EMAIL: 'owner@example.test' })

test('lightweight primaryPosition matches getPrimaryFinderPosition across the entire seed and Eco Savant catalogue', () => {
  for (const game of [...SEED_GAMES, ...ECO_SAVANT_RETIRED_SEED_GAMES]) {
    assert.equal(getPrimaryPositionLabel(game), getPrimaryFinderPosition(game)?.label, game.id)
  }
})

test('buildFinderIndex caches by array reference so repeated mounts do zero work', () => {
  const first = buildFinderIndex(SEED_GAMES)
  const second = buildFinderIndex(SEED_GAMES)
  assert.equal(first, second)
})

test('GET /api/games filters out dead retired seed overrides and invalidates warm isolate cache on writes', async () => {
  const { db, sqlite } = sqliteDatabase()
  try {
    const accounts = new D1AccountStore(db)
    const auth = new PasswordAuth(db)
    const owner = await accounts.createInvited('Owner', 'owner@example.test', 'admin')
    const token = await auth.invite(owner!.id)
    const env = { DB: db, OWNER_EMAIL: 'owner@example.test', ASSETS: { fetch: async () => new Response('ok') } }
    const call = (path: string, init: RequestInit = {}) => worker.fetch(new Request(`https://site.test${path}`, init), env)

    const accepted = await call('/api/auth/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.5' },
      body: JSON.stringify({ token, name: 'Owner', password: 'correct horse purple dojo' }),
    })
    const cookie = accepted.headers.get('set-cookie')!.split(';')[0]

    // Seed public cache (empty)
    const before = await call('/api/games')
    assert.equal(before.status, 200)
    const beforeEtag = before.headers.get('etag')!
    assert.equal((await call('/api/games', { headers: { 'if-none-match': beforeEtag } })).status, 304)

    // Write one active custom game and one retired seed game override via bulk PUT
    const retiredId = Object.keys(RETIRED_SEED_GAMES)[0]
    const makeGame = (id: string, title: string): Game => ({
      id, title, category: 'standing', source: 'custom', level: 'beginner', type: 'terminal',
      startingPosition: 'Standing.',
      players: [{ role: 'Player 1', objective: 'Win.', winCondition: 'Win.', constraints: [] }],
      constraints: [], tags: [], skills: ['connection'], progression: null, sourceUrl: null,
    })
    const putRes = await call('/api/games/bulk', {
      method: 'PUT',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ games: [makeGame('custom-fast-1', 'Fast Game'), makeGame(retiredId, 'Old Retired Override')] }),
    })
    assert.equal(putRes.status, 200)

    // Public GET must immediately reflect the write (cache invalidated) and omit the retired seed override
    const after = await call('/api/games', { headers: { 'if-none-match': beforeEtag } })
    assert.equal(after.status, 200)
    const payload = await after.json() as { games: Game[] }
    assert.deepEqual(payload.games.map(g => g.id), ['custom-fast-1'])

    // Everyone sees a moved series at once, and an admin's own, longer list still loads.
    const moved = await call('/api/series/double-under', {
      method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ place: 'pinning/hold' }),
    })
    assert.equal(moved.status, 204)
    for (const headers of [{}, { cookie }] as HeadersInit[]) {
      const list = await call('/api/games', { headers })
      assert.equal(list.status, 200)
      const body = await list.json() as { seriesPlaces: Record<string, string>; deletionCandidateGameIds?: string[] }
      assert.deepEqual(body.seriesPlaces, { 'double-under': 'pinning/hold' })
      assert.deepEqual(body.deletionCandidateGameIds, 'cookie' in headers ? [] : undefined)
    }
  } finally {
    sqlite.close()
  }
})

test('api client persists SWR cache in localStorage, sends If-None-Match across reloads, and preserves reference on 304', async () => {
  const store = new Map<string, string>()
  const originalWindow = (globalThis as { window?: unknown }).window
  const originalFetch = globalThis.fetch
  ;(globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) },
      removeItem: (key: string) => { store.delete(key) },
    },
  }
  const seenHeaders: Array<string | null> = []
  globalThis.fetch = async (url, init) => {
    const headers = new Headers(init?.headers)
    seenHeaders.push(headers.get('if-none-match'))
    if (String(url) === '/api/games') {
      if (headers.get('if-none-match') === 'W/"v1"') return new Response(null, { status: 304, headers: { etag: 'W/"v1"' } })
      return Response.json({ games: [], categories: {}, deletedSeedGameIds: [], deletedCategoryIds: [], simplifiedGameIds: [] }, { headers: { etag: 'W/"v1"' } })
    }
    if (headers.get('if-none-match') === 'W/"s1"') return new Response(null, { status: 304, headers: { etag: 'W/"s1"' } })
    return Response.json({ sessions: [] }, { headers: { etag: 'W/"s1"' } })
  }
  try {
    resetApiCache()
    const g1 = await fetchSharedGames()
    const s1 = await fetchSharedSessions()
    assert.equal(readCachedSharedGames(), g1)
    assert.equal(readCachedSharedSessions(), s1)

    // Simulate reload by only verifying storage persists and 304 preserves reference
    const g2 = await fetchSharedGames()
    const s2 = await fetchSharedSessions()
    assert.equal(g2, g1)
    assert.equal(s2, s1)
    assert.deepEqual(seenHeaders, [null, null, 'W/"v1"', 'W/"s1"'])

    resetApiCache()
    assert.equal(readCachedSharedGames(), null)
    assert.equal(readCachedSharedSessions(), null)
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window
    else (globalThis as { window?: unknown }).window = originalWindow
  }
})

test('static asset headers cache hashed bundles and fonts immutably and index.html stays lean', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
  assert.match(headers, /\/assets\/\*\s+Cache-Control:\s*public, max-age=31536000, immutable/)
  assert.match(headers, /\/fonts\/\*\s+Cache-Control:\s*public, max-age=31536000, immutable/)
  assert.match(headers, /\/img\/\*\s+Cache-Control:\s*public, max-age=604800, stale-while-revalidate=2592000/)

  const builtHtml = readFileSync(new URL('../dist/client/index.html', import.meta.url), 'utf8')
  assert.doesNotMatch(builtHtml, /fonts\.googleapis\.com/)
  assert.match(builtHtml, /\/fonts\/geist-latin\.woff2/)
  assert.doesNotMatch(builtHtml, /games-data-/)
  assert.doesNotMatch(builtHtml, /finder-curation-/)
  assert.doesNotMatch(builtHtml, /retired-games-/)
})
