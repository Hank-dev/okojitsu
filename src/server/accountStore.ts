import type { Account, AccountRole, AccountStatus } from '../accounts'
import { ownerEmail } from './owner'
import type { D1Database } from './sessionStore'

type SqlCondition = { sql: string; values: unknown[] }

// Request handlers pass the acting account id, not cached permissions. Each
// mutation rechecks the actor's current membership in the database itself.
export function adminAccess(actorId: string, ownerOnly = false): SqlCondition {
  return {
    sql: `EXISTS (SELECT 1 FROM accounts actor WHERE actor.id = ?
      AND actor.role = 'admin' AND actor.status = 'active'${ownerOnly ? ' AND lower(trim(actor.email)) = ?' : ''})`,
    values: ownerOnly ? [actorId, ownerEmail] : [actorId],
  }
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
  async createInvitedAuthorized(name: string, email: string, role: AccountRole, actorId: string) {
    return this.insertInvited(name, email, role, adminAccess(actorId, role === 'admin' || email === ownerEmail))
  }
  private async insertInvited(name: string, email: string, role: AccountRole, access: SqlCondition) {
    const id = crypto.randomUUID()
    await this.db.prepare(`INSERT INTO accounts (id, name, email, role, status, created_at)
      SELECT ?, ?, ?, ?, 'pending', ? WHERE (${access.sql}) AND NOT EXISTS
      (SELECT 1 FROM accounts WHERE lower(trim(email)) = ?)`)
      .bind(id, name, email, role, new Date().toISOString(), ...access.values, email.trim().toLowerCase()).run()
    return this.get(id)
  }
  // Trusted maintenance helper. HTTP handlers use updateAuthorized.
  async update(id: string, role: AccountRole, status: AccountStatus) {
    return this.changeAccount(id, role, status, { sql: '1', values: [] })
  }
  async updateAuthorized(id: string, role: AccountRole, status: AccountStatus, actorId: string) {
    const admin = adminAccess(actorId), owner = adminAccess(actorId, true)
    return this.changeAccount(id, role, status, {
      sql: `(${admin.sql}) AND (lower(trim(email)) != ? OR (? = 'admin' AND ? = 'active'))
        AND ((role != 'admin' AND ? != 'admin' AND lower(trim(email)) != ?) OR (${owner.sql}))`,
      values: [...admin.values, ownerEmail, role, status, role, ownerEmail, ...owner.values],
    })
  }
  private async changeAccount(id: string, role: AccountRole, status: AccountStatus, access: SqlCondition) {
    // Protect the last password-enabled administrator, even for concurrent requests.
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
      this.db.prepare("DELETE FROM account_sessions WHERE account_id = ? AND EXISTS (SELECT 1 FROM accounts WHERE id = ? AND status = 'disabled')").bind(id, id),
      this.db.prepare("DELETE FROM account_invites WHERE account_id = ? AND EXISTS (SELECT 1 FROM accounts WHERE id = ? AND status = 'disabled')").bind(id, id),
    ])
    return Number(results[1].meta?.changes ?? 0) > 0
  }
}
