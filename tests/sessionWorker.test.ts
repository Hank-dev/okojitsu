import assert from 'node:assert/strict'
import test from 'node:test'
import type { SessionPlan } from '../src/types.ts'
import { createWorker, type SessionStore } from '../src/server/worker.ts'

const userSession: SessionPlan = {
  id: 'session-user',
  title: 'Saturday class',
  date: '2026-08-23T12:00:00.000Z',
  duration: 18,
  level: 'all-levels',
  focus: 'Guard passing',
  notes: 'Keep it playful.',
  games: [{ gameId: 'guard-game', duration: 6 }],
}

function createMemoryStore(): SessionStore {
  const sessions = new Map([[userSession.id, userSession]])
  return {
    async list() { return [...sessions.values()] },
    async get(id) { return sessions.get(id) ?? null },
    async publishDraft() { throw new Error('Draft publishing is outside this store fixture.') },
    async delete(id) { return sessions.delete(id) },
  }
}

const request = (path: string, init?: RequestInit) => new Request(`https://okojitsu.test${path}`, init)

test('serves the shared class list publicly and protects deletion behind sign-in', async () => {
  let isAdmin = false
  const worker = createWorker({ store: createMemoryStore(), isAdmin: async () => isAdmin } as Parameters<typeof createWorker>[0])

  const initial = await worker.fetch(request('/api/sessions'))
  assert.equal(initial.status, 200)
  assert.deepEqual((await initial.json()).sessions.map((session: SessionPlan) => session.id), ['session-user'])
  assert.equal((await worker.fetch(request('/api/sessions/session-user', { method: 'DELETE' }))).status, 401)

  isAdmin = true
  assert.equal((await worker.fetch(request('/api/sessions/missing', { method: 'DELETE' }))).status, 404)
  assert.equal((await worker.fetch(request('/api/sessions/session-user', { method: 'DELETE' }))).status, 204)
  assert.deepEqual((await (await worker.fetch(request('/api/sessions'))).json()).sessions, [])
})

test('sessions can no longer be created, replaced or imported outside the draft workflow', async () => {
  const worker = createWorker({ store: createMemoryStore(), isAdmin: async () => true } as Parameters<typeof createWorker>[0])
  const body = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(userSession) }
  assert.equal((await worker.fetch(request('/api/sessions', body))).status, 405)
  assert.equal((await worker.fetch(request('/api/sessions/import', body))).status, 405)
  assert.equal((await worker.fetch(request('/api/sessions/session-user', { ...body, method: 'PUT' }))).status, 405)
  assert.equal((await worker.fetch(request('/api/unknown'))).status, 404)
})
