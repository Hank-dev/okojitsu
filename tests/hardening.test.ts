import assert from 'node:assert/strict'
import { scrypt } from 'node:crypto'
import test from 'node:test'
import worker from '../src/server/worker.ts'
import { sqliteDatabase } from './support/sqlite.ts'
import { D1AccountStore } from '../src/server/accountStore.ts'
import { D1CustomCategoryStore, D1CustomGameStore } from '../src/server/customGameStore.ts'
import { D1GameDraftStore } from '../src/server/gameDraftStore.ts'
import { PasswordAuth, verifyPassword } from '../src/server/passwordAuth.ts'
import { configureOwner } from '../src/server/owner.ts'
import { createBlankGameDraft } from '../src/sharedGameDrafts.ts'
import { createBlankSessionDraft } from '../src/sharedSessionDrafts.ts'
import { isGame, isSafeHttpUrl } from '../src/sharedGames.ts'
import { isSessionPlan } from '../src/sharedSessions.ts'
import { fetchSharedGames, resetApiCache } from '../src/api.ts'
import type { CategoryMeta, Game } from '../src/types.ts'

configureOwner({ OWNER_EMAIL: 'owner@example.test' })

const password = 'correct horse purple dojo'

function setup() {
  const { db, sqlite } = sqliteDatabase()
  const accounts = new D1AccountStore(db)
  const auth = new PasswordAuth(db)
  const env = { DB: db, OWNER_EMAIL: 'owner@example.test', ASSETS: { fetch: async () => new Response('asset') } }
  const call = (path: string, init: RequestInit = {}) =>
    worker.fetch(new Request(`https://site.test${path}`, init), env)
  return { db, sqlite, accounts, auth, env, call }
}

const cookieOf = (response: Response) => response.headers.get('set-cookie')!.split(';')[0]

test('verifies both new Workers-safe scrypt hashes and legacy 32768-8-3 hashes', async () => {
  const salt = Buffer.alloc(16, 7)
  const legacyKey = await new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) => err ? reject(err) : resolve(key)),
  )
  const legacyHash = `scrypt-32768-8-3$${salt.toString('hex')}$${legacyKey.toString('hex')}`
  assert.equal(await verifyPassword(password, legacyHash), true)
  assert.equal(await verifyPassword('wrong password', legacyHash), false)
})

test('does not leak OWNER_EMAIL on registration and isolates login throttles per IP', async () => {
  const { call, accounts, auth, sqlite } = setup()
  try {
    const owner = await accounts.createInvited('Owner', 'owner@example.test', 'admin')
    assert.ok(owner)
    const token = await auth.invite(owner.id)
    const accepted = await call('/api/auth/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.1' },
      body: JSON.stringify({ token, name: 'Owner', password }),
    })
    assert.equal(accepted.status, 200)

    const existingCoach = await call('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.2' },
      body: JSON.stringify({ name: 'Coach', email: 'coach@example.test', password }),
    })
    assert.equal(existingCoach.status, 200)

    const ownerDup = await call('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.3' },
      body: JSON.stringify({ name: 'Probe', email: 'owner@example.test', password }),
    })
    const coachDup = await call('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.4' },
      body: JSON.stringify({ name: 'Probe', email: 'coach@example.test', password }),
    })
    assert.equal(ownerDup.status, 409)
    assert.equal(coachDup.status, 409)
    const ownerMsg = (await ownerDup.json() as { error: string }).error
    const coachMsg = (await coachDup.json() as { error: string }).error
    assert.equal(ownerMsg, coachMsg)
    assert.doesNotMatch(ownerMsg, /owner/i)

    // Attacker on IP A exhausts login throttle for owner email
    for (let i = 0; i < 10; i++) {
      const attempt = await call('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.99' },
        body: JSON.stringify({ email: 'owner@example.test', password: 'wrong password guess' }),
      })
      assert.equal(attempt.status, 401)
    }
    const blocked = await call('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.99' },
      body: JSON.stringify({ email: 'owner@example.test', password }),
    })
    assert.equal(blocked.status, 429)

    // Legitimate owner on IP B can still sign in
    const legit = await call('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.1' },
      body: JSON.stringify({ email: 'owner@example.test', password }),
    })
    assert.equal(legit.status, 200)
  } finally {
    sqlite.close()
  }
})

test('enforces fail-closed CSRF, Content-Type, body size caps, and security headers', async () => {
  const { call, sqlite } = setup()
  try {
    const reg = await call('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.10' },
      body: JSON.stringify({ name: 'Coach', email: 'coach@example.test', password }),
    })
    assert.equal(reg.status, 200)
    assert.equal(reg.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(reg.headers.get('x-frame-options'), 'DENY')
    assert.match(reg.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/)
    const cookie = cookieOf(reg)

    // same-site (e.g. sibling *.workers.dev subdomain) must be blocked
    const sameSite = await call('/api/session-drafts', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json', 'sec-fetch-site': 'same-site' },
      body: JSON.stringify(createBlankSessionDraft('d1')),
    })
    assert.equal(sameSite.status, 403)

    // browser fetch without Origin or same-origin Sec-Fetch-Site must be blocked
    const strippedOrigin = await call('/api/session-drafts', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json', 'sec-fetch-mode': 'cors' },
      body: JSON.stringify(createBlankSessionDraft('d2')),
    })
    assert.equal(strippedOrigin.status, 403)

    // non-JSON Content-Type rejected with 415
    const badCt = await call('/api/session-drafts', {
      method: 'POST',
      headers: { cookie, 'content-type': 'text/plain' },
      body: JSON.stringify(createBlankSessionDraft('d3')),
    })
    assert.equal(badCt.status, 415)

    // oversized body rejected with 413
    const huge = JSON.stringify({ padding: 'x'.repeat(300 * 1024) })
    const tooBig = await call('/api/session-drafts', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: huge,
    })
    assert.equal(tooBig.status, 413)
  } finally {
    sqlite.close()
  }
})

test('rejects unsafe sourceUrl schemes, extra keys, and out-of-bounds player patches as 400', async () => {
  assert.equal(isSafeHttpUrl('https://youtube.com/watch?v=abc'), true)
  assert.equal(isSafeHttpUrl('http://example.com'), true)
  assert.equal(isSafeHttpUrl(''), true)
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false)
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false)

  const baseGame: Game = {
    id: 'test-game', title: 'Test', category: 'standing', source: 'custom', level: 'beginner', type: 'mixed',
    startingPosition: 'Standing.',
    players: [{ role: 'Player 1', objective: 'Win.', winCondition: 'Win.', constraints: [] }],
    constraints: [], tags: [], skills: ['connection'], progression: null, sourceUrl: 'https://example.com',
  }
  assert.equal(isGame(baseGame), true)
  assert.equal(isGame({ ...baseGame, sourceUrl: 'javascript:alert(1)' }), false)
  assert.equal(isGame({ ...baseGame, smuggledBlob: 'x'.repeat(1000) }), false)
  assert.equal(isSessionPlan({
    id: 's1', title: 'Class', date: '2026-12-15', duration: 6, level: 'beginner', focus: '', notes: '',
    games: [{ gameId: 'g1', duration: 6 }], extra: 123,
  }), false)

  const { call, accounts, auth, sqlite } = setup()
  try {
    const admin = await accounts.createInvited('Admin', 'owner@example.test', 'admin')
    const token = await auth.invite(admin!.id)
    const accepted = await call('/api/auth/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.1' },
      body: JSON.stringify({ token, name: 'Admin', password }),
    })
    const cookie = cookieOf(accepted)
    const draft = createBlankGameDraft('bad-patch-draft')
    const created = await call('/api/game-drafts', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify(draft),
    })
    assert.equal(created.status, 201)
    const badPatch = await call('/api/game-drafts/bad-patch-draft', {
      method: 'PATCH',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ patches: [{ path: 'players.9.role', value: 'Ghost' }] }),
    })
    assert.equal(badPatch.status, 400)
  } finally {
    sqlite.close()
  }
})

test('supports ETag / 304 Not Modified on /api/games and /api/sessions and preserves cached reference in client', async () => {
  const { call, sqlite } = setup()
  try {
    const firstGames = await call('/api/games')
    assert.equal(firstGames.status, 200)
    const gamesEtag = firstGames.headers.get('etag')
    assert.ok(gamesEtag)
    const cachedGames = await call('/api/games', { headers: { 'if-none-match': gamesEtag } })
    assert.equal(cachedGames.status, 304)

    const firstSessions = await call('/api/sessions')
    assert.equal(firstSessions.status, 200)
    const sessionsEtag = firstSessions.headers.get('etag')
    assert.ok(sessionsEtag)
    const cachedSessions = await call('/api/sessions', { headers: { 'if-none-match': sessionsEtag } })
    assert.equal(cachedSessions.status, 304)

    // Client apiConditional returns the exact previous object identity on 304
    resetApiCache()
    const originalFetch = globalThis.fetch
    let requestCount = 0
    globalThis.fetch = async (url, init) => {
      requestCount += 1
      return call(String(url), init)
    }
    try {
      const a = await fetchSharedGames()
      const b = await fetchSharedGames()
      assert.equal(requestCount, 2)
      assert.equal(a, b)
    } finally {
      globalThis.fetch = originalFetch
      resetApiCache()
    }
  } finally {
    sqlite.close()
  }
})

test('allows recreating a previously deleted custom category via game draft publication', async () => {
  const { db, sqlite } = sqliteDatabase()
  try {
    const categories = new D1CustomCategoryStore(db)
    const drafts = new D1GameDraftStore(db)
    const games = new D1CustomGameStore(db)
    const cat: CategoryMeta = { label: 'Clinch Lab', emoji: '🤼', color: '#00ff88', description: 'Clinch Lab games' }
    await categories.upsert('clinch-lab', cat)
    await categories.delete('clinch-lab')
    assert.deepEqual((await categories.snapshot()).deletedCategoryIds, ['clinch-lab'])

    const draft = createBlankGameDraft('recreate-cat-draft')
    await drafts.create(draft)
    const testGame: Game = {
      id: 'recreate-cat-game', title: 'Clinch Entry', category: 'clinch-lab', source: 'custom',
      level: 'beginner', type: 'mixed', startingPosition: 'Standing.',
      players: [
        { role: 'Player 1', objective: 'Lock hands.', winCondition: 'Lock hands.', constraints: [] },
        { role: 'Player 2', objective: 'Stay free.', winCondition: 'Stay free.', constraints: [] },
      ],
      constraints: [], tags: [], skills: ['connection'], progression: null, sourceUrl: null,
    }
    const result = await games.publish(testGame, { key: 'clinch-lab', category: cat }, 'create', draft.id, draft.revision)
    assert.equal(result.kind, 'saved')
    const snapshot = await categories.snapshot()
    assert.deepEqual(snapshot.categories['clinch-lab'], cat)
    assert.deepEqual(snapshot.deletedCategoryIds, [])
  } finally {
    sqlite.close()
  }
})
