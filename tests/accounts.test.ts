import assert from 'node:assert/strict'
import test from 'node:test'
import worker from '../src/server/worker.ts'
import { D1AccountStore } from '../src/server/accountStore.ts'
import { D1SessionStore } from '../src/server/sessionStore.ts'
import { createBlankSessionDraft, createSessionDraftFromSession } from '../src/sharedSessionDrafts.ts'
import { sqliteDatabase } from './support/sqlite.ts'
import { PasswordAuth } from '../src/server/passwordAuth.ts'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { createLibraryGameFromVariation, createSessionGameVariation } from '../src/sessionGameVariations.ts'
import { createGameDraftFromGame } from '../src/sharedGameDrafts.ts'

function setup() {
  const { db, sqlite } = sqliteDatabase()
  const accounts = new D1AccountStore(db)
  const auth = new PasswordAuth(db)
  const env = { DB: db, OWNER_EMAIL: 'owner@example.test', ASSETS: { fetch: async () => new Response('asset') } }
  const sessionTokens = new Map<string, string>()
  async function call(path: string, { id, method = 'GET', body, origin, headers: extra = {} }: { id?: string; method?: string; body?: unknown; origin?: string; headers?: Record<string, string> } = {}) {
    const headers = new Headers(extra)
    if (id && sessionTokens.has(id)) headers.set('cookie', `__Host-okojitsu_session=${sessionTokens.get(id)}`)
    if (body !== undefined) headers.set('content-type', 'application/json')
    if (origin) headers.set('origin', origin)
    return worker.fetch(new Request(`https://okojitsu.test${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env)
  }
  /** An active account with a signed-in browser session. */
  async function member(id: string, role: 'admin' | 'coach' = 'coach') {
    sqlite.prepare("INSERT INTO accounts (id, name, email, role, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)").run(id, id, `${id}@example.test`, role, new Date().toISOString())
    sessionTokens.set(id, (await auth.session(id))!)
  }
  return { db, sqlite, accounts, auth, call, member }
}

test('the last password-enabled administrator cannot be demoted or disabled', async () => {
  const { accounts, auth } = setup()
  const first = (await accounts.createInvited('First', 'first@example.test', 'admin'))!
  await auth.accept(await auth.invite(first.id), 'a long first test password', 'First')
  const second = (await accounts.createInvited('Second', 'second@example.test', 'admin'))!
  await auth.accept(await auth.invite(second.id), 'a long second test password', 'Second')
  assert.equal(await accounts.update(second.id, 'coach', 'active'), true)
  assert.equal(await accounts.update(first.id, 'coach', 'active'), false)
  assert.equal(await accounts.update(first.id, 'admin', 'disabled'), false)
})

test('ChatGPT identity headers never sign anyone in', async () => {
  const { call, member } = setup()
  await member('old-admin', 'admin')
  const forged = { 'oai-authenticated-user-id': 'old-admin', 'oai-authenticated-user-email': 'old-admin@example.test' }
  const account = await (await call('/api/account', { headers: forged })).json()
  assert.equal(account.user, null)
  assert.equal(account.isAdmin, false)
  assert.equal((await call('/api/accounts', { headers: forged })).status, 403)
})

test('coach access is checked on every request and ends when the account is disabled', async () => {
  const { call, member } = setup()
  await member('admin', 'admin'); await member('coach')
  assert.equal((await call('/api/session-drafts', { id: 'coach' })).status, 200)
  assert.equal((await call('/api/accounts', { id: 'coach' })).status, 403)
  assert.equal((await call('/api/accounts', { id: 'coach', method: 'PATCH', body: { id: 'coach', role: 'admin', status: 'active' } })).status, 403)
  assert.equal((await call('/api/accounts', { id: 'admin', method: 'PATCH', body: { id: 'coach', role: 'coach', status: 'disabled' } })).status, 200)
  assert.equal((await call('/api/session-drafts', { id: 'coach' })).status, 401)
})

test('drafts remain private, published sessions retain their owner, copies belong to the copying coach', async () => {
  const { call, member } = setup()
  await member('alice'); await member('bob'); await member('admin', 'admin')
  const draft = createBlankSessionDraft('alice-draft')
  draft.session.games = [{ gameId: 'test-game', duration: 5 }]
  draft.session.duration = 5
  draft.ownerId = 'bob'; draft.session.ownerId = 'bob'; draft.session.ownerName = 'Spoofed'
  const created = await call('/api/session-drafts', { id: 'alice', method: 'POST', body: draft })
  assert.equal(created.status, 201)
  assert.equal((await created.json()).draft.ownerId, 'alice')
  assert.equal((await (await call('/api/session-drafts', { id: 'bob' })).json()).drafts.length, 0)
  for (const method of ['GET', 'PATCH', 'DELETE']) assert.equal((await call('/api/session-drafts/alice-draft', { id: 'bob', method })).status, 404)
  assert.equal((await call('/api/session-drafts/alice-draft/publish', { id: 'bob', method: 'POST' })).status, 404)
  assert.equal((await call('/api/session-drafts/alice-draft', { id: 'admin' })).status, 200)
  assert.equal((await call('/api/session-drafts/alice-draft', { id: 'alice', method: 'PATCH', body: { patches: [{ path: 'ownerId', value: 'bob' }] } })).status, 400)
  const published = await call('/api/session-drafts/alice-draft/publish', { id: 'alice', method: 'POST' })
  assert.equal(published.status, 201)
  const session = (await published.json()).session
  assert.equal(session.ownerId, 'alice'); assert.equal(session.ownerName, 'alice')
  assert.equal((await call(`/api/sessions/${session.id}`, { id: 'bob', method: 'DELETE' })).status, 403)
  assert.equal((await call('/api/session-drafts', { id: 'bob', method: 'POST', body: createSessionDraftFromSession('steal', session, 'replace') })).status, 403)
  const copy = await call('/api/session-drafts', { id: 'bob', method: 'POST', body: createSessionDraftFromSession('copy', session) })
  assert.equal(copy.status, 201)
  assert.equal((await copy.json()).draft.session.ownerId, 'bob')
  const ownEdit = await call('/api/session-drafts', { id: 'alice', method: 'POST', body: createSessionDraftFromSession('own-edit', session, 'replace') })
  assert.equal(ownEdit.status, 201)
  assert.equal((await ownEdit.json()).draft.session.ownerId, 'alice')
  assert.equal((await call(`/api/sessions/${session.id}`, { id: 'alice', method: 'DELETE' })).status, 204)
})

test('coaches cannot modify the shared library, categories or admin data', async () => {
  const { call, member } = setup(); await member('coach')
  for (const [path, method] of [['/api/games/example', 'DELETE'], ['/api/games/beginner-feet-off', 'PATCH'], ['/api/games/bulk', 'PUT'], ['/api/categories', 'POST'], ['/api/categories/guard', 'DELETE'], ['/api/game-drafts', 'POST']]) {
    const response = await call(path, { id: 'coach', method, body: {} })
    assert.ok([401, 403].includes(response.status), `${method} ${path}: ${response.status}`)
  }
  assert.equal((await call('/api/sessions')).status, 200)
  assert.equal((await call('/api/games')).status, 200)
})

test('coaches can publish session adjustments but cannot publish them to the shared game library', async () => {
  const { call, member } = setup()
  await member('alice'); await member('bob')
  const original = SEED_GAMES[0]
  const variation = createSessionGameVariation(original)
  variation.title = 'Alice session variation'
  const draft = createBlankSessionDraft('alice-variation')
  draft.session.games = [{ gameId: original.id, duration: 7, variation }]
  draft.session.duration = 7
  assert.equal((await call('/api/session-drafts', { id: 'alice', method: 'POST', body: draft })).status, 201)
  assert.equal((await call('/api/session-drafts/alice-variation', { id: 'bob', method: 'PATCH', body: { patches: [{ path: 'games', value: draft.session.games }] } })).status, 404)
  const result = await call('/api/session-drafts/alice-variation/publish', { id: 'alice', method: 'POST' })
  assert.equal(result.status, 201)
  assert.equal((await result.json()).session.games[0].variation.title, variation.title)
  const games = (await (await call('/api/games')).json()).games
  assert.equal(games.some((game: { id: string }) => game.id === variation.id), false)
  assert.ok([401, 403].includes((await call('/api/game-drafts', { id: 'alice', method: 'POST', body: {} })).status))
})

test('admins publish a session variation as a distinct library game, retaining its player and shared cues', async () => {
  const { call, member } = setup()
  await member('admin', 'admin')
  const original = SEED_GAMES[0]
  const before = structuredClone(original)
  const variation = createSessionGameVariation(original)
  variation.title = 'Independent library variation'
  variation.taskFocus = ['Choose connections together']
  variation.players[0].taskFocus = ['Keep the near elbow connected']
  const draft = createGameDraftFromGame('variation-library-draft', createLibraryGameFromVariation(variation), 'create', null)
  assert.equal((await call('/api/game-drafts', { id: 'admin', method: 'POST', body: draft })).status, 201)
  const response = await call('/api/game-drafts/variation-library-draft/publish', { id: 'admin', method: 'POST' })
  assert.equal(response.status, 201)
  const game = (await response.json()).game
  assert.notEqual(game.id, original.id)
  assert.notEqual(game.id, variation.id)
  assert.deepEqual(game.taskFocus, variation.taskFocus)
  assert.deepEqual(game.players[0].taskFocus, variation.players[0].taskFocus)
  const games = (await (await call('/api/games')).json()).games
  assert.deepEqual(games.find((entry: { id: string }) => entry.id === game.id), game)
  assert.deepEqual(original, before)
})

test('ownerless sessions and drafts remain admin managed and cross-site writes are rejected', async () => {
  const { call, member, sqlite, db } = setup(); await member('coach'); await member('admin', 'admin')
  const old = createBlankSessionDraft('old-draft')
  sqlite.prepare('INSERT INTO session_drafts (id,payload_json,revision,created_at,updated_at) VALUES (?,?,?,?,?)').run(old.id, JSON.stringify(old), 0, old.createdAt, old.updatedAt)
  assert.equal((await call('/api/session-drafts/old-draft', { id: 'coach' })).status, 404)
  assert.equal((await call('/api/session-drafts/old-draft', { id: 'admin' })).status, 200)
  await new D1SessionStore(db).create({ id: 'ownerless', title: 'Old class', date: '2026-08-23', duration: 6, level: 'beginner', focus: '', notes: '', games: [{ gameId: 'test-game', duration: 6 }] })
  assert.equal((await call('/api/sessions/ownerless', { id: 'coach', method: 'DELETE' })).status, 403)
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'coach@example.test', password: 'x' }, origin: 'https://evil.test' })).status, 403)
  assert.equal((await call('/api/sessions/ownerless', { id: 'admin', method: 'DELETE', origin: 'https://evil.test' })).status, 403)
})

test('sign-out ends the session and returns to the account page', async () => {
  const { call, member } = setup()
  await member('coach')
  const response = await call('/api/account/sign-out', { id: 'coach', method: 'POST' })
  assert.equal(response.status, 303)
  assert.equal(response.headers.get('location'), '/?account=1')
  assert.match(response.headers.get('set-cookie')!, /Max-Age=0/)
  assert.equal((await (await call('/api/account', { id: 'coach' })).json()).user, null)
})
