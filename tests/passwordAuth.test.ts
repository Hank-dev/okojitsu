import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src/server/worker.ts'
import { sqliteDatabase } from './support/sqlite.ts'
import { D1AccountStore } from '../src/server/accountStore.ts'
import { PasswordAuth, hashPassword, verifyPassword } from '../src/server/passwordAuth.ts'
import { createBlankSessionDraft } from '../src/sharedSessionDrafts.ts'
import type { D1Database, D1Statement } from '../src/server/sessionStore.ts'
import { configureOwner } from '../src/server/owner.ts'
configureOwner({ OWNER_EMAIL: 'owner@example.test' })

const password = 'correct horse purple dojo'
function setup() {
  const { db, sqlite } = sqliteDatabase()
  const accounts = new D1AccountStore(db), auth = new PasswordAuth(db)
  const env = { DB: db, OWNER_EMAIL: 'owner@example.test', TRUST_SITES_IDENTITY: 'true', ADMIN_PASSWORD: 'old-admin', ADMIN_SESSION_SECRET: 'local-test-secret', ASSETS: { fetch: async () => new Response('asset') } }
  const call = (path: string, body?: unknown, cookie = '', extra: Record<string, string> = {}) => worker.fetch(new Request(`https://site.test${path}`, {
    method: body === undefined ? 'GET' : 'POST', headers: { cookie, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.10', ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), env)
  const invite = async (email = 'coach@example.test', role: 'admin' | 'coach' = 'coach') => {
    const user = await accounts.createInvited('Coach', email, role)
    return { user, token: await auth.invite(user.id) }
  }
  return { db, sqlite, accounts, auth, call, invite }
}
const cookieOf = (response: Response) => response.headers.get('set-cookie')!.split(';')[0]

// D1 serializes writes, but another request can commit between a target read
// and a later transaction. Return the real SQLite snapshot after that commit.
function afterAccountRead(db: D1Database, accountId: string, commit: () => Promise<void>, queryPrefix = 'SELECT id, name, email, role, status FROM accounts WHERE id = ?'): D1Database {
  const rawStatements = new WeakMap<D1Statement, D1Statement>()
  let pending = true
  return {
    prepare(query) {
      const raw = db.prepare(query)
      let values: unknown[] = []
      const statement: D1Statement = {
        bind(...args) { values = args; raw.bind(...args); return statement },
        async all<T>() {
          const snapshot = await raw.all<T>()
          if (pending && query.startsWith(queryPrefix) && values[0] === accountId) {
            pending = false
            await commit()
          }
          return snapshot
        },
        run: () => raw.run(),
      }
      rawStatements.set(statement, raw)
      return statement
    },
    batch: statements => db.batch(statements.map(statement => rawStatements.get(statement) ?? statement)),
  }
}

function beforeSessionInsertion(db: D1Database, commit: () => Promise<void>): D1Database {
  const sessionStatements = new WeakSet<D1Statement>()
  let pending = true
  return {
    prepare(query) {
      const statement = db.prepare(query)
      if (query.startsWith('INSERT INTO account_sessions')) sessionStatements.add(statement)
      return statement
    },
    async batch(statements) {
      if (pending && statements.some(statement => sessionStatements.has(statement))) {
        pending = false
        await commit()
      }
      return db.batch(statements)
    },
  }
}

test('passwords are salted and verified with native scrypt', async () => {
  const a = await hashPassword(password), b = await hashPassword(password)
  assert.notEqual(a, b); assert.ok(!a.includes(password))
  assert.equal(await verifyPassword(password, a), true)
  assert.equal(await verifyPassword('incorrect password', a), false)
  assert.equal(await verifyPassword(password), false)
})

test('invited coach signs in with email alone and retains ownership protections', async () => {
  const { call, invite, sqlite } = setup(); const { user, token } = await invite()
  assert.equal((await call('/api/auth/invite', { name: 'Attacker', email: 'attacker@example.test', role: 'admin' })).status, 403)
  assert.equal((await call('/api/auth/accept', { token, name: 'Coach', password: 'short' })).status, 400)
  const accepted = await call('/api/auth/accept', { token, name: 'Coach', password, role: 'admin' })
  assert.equal(accepted.status, 200)
  assert.match(accepted.headers.get('set-cookie')!, /HttpOnly; Secure; SameSite=Lax/)
  const cookie = cookieOf(accepted)
  const account = await (await call('/api/account', undefined, cookie)).json()
  assert.equal(account.user.id, user.id); assert.equal(account.user.role, 'coach'); assert.equal(account.authMethod, 'password')
  assert.equal((await call('/api/session-drafts', createBlankSessionDraft('mine'), cookie)).status, 201)
  assert.equal((await call('/api/games', {}, cookie)).status, 401)
  assert.equal((await call('/api/auth/login', { email: ' COACH@EXAMPLE.TEST ', password })).status, 200)
  assert.equal((await call('/api/auth/login', { email: 'coach@example.test', password: 'wrong password' })).status, 401)
  assert.equal((await call('/api/auth/accept', { token, name: 'Coach', password })).status, 410)
  const row = sqlite.prepare('SELECT token_hash FROM account_sessions LIMIT 1').get()!
  assert.ok(!cookie.includes(row.token_hash as string))
  assert.equal((await call('/api/auth/login', { email: 'coach@example.test', password }, '', { origin: 'https://evil.test' })).status, 403)
})

test('reset links expire, replace previous links, work once and revoke existing sessions', async () => {
  const { call, auth, invite, sqlite } = setup(); const { user, token } = await invite()
  const oldSession = cookieOf(await call('/api/auth/accept', { token, name: 'Coach', password }))
  const oldReset = await auth.invite(user.id), reset = await auth.invite(user.id)
  assert.equal(await auth.invitation(oldReset), null)
  const changed = await call('/api/auth/accept', { token: reset, name: 'Coach', password: 'brand new purple dojo password' })
  assert.equal(changed.status, 200)
  assert.equal((await (await call('/api/account', undefined, oldSession)).json()).user, null)
  assert.equal((await call('/api/auth/login', { email: user.email, password })).status, 401)
  assert.equal((await call('/api/auth/login', { email: user.email, password: 'brand new purple dojo password' })).status, 200)
  const expired = await auth.invite(user.id)
  sqlite.prepare('UPDATE account_invites SET expires_at = 0').run()
  assert.equal((await call('/api/auth/accept', { token: expired, name: 'Coach', password })).status, 410)
})

test('disabling an account revokes sessions and invitations even after reactivation', async () => {
  const { call, invite, auth, accounts } = setup(); const { user, token } = await invite()
  const cookie = cookieOf(await call('/api/auth/accept', { token, name: 'Coach', password }))
  const reset = await auth.invite(user.id)
  await accounts.update(user.id, 'coach', 'disabled')
  assert.equal((await call('/api/auth/login', { email: user.email, password })).status, 401)
  assert.equal(await auth.invitation(reset), null)
  await accounts.update(user.id, 'coach', 'active')
  assert.equal((await (await call('/api/account', undefined, cookie)).json()).user, null)
})

test('legacy password bootstraps only Johannes, who can add further administrators', async () => {
  const { call, accounts } = setup()
  const legacy = cookieOf(await call('/api/admin/sign-in', { password: 'old-admin' }))
  assert.equal((await call('/api/auth/invite', { name: 'Other', email: 'other@example.test', role: 'admin' }, legacy)).status, 403)
  let ownerCookie = ''
  for (const [name, email] of [['Johannes', 'owner@example.test'], ['Second', 'second@example.test']]) {
    const response = await call('/api/auth/invite', { name, email, role: 'admin' }, ownerCookie || legacy)
    assert.equal(response.status, 200)
    const { token } = await response.json()
    const accepted = await call('/api/auth/accept', { token, name, password })
    assert.equal(accepted.status, 200)
    if (name === 'Johannes') ownerCookie = cookieOf(accepted)
    assert.equal((await (await call('/api/account', undefined, cookieOf(accepted))).json()).isAdmin, true)
  }
  assert.equal(await accounts.legacyEnabled(), false)
  assert.equal((await call('/api/admin/sign-in', { password: 'old-admin' })).status, 403)
})

test('shared access renews a lost or expired pending owner setup link without creating another account', async () => {
  const { call, accounts, auth, sqlite } = setup()
  const legacy = cookieOf(await call('/api/admin/sign-in', { password: 'old-admin' }))
  const body = { name: 'Johannes', email: 'owner@example.test', role: 'admin' }
  const first = await call('/api/auth/invite', body, legacy)
  assert.equal(first.status, 200)
  const firstToken = (await first.json()).token
  const owner = (await accounts.findEmail(body.email))[0]
  sqlite.prepare('UPDATE account_invites SET expires_at = 0').run()
  assert.equal((await call('/api/auth/invite', { accountId: owner.id })).status, 403)
  const replacement = await call('/api/auth/invite', body, legacy)
  assert.equal(replacement.status, 200)
  const replacementToken = (await replacement.json()).token
  assert.equal(await auth.invitation(firstToken), null)
  const renewedById = await call('/api/auth/invite', { accountId: owner.id }, legacy)
  assert.equal(renewedById.status, 200)
  assert.equal(await auth.invitation(replacementToken), null)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM accounts').get()!.n, 1)
  const accepted = await call('/api/auth/accept', { token: (await renewedById.json()).token, name: 'Johannes', password })
  assert.equal(accepted.status, 200)
  assert.equal((await (await call('/api/account', undefined, cookieOf(accepted))).json()).user.id, owner.id)
  assert.equal((await call('/api/auth/invite', { accountId: owner.id }, legacy)).status, 403)
})

test('shared bootstrap cannot renew other admins or an active, disabled or password-bearing owner', async () => {
  for (const scenario of ['other-admin', 'active', 'disabled', 'password-bearing']) {
    const { call, accounts, sqlite } = setup()
    const legacy = cookieOf(await call('/api/admin/sign-in', { password: 'old-admin' }))
    const email = scenario === 'other-admin' ? 'other@example.test' : 'owner@example.test'
    const user = await accounts.createInvited('Administrator', email, 'admin')
    if (scenario === 'active' || scenario === 'disabled') sqlite.prepare('UPDATE accounts SET status = ? WHERE id = ?').run(scenario, user.id)
    if (scenario === 'password-bearing') sqlite.prepare('INSERT INTO account_passwords (account_id, email, password_hash) VALUES (?, ?, ?)').run(user.id, email, 'existing-credential')
    assert.equal((await call('/api/auth/invite', { accountId: user.id }, legacy)).status, scenario === 'disabled' ? 409 : 403, scenario)
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM account_invites').get()!.n, 0, scenario)
  }
})

test('public signup creates only coaches, starts a session and preserves account ownership', async () => {
  const { call, sqlite } = setup()
  const registered = await call('/api/auth/register', { name: 'New coach', email: ' NEW@EXAMPLE.TEST ', password, role: 'admin', status: 'active' })
  assert.equal(registered.status, 200)
  const cookie = cookieOf(registered)
  const account = await (await call('/api/account', undefined, cookie)).json()
  assert.equal(account.user.role, 'coach'); assert.equal(account.user.email, 'new@example.test')
  assert.equal(account.isAdmin, false); assert.equal(account.canManageAdmins, false)
  assert.equal((await call('/api/session-drafts', createBlankSessionDraft('new-coach-draft'), cookie)).status, 201)
  assert.equal((await call('/api/auth/invite', { name: 'Other', email: 'other@example.test', role: 'admin' }, cookie)).status, 403)
  assert.equal((await call('/api/auth/register', { name: 'Duplicate', email: 'new@example.test', password: 'different long password' })).status, 409)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM accounts').get()!.n, 1)
  assert.equal((await call('/api/auth/login', { email: 'new@example.test', password })).status, 200)
  assert.equal((await call('/api/auth/register', { name: 'Fake owner', email: ' OWNER@EXAMPLE.TEST ', password })).status, 409)
  assert.equal((await call('/api/auth/register', { name: 'Short', email: 'short@example.test', password: 'short' })).status, 400)
  assert.equal((await call('/api/auth/register', { name: 'Cross site', email: 'cross@example.test', password }, '', { origin: 'https://evil.test' })).status, 403)
})

test('signup cannot claim invited accounts and limits repeated creation attempts', async () => {
  const { call, invite, auth } = setup()
  const { user, token } = await invite('waiting@example.test', 'admin')
  assert.equal((await call('/api/auth/register', { name: 'Claim', email: user.email, password })).status, 409)
  assert.ok(await auth.invitation(token))
  for (let i = 0; i < 4; i++) assert.equal((await call('/api/auth/register', { name: 'Reserved', email: 'owner@example.test', password })).status, 409)
  assert.equal((await call('/api/auth/register', { name: 'Limited', email: 'limited@example.test', password })).status, 429)
})

test('only Johannes can promote coaches or reset and modify administrator accounts', async () => {
  const { call, invite, db, accounts } = setup()
  const owner = await invite('owner@example.test', 'admin')
  const other = await invite('other-admin@example.test', 'admin')
  const ownerCookie = cookieOf(await call('/api/auth/accept', { token: owner.token, name: 'Johannes', password }))
  const otherCookie = cookieOf(await call('/api/auth/accept', { token: other.token, name: 'Other admin', password }))
  const coachCookie = cookieOf(await call('/api/auth/register', { name: 'Coach', email: 'public@example.test', password }))
  const coach = await (await call('/api/account', undefined, coachCookie)).json()
  const patch = (cookie: string, id: string, role: string, status = 'active') => worker.fetch(new Request('https://site.test/api/accounts', {
    method: 'PATCH', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ id, role, status }),
  }), { DB: db, OWNER_EMAIL: 'owner@example.test', TRUST_SITES_IDENTITY: 'true', ASSETS: { fetch: async () => new Response('asset') } })
  assert.equal((await patch(coachCookie, coach.user.id, 'admin')).status, 403)
  assert.equal((await patch(otherCookie, coach.user.id, 'admin')).status, 403)
  assert.equal((await call('/api/auth/invite', { accountId: owner.user.id }, otherCookie)).status, 403)
  assert.equal((await patch(otherCookie, owner.user.id, 'coach')).status, 403)
  assert.equal((await patch(otherCookie, owner.user.id, 'admin', 'disabled')).status, 403)
  assert.equal((await patch(ownerCookie, owner.user.id, 'coach')).status, 409)
  assert.equal((await patch(ownerCookie, owner.user.id, 'admin', 'disabled')).status, 409)
  assert.equal((await patch(ownerCookie, coach.user.id, 'admin')).status, 200)
  const promoted = await (await call('/api/account', undefined, coachCookie)).json()
  assert.equal(promoted.isAdmin, true); assert.equal(promoted.canManageAdmins, false)
  assert.equal((await (await call('/api/account', undefined, ownerCookie)).json()).canManageAdmins, true)
  assert.equal((await call('/api/auth/login', { email: 'public@example.test', password })).status, 200)
  assert.equal((await accounts.get(coach.user.id))?.role, 'admin')
})

test('promoting a coach invalidates reset links created before they became an administrator', async () => {
  const { call, invite, accounts, auth } = setup()
  const { user, token } = await invite()
  const cookie = cookieOf(await call('/api/auth/accept', { token, name: 'Coach', password }))
  const previousReset = await auth.invite(user.id)
  assert.equal(await accounts.update(user.id, 'admin', 'active'), true)
  assert.equal((await call('/api/auth/accept', { token: previousReset, name: 'Taken over', password: 'another long password here' })).status, 410)
  assert.equal((await (await call('/api/account', undefined, cookie)).json()).user.role, 'admin')
})

test('a nonowner reset request cannot issue an admin credential after a concurrent promotion', async () => {
  const { call, invite, auth, db } = setup()
  const owner = await invite('owner@example.test', 'admin')
  const admin = await invite('other-admin@example.test', 'admin')
  const coach = await invite()
  const ownerCookie = cookieOf(await call('/api/auth/accept', { token: owner.token, name: 'Johannes', password }))
  const adminCookie = cookieOf(await call('/api/auth/accept', { token: admin.token, name: 'Other admin', password }))
  await call('/api/auth/accept', { token: coach.token, name: 'Coach', password })
  const racingDb = afterAccountRead(db, coach.user.id, async () => {
    const promotion = await worker.fetch(new Request('https://site.test/api/accounts', {
      method: 'PATCH', headers: { cookie: ownerCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ id: coach.user.id, role: 'admin', status: 'active' }),
    }), { DB: db, OWNER_EMAIL: 'owner@example.test', TRUST_SITES_IDENTITY: 'true', ASSETS: { fetch: async () => new Response('asset') } })
    assert.equal(promotion.status, 200)
  })
  const response = await worker.fetch(new Request('https://site.test/api/auth/invite', {
    method: 'POST', headers: { cookie: adminCookie, 'content-type': 'application/json' }, body: JSON.stringify({ accountId: coach.user.id }),
  }), { DB: racingDb, OWNER_EMAIL: 'owner@example.test', TRUST_SITES_IDENTITY: 'true', ASSETS: { fetch: async () => new Response('asset') } })
  assert.equal(response.status, 403)
  assert.equal(await auth.login(coach.user.email, password), coach.user.id)
  assert.equal((await response.json()).token, undefined)
})

test('a nonowner disable request cannot change an admin promoted after its target read', async () => {
  const { call, invite, auth, accounts, db } = setup()
  const owner = await invite('owner@example.test', 'admin')
  const admin = await invite('other-admin@example.test', 'admin')
  const coach = await invite()
  const ownerCookie = cookieOf(await call('/api/auth/accept', { token: owner.token, name: 'Johannes', password }))
  const adminCookie = cookieOf(await call('/api/auth/accept', { token: admin.token, name: 'Other admin', password }))
  const coachCookie = cookieOf(await call('/api/auth/accept', { token: coach.token, name: 'Coach', password }))
  let adminReset = ''
  const racingDb = afterAccountRead(db, coach.user.id, async () => {
    const promotion = await worker.fetch(new Request('https://site.test/api/accounts', {
      method: 'PATCH', headers: { cookie: ownerCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ id: coach.user.id, role: 'admin', status: 'active' }),
    }), { DB: db, OWNER_EMAIL: 'owner@example.test', TRUST_SITES_IDENTITY: 'true', ASSETS: { fetch: async () => new Response('asset') } })
    assert.equal(promotion.status, 200)
    const reset = await call('/api/auth/invite', { accountId: coach.user.id }, ownerCookie)
    assert.equal(reset.status, 200)
    adminReset = (await reset.json()).token
  })
  const response = await worker.fetch(new Request('https://site.test/api/accounts', {
    method: 'PATCH', headers: { cookie: adminCookie, 'content-type': 'application/json' },
    body: JSON.stringify({ id: coach.user.id, role: 'coach', status: 'disabled' }),
  }), { DB: racingDb, OWNER_EMAIL: 'owner@example.test', TRUST_SITES_IDENTITY: 'true', ASSETS: { fetch: async () => new Response('asset') } })
  assert.equal(response.status, 409)
  assert.equal((await accounts.get(coach.user.id))?.role, 'admin')
  assert.equal((await accounts.get(coach.user.id))?.status, 'active')
  assert.ok(await auth.invitation(adminReset))
  assert.equal((await (await call('/api/account', undefined, coachCookie)).json()).isAdmin, true)
})

test('account mutations recheck the requesting administrator membership after target reads', async () => {
  for (const path of ['/api/auth/invite', '/api/accounts']) {
    const { call, invite, accounts, db } = setup()
    const owner = await invite('owner@example.test', 'admin')
    const admin = await invite('admin@example.test', 'admin')
    const coach = await invite()
    const ownerCookie = cookieOf(await call('/api/auth/accept', { token: owner.token, name: 'Johannes', password }))
    const cookie = cookieOf(await call('/api/auth/accept', { token: admin.token, name: 'Admin', password }))
    const racingDb = afterAccountRead(db, coach.user.id, async () => {
      const demotion = await worker.fetch(new Request('https://site.test/api/accounts', {
        method: 'PATCH', headers: { cookie: ownerCookie, 'content-type': 'application/json' },
        body: JSON.stringify({ id: admin.user.id, role: 'coach', status: 'active' }),
      }), { DB: db, OWNER_EMAIL: 'owner@example.test', TRUST_SITES_IDENTITY: 'true', ASSETS: { fetch: async () => new Response('asset') } })
      assert.equal(demotion.status, 200)
    })
    const response = await worker.fetch(new Request(`https://site.test${path}`, {
      method: path === '/api/accounts' ? 'PATCH' : 'POST', headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify(path === '/api/accounts' ? { id: coach.user.id, role: 'coach', status: 'disabled' } : { accountId: coach.user.id }),
    }), { DB: racingDb, OWNER_EMAIL: 'owner@example.test', TRUST_SITES_IDENTITY: 'true', ASSETS: { fetch: async () => new Response('asset') } })
    assert.equal(response.status, path === '/api/accounts' ? 409 : 403)
    assert.equal((await accounts.get(coach.user.id))?.status, 'pending')
    assert.ok((await accounts.get(admin.user.id))?.role === 'coach')
  }
})

test('upgrading invalidates pre-fix active admin reset links once, preserving pending invites and future resets', async () => {
  const { call, invite, auth } = setup()
  const active = await invite('active@example.test', 'admin')
  await auth.accept(active.token, password, 'Active admin')
  const oldReset = await auth.invite(active.user.id)
  const pending = await invite('pending@example.test', 'admin')
  await call('/api/account')
  assert.equal(await auth.invitation(oldReset), null)
  assert.ok(await auth.invitation(pending.token))
  const fresh = await auth.invite(active.user.id)
  await call('/api/account')
  assert.ok(await auth.invitation(fresh))
})

test('concurrent registrations and invitations cannot create duplicate email accounts', async () => {
  const { call, accounts, sqlite } = setup()
  const [a, b] = await Promise.all([
    call('/api/auth/register', { name: 'One', email: 'race@example.test', password }),
    call('/api/auth/register', { name: 'Two', email: 'race@example.test', password }),
  ])
  assert.deepEqual([a.status, b.status].sort(), [200, 409])
  const invites = await Promise.all([
    accounts.createInvited('One', 'invite-race@example.test', 'coach'),
    accounts.createInvited('Two', 'invite-race@example.test', 'coach'),
  ])
  assert.equal(invites.filter(Boolean).length, 1)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM accounts').get()!.n, 2)
})

test('existing ChatGPT accounts migrate without changing IDs and cannot use old sign-in afterward', async () => {
  const { accounts, call } = setup()
  await accounts.request({ id: 'old-id', name: 'Old coach', email: 'old@example.test' }); await accounts.update('old-id', 'coach', 'active')
  const headers = { 'oai-authenticated-user-id': 'old-id', 'oai-authenticated-user-email': 'old@example.test' }
  assert.equal((await (await call('/api/account', undefined, '', headers)).json()).authMethod, 'previous-account')
  const migrated = await call('/api/auth/migrate', { password }, '', headers)
  assert.equal(migrated.status, 200)
  assert.equal((await (await call('/api/account', undefined, cookieOf(migrated))).json()).user.id, 'old-id')
  assert.equal((await (await call('/api/account', undefined, '', headers)).json()).user, null)
})

test('sign-out revokes tokens; password changes require the current password; logins are throttled', async () => {
  const { call, invite } = setup(); const { token } = await invite()
  const cookie = cookieOf(await call('/api/auth/accept', { token, name: 'Coach', password }))
  assert.equal((await call('/api/auth/change-password', { currentPassword: 'wrong', password }, cookie)).status, 401)
  const logout = await call('/api/account/sign-out', {}, cookie)
  assert.equal(logout.status, 303); assert.equal(logout.headers.get('location'), '/?account=1')
  assert.equal((await (await call('/api/account', undefined, cookie)).json()).user, null)
  for (let i = 0; i < 10; i++) assert.equal((await call('/api/auth/login', { email: 'missing@example.test', password })).status, 401)
  assert.equal((await call('/api/auth/login', { email: 'missing@example.test', password })).status, 429)
})

test('changing a password directly revokes previous sessions and reset links after verifying the current password', async () => {
  const { call, invite, auth, sqlite } = setup()
  const { user, token } = await invite()
  const oldCookie = cookieOf(await call('/api/auth/accept', { token, name: 'Coach', password }))
  const reset = await auth.invite(user.id)
  const nextPassword = 'brand new purple dojo password'
  assert.equal((await call('/api/auth/change-password', { currentPassword: 'wrong', password: nextPassword }, oldCookie)).status, 401)
  assert.ok(await auth.invitation(reset))
  assert.equal((await (await call('/api/account', undefined, oldCookie)).json()).user.id, user.id)
  const changed = await call('/api/auth/change-password', { currentPassword: password, password: nextPassword }, oldCookie)
  assert.equal(changed.status, 200)
  assert.equal((await (await call('/api/account', undefined, cookieOf(changed))).json()).user.id, user.id)
  assert.equal((await (await call('/api/account', undefined, oldCookie)).json()).user, null)
  assert.equal(await auth.invitation(reset), null)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM account_invites').get()!.n, 0)
  assert.equal(await auth.login(user.email, password), null)
  assert.equal(await auth.login(user.email, nextPassword), user.id)
})

test('concurrent password changes cannot both overwrite the same verified credential', async () => {
  const { call, invite, auth } = setup()
  const { user, token } = await invite()
  const cookie = cookieOf(await call('/api/auth/accept', { token, name: 'Coach', password }))
  const nextPasswords = ['first concurrent dojo password', 'second concurrent dojo password']
  const responses = await Promise.all(nextPasswords.map(next => call('/api/auth/change-password', { currentPassword: password, password: next }, cookie)))
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 401])
  const winner = responses.findIndex(response => response.status === 200)
  assert.equal(await auth.login(user.email, nextPasswords[winner]), user.id)
  assert.equal(await auth.login(user.email, nextPasswords[1 - winner]), null)
})

test('session issuance rejects inactive accounts and a disable committed after login verification', async () => {
  const { call, invite, auth, accounts, db, sqlite } = setup()
  const { user, token } = await invite()
  assert.equal(await auth.session('missing-account'), null)
  assert.equal(await auth.session(user.id), null)
  const oldCookie = cookieOf(await call('/api/auth/accept', { token, name: 'Coach', password }))
  let disabled = false
  const racingDb = beforeSessionInsertion(db, async () => {
    assert.equal(await accounts.update(user.id, 'coach', 'disabled'), true)
    disabled = true
  })
  const response = await worker.fetch(new Request('https://site.test/api/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: user.email, password }),
  }), { DB: racingDb, OWNER_EMAIL: 'owner@example.test', TRUST_SITES_IDENTITY: 'true', ASSETS: { fetch: async () => new Response('asset') } })
  assert.equal(disabled, true, 'the disable happened immediately before session insertion')
  assert.equal(response.status, 403)
  assert.equal(response.headers.get('set-cookie'), null)
  assert.equal((await response.json()).error, 'This account is no longer active.')
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM account_sessions').get()!.n, 0)
  await accounts.update(user.id, 'coach', 'active')
  assert.equal((await (await call('/api/account', undefined, oldCookie)).json()).user, null)
  assert.equal((await call('/api/auth/login', { email: user.email, password })).status, 200)
})

test('a login using an old credential cannot create a session after a concurrent password reset or change', async () => {
  for (const action of ['reset', 'change']) {
    const { call, invite, auth, db, sqlite } = setup()
    const { user, token } = await invite()
    const oldCookie = cookieOf(await call('/api/auth/accept', { token, name: 'Coach', password }))
    const resetToken = action === 'reset' ? await auth.invite(user.id) : null
    const newPassword = 'new credential purple dojo password'
    let newCookie = ''
    const racingDb = afterAccountRead(db, user.email, async () => {
      const changed = action === 'reset'
        ? await call('/api/auth/accept', { token: resetToken, name: 'Coach', password: newPassword })
        : await call('/api/auth/change-password', { currentPassword: password, password: newPassword }, oldCookie)
      assert.equal(changed.status, 200)
      newCookie = cookieOf(changed)
    }, 'SELECT p.account_id, p.password_hash, a.status FROM account_passwords p')
    const response = await worker.fetch(new Request('https://site.test/api/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: user.email, password }),
    }), { DB: racingDb, OWNER_EMAIL: 'owner@example.test', TRUST_SITES_IDENTITY: 'true', ASSETS: { fetch: async () => new Response('asset') } })
    assert.equal(response.status, 401, action)
    assert.equal(response.headers.get('set-cookie'), null, action)
    assert.equal((await (await call('/api/account', undefined, oldCookie)).json()).user, null, action)
    assert.equal((await (await call('/api/account', undefined, newCookie)).json()).user.id, user.id, action)
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM account_sessions').get()!.n, 1, action)
    assert.equal(await auth.login(user.email, password), null, action)
    assert.equal(await auth.login(user.email, newPassword), user.id, action)
  }
})

test('password-setting requests cannot issue a session after a later reset replaces their saved credential', async () => {
  for (const action of ['accept', 'change-password', 'migrate', 'register']) {
    const { call, invite, auth, accounts, db, sqlite } = setup()
    const email = 'coach@example.test'
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    let body: unknown
    if (action === 'register') body = { name: 'Coach', email, password }
    else if (action === 'migrate') {
      await accounts.request({ id: 'previous-coach', name: 'Coach', email })
      await accounts.update('previous-coach', 'coach', 'active')
      headers['oai-authenticated-user-id'] = 'previous-coach'
      headers['oai-authenticated-user-email'] = email
      body = { password }
    } else {
      const invitation = await invite(email)
      if (action === 'accept') body = { token: invitation.token, name: 'Coach', password }
      else {
        headers.cookie = cookieOf(await call('/api/auth/accept', { token: invitation.token, name: 'Coach', password }))
        body = { currentPassword: password, password }
      }
    }
    const latestPassword = 'latest reset purple dojo password'
    let latestCookie = ''
    let accountId = ''
    const racingDb = beforeSessionInsertion(db, async () => {
      accountId = (await accounts.findEmail(email))[0].id
      const reset = await call('/api/auth/accept', {
        token: await auth.invite(accountId), name: 'Coach', password: latestPassword,
      })
      assert.equal(reset.status, 200, action)
      latestCookie = cookieOf(reset)
    })
    const response = await worker.fetch(new Request(`https://site.test/api/auth/${action}`, {
      method: 'POST', headers, body: JSON.stringify(body),
    }), { DB: racingDb, OWNER_EMAIL: 'owner@example.test', TRUST_SITES_IDENTITY: 'true', ASSETS: { fetch: async () => new Response('asset') } })
    assert.notEqual(latestCookie, '', 'the later reset committed before the earlier session insert')
    assert.equal(response.status, 401, action)
    assert.equal(response.headers.get('set-cookie'), null, action)
    assert.equal((await (await call('/api/account', undefined, latestCookie)).json()).user.id, accountId, action)
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM account_sessions').get()!.n, 1, action)
    assert.equal(await auth.login(email, password), null, action)
    assert.equal(await auth.login(email, latestPassword), accountId, action)
  }
})

test('hosting owner recovery is scoped, expires, and cannot be replayed after consumption', async () => {
  const { auth, accounts, sqlite } = setup()
  const owner = await accounts.createInvited('Johannes', 'owner@example.test', 'admin')
  await auth.accept(await auth.invite(owner.id), password, 'Johannes')
  const token = 'ab'.repeat(32)
  const hash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))).toString('hex')
  await auth.provisionOwnerRecovery(hash, Date.now() - 1)
  assert.equal(await auth.invitation(token), null)
  await auth.provisionOwnerRecovery(hash, Date.now() + 3600000)
  assert.equal((await auth.invitation(token))?.id, owner.id)
  assert.ok(await auth.accept(token, 'new purple horse dojo password', 'Johannes'))
  await auth.provisionOwnerRecovery(hash, Date.now() + 3600000)
  assert.equal(await auth.invitation(token), null)
  assert.equal(await auth.login('owner@example.test', password), null)
  assert.equal(await auth.login('owner@example.test', 'new purple horse dojo password'), owner.id)
  sqlite.close()
})
