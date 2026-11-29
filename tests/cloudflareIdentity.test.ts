import assert from 'node:assert/strict'
import test from 'node:test'
import worker from '../src/server/worker.ts'
import { D1AccountStore } from '../src/server/accountStore.ts'
import { sqliteDatabase } from './support/sqlite.ts'

// On Cloudflare nothing strips oai-* headers, so a forged header must never
// sign anyone in, even for an existing account that never set a password.
test('ChatGPT identity headers are ignored unless TRUST_SITES_IDENTITY is set', async () => {
  const { db } = sqliteDatabase()
  const accounts = new D1AccountStore(db)
  await accounts.request({ id: 'old-admin', email: 'old-admin@example.test', name: 'Old admin' })
  assert.equal(await accounts.update('old-admin', 'admin', 'active'), true)

  const forged = { 'oai-authenticated-user-id': 'old-admin', 'oai-authenticated-user-email': 'old-admin@example.test' }
  const env = { DB: db, OWNER_EMAIL: 'owner@example.test', ASSETS: { fetch: async () => new Response('asset') } }
  const account = await (await worker.fetch(new Request('https://okojitsu.test/api/account', { headers: forged }), env)).json()
  assert.equal(account.user, null)
  assert.equal(account.isAdmin, false)
  assert.equal((await worker.fetch(new Request('https://okojitsu.test/api/accounts', { headers: forged }), env)).status, 403)

  const trusted = await (await worker.fetch(new Request('https://okojitsu.test/api/account', { headers: forged }), { ...env, TRUST_SITES_IDENTITY: 'true' })).json()
  assert.equal(trusted.user?.id, 'old-admin')
})
