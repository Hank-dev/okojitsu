import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError, deleteSharedSession, fetchSharedGames, gameDrafts, sessionDrafts } from '../src/api.ts'
import { createBlankGameDraft } from '../src/sharedGameDrafts.ts'
import { createBlankSessionDraft } from '../src/sharedSessionDrafts.ts'

async function withFetch(handler: (url: string, init: RequestInit) => Response, run: (calls: [string, RequestInit][]) => Promise<void>) {
  const original = globalThis.fetch
  const calls: [string, RequestInit][] = []
  globalThis.fetch = async (url, init) => { calls.push([String(url), init ?? {}]); return handler(String(url), init ?? {}) }
  try { await run(calls) } finally { globalThis.fetch = original }
}

test('every draft operation uses same-origin credentials, encoded ids and the response envelope', async () => {
  const gameDraft = createBlankGameDraft('draft 1')
  const sessionDraft = createBlankSessionDraft('session-draft')
  await withFetch((url, init) => {
    if (init.method === 'DELETE') return new Response(null, { status: 204 })
    if (url.endsWith('/publish')) return Response.json(url.startsWith('/api/game') ? { game: gameDraft.game } : { session: sessionDraft.session }, { status: 201 })
    if (url === '/api/game-drafts' && init.method === 'GET') return Response.json({ drafts: [] })
    return Response.json({ draft: url.startsWith('/api/game') ? gameDraft : sessionDraft })
  }, async calls => {
    assert.deepEqual(await gameDrafts.list(), [])
    assert.deepEqual(await gameDrafts.create(gameDraft), gameDraft)
    assert.deepEqual(await gameDrafts.get('draft 1'), gameDraft)
    assert.deepEqual(await gameDrafts.patch('draft 1', [{ path: 'title', value: 'Turtle Circle' }]), gameDraft)
    assert.deepEqual(await gameDrafts.publish('draft 1'), gameDraft.game)
    assert.equal(await gameDrafts.remove('draft 1'), undefined)
    assert.deepEqual(await sessionDrafts.publish('session-draft'), sessionDraft.session)
    assert.deepEqual(calls.map(([url, init]) => [url, init.method, init.credentials]), [
      ['/api/game-drafts', 'GET', 'same-origin'],
      ['/api/game-drafts', 'POST', 'same-origin'],
      ['/api/game-drafts/draft%201', 'GET', 'same-origin'],
      ['/api/game-drafts/draft%201', 'PATCH', 'same-origin'],
      ['/api/game-drafts/draft%201/publish', 'POST', 'same-origin'],
      ['/api/game-drafts/draft%201', 'DELETE', 'same-origin'],
      ['/api/session-drafts/session-draft/publish', 'POST', 'same-origin'],
    ])
    assert.deepEqual(JSON.parse(String(calls[3][1].body)), { patches: [{ path: 'title', value: 'Turtle Circle' }] })
  })
})

test('a failed request throws the server message and status', async () => {
  await withFetch(() => Response.json({ error: 'The draft is being published.' }, { status: 409 }), async () => {
    await assert.rejects(sessionDrafts.patch('draft', []), error => error instanceof ApiError && error.message === 'The draft is being published.' && error.status === 409)
  })
  await withFetch(() => new Response('not json', { status: 502 }), async () => {
    await assert.rejects(deleteSharedSession('class'), error => error instanceof ApiError && error.status === 502 && /Unable to reach/.test(error.message))
  })
  await withFetch(() => new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html' } }), async () => {
    await assert.rejects(fetchSharedGames(), error => error instanceof ApiError && error.status === 200 && /Unable to reach/.test(error.message))
  })
  await withFetch(() => Response.json({ games: [], categories: {}, deletedSeedGameIds: [], deletedCategoryIds: [] }), async calls => {
    assert.deepEqual((await fetchSharedGames()).games, [])
    assert.equal(calls[0][0], '/api/games')
  })
})
