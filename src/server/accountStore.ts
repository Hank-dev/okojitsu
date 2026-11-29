import type { Account, AccountRole, AccountStatus } from '../accounts'
import { ownerEmail } from './owner'
import type { D1Database } from './sessionStore'

export type AccountActor = { userId: string | null; legacyAdmin: boolean }
type SqlCondition = { sql: string; values: unknown[] }

// Request handlers pass identity, not cached permissions. The mutation checks
// current membership and shared-password retirement in the database itself.
export function adminAccess(actor: AccountActor, ownerOnly = false): SqlCondition {
  const personal = `EXISTS (SELECT 1 FROM accounts actor WHERE actor.id = ?
    AND actor.role = 'admin' AND actor.status = 'active'${ownerOnly ? ' AND lower(trim(actor.email)) = ?' : ''})`
  return ownerOnly ? { sql: personal, values: [actor.userId, ownerEmail] } : {
    sql: `(${personal} OR (? = 1 AND NOT EXISTS (SELECT 1 FROM account_settings WHERE key = 'legacy-retired')))`,
    values: [actor.userId, Number(actor.legacyAdmin)],
  }
}

export function authenticatedIdentity(request: Request): Omit<Account, 'role' | 'status'> | null {
  // Sites dispatch owns and sanitizes these headers. Never expose this Worker directly.
  const id = request.headers.get('oai-authenticated-user-id')
  const email = request.headers.get('oai-authenticated-user-email')
  if (!id || !email) return null
  let name = request.headers.get('oai-authenticated-user-full-name') || email.split('@')[0]
  if (request.headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
    try { name = decodeURIComponent(name) } catch { name = email.split('@')[0] }
  }
  return { id, email, name: name.slice(0, 150) }
}

export class D1AccountStore {
  constructor(private db: D1Database) {}
  async get(id: string) {
    return (await this.db.prepare('SELECT id, name, email, role, status FROM accounts WHERE id = ?').bind(id).all<Account>()).results[0] ?? null
  }
  async list() {
    return (await this.db.prepare('SELECT id, name, email, role, status FROM accounts ORDER BY created_at DESC').all<Account>()).results
  }
  async findEmail(email: string) {
    return (await this.db.prepare('SELECT id, name, email, role, status FROM accounts WHERE lower(trim(email)) = ?').bind(email).all<Account>()).results
  }
  // Trusted provisioning helper. HTTP handlers use createInvitedAuthorized.
  async createInvited(name: string, email: string, role: AccountRole) {
    return this.insertInvited(name, email, role, { sql: '1', values: [] })
  }
  async createInvitedAuthorized(name: string, email: string, role: AccountRole, actor: AccountActor) {
    const bootstrapOwner = !actor.userId && email === ownerEmail && role === 'admin'
    return this.insertInvited(name, email, role, adminAccess(actor, !bootstrapOwner && (role === 'admin' || email === ownerEmail)))
  }
  private async insertInvited(name: string, email: string, role: AccountRole, access: SqlCondition) {
    const id = crypto.randomUUID()
    await this.db.prepare(`INSERT INTO accounts (id, name, email, role, status, created_at)
      SELECT ?, ?, ?, ?, 'pending', ? WHERE (${access.sql}) AND NOT EXISTS
      (SELECT 1 FROM accounts WHERE lower(trim(email)) = ?)`)
      .bind(id, name, email, role, new Date().toISOString(), ...access.values, email.trim().toLowerCase()).run()
    return this.get(id)
  }
  async request(identity: Omit<Account, 'role' | 'status'>) {
    await this.db.prepare("INSERT OR IGNORE INTO accounts (id, name, email, role, status, created_at) VALUES (?, ?, ?, 'coach', 'pending', ?)")
      .bind(identity.id, identity.name, identity.email, new Date().toISOString()).run()
    return this.get(identity.id)
  }
  async legacyEnabled() {
    return !(await this.db.prepare("SELECT key FROM account_settings WHERE key = 'legacy-retired'").all()).results.length
  }
  async retireOldAdminResetLinks() {
    const key = 'admin-reset-links-v2'
    if ((await this.db.prepare('SELECT key FROM account_settings WHERE key = ?').bind(key).all()).results.length) return
    // One-time cleanup for links issued before role changes revoked them.
    // Pending invitations still work; active admins can request a fresh reset.
    await this.db.batch([
      this.db.prepare(`DELETE FROM account_invites WHERE account_id IN
        (SELECT id FROM accounts WHERE role = 'admin' AND status = 'active')
        AND NOT EXISTS (SELECT 1 FROM account_settings WHERE key = ?)`).bind(key),
      this.db.prepare('INSERT OR IGNORE INTO account_settings (key) VALUES (?)').bind(key),
    ])
  }
  // Trusted maintenance helper. HTTP handlers use updateAuthorized.
  async update(id: string, role: AccountRole, status: AccountStatus) {
    return this.changeAccount(id, role, status, { sql: '1', values: [] })
  }
  async updateAuthorized(id: string, role: AccountRole, status: AccountStatus, actor: AccountActor) {
    const admin = adminAccess(actor), owner = adminAccess(actor, true)
    return this.changeAccount(id, role, status, {
      sql: `(${admin.sql}) AND (lower(trim(email)) != ? OR (? = 'admin' AND ? = 'active'))
        AND ((role != 'admin' AND ? != 'admin' AND lower(trim(email)) != ?) OR (${owner.sql}))`,
      values: [...admin.values, ownerEmail, role, status, role, ownerEmail, ...owner.values],
    })
  }
  private async changeAccount(id: string, role: AccountRole, status: AccountStatus, access: SqlCondition) {
    // Protect the last password-enabled administrator, even for concurrent
    // requests. A previous ChatGPT account without a password is not enough to
    // keep the site recoverable.
    const eligible = `id = ? AND (${access.sql}) AND (
      role != 'admin' OR status != 'active' OR (? = 'admin' AND ? = 'active')
      OR NOT EXISTS (SELECT 1 FROM account_passwords WHERE account_id = accounts.id)
      OR (SELECT count(*) FROM accounts a JOIN account_passwords p ON p.account_id = a.id
          WHERE a.role = 'admin' AND a.status = 'active') > 1)`
    const eligibilityValues = [id, ...access.values, role, status]
    const results = await this.db.batch([
      // A link issued for a coach must never become an administrator reset
      // credential after promotion. Invalidate it in the same transaction.
      this.db.prepare(`DELETE FROM account_invites WHERE account_id IN
        (SELECT id FROM accounts WHERE ${eligible} AND role != ?)`).bind(...eligibilityValues, role),
      this.db.prepare(`UPDATE accounts SET role = ?, status = ? WHERE ${eligible}`).bind(role, status, ...eligibilityValues),
      this.db.prepare(`INSERT OR IGNORE INTO account_settings (key) SELECT 'legacy-retired'
        WHERE (SELECT count(*) FROM accounts a JOIN account_passwords p ON a.id = p.account_id WHERE a.role = 'admin' AND a.status = 'active') >= 2`),
      this.db.prepare("DELETE FROM account_sessions WHERE account_id = ? AND EXISTS (SELECT 1 FROM accounts WHERE id = ? AND status = 'disabled')").bind(id, id),
      this.db.prepare("DELETE FROM account_invites WHERE account_id = ? AND EXISTS (SELECT 1 FROM accounts WHERE id = ? AND status = 'disabled')").bind(id, id),
    ])
    return Number(results[1].meta?.changes ?? 0) > 0
  }
}
