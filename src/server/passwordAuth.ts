import { scrypt, timingSafeEqual } from 'node:crypto'
import type { Account } from '../accounts'
import { ownerEmail } from './owner'
import type { D1Database } from './sessionStore'
import { adminAccess } from './accountStore'

const encoder = new TextEncoder()
const hex = (bytes: Uint8Array) => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')
const unhex = (value: string) => Uint8Array.from(value.match(/../g) ?? [], pair => parseInt(pair, 16))
const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)))
const digest = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))))
const sessionSeconds = 60 * 60 * 24 * 30
const passwordCookie = '__Host-okojitsu_session'
export const sessionCookie = (token: string) => `${passwordCookie}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${token ? sessionSeconds : 0}`
export const normalizedEmail = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : ''
export const validEmail = (value: string) => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
export const validPassword = (value: unknown): value is string => typeof value === 'string' && [...value].length >= 15 && value.length <= 256
export type PasswordCredential = { account_id: string; password_hash: string }

type ScryptProfile = { N: number; r: number; p: number; maxmem: number }
const SCRYPT_PROFILES: Readonly<Record<string, ScryptProfile>> = {
  // Workers-safe default: 16 MiB RAM, ~43 ms CPU (supports concurrent logins inside 128 MiB isolates).
  'scrypt-16384-8-1': { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 },
  // Legacy profile retained for seamless verification of existing D1 hashes.
  'scrypt-32768-8-3': { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
}
const ACTIVE_SCRYPT_TAG = 'scrypt-16384-8-1'

function derive(password: string, salt: Uint8Array, profile: ScryptProfile): Promise<Uint8Array> {
  return new Promise((resolve, reject) => scrypt(password, salt, 32, profile, (error, key) => error ? reject(error) : resolve(key)))
}
export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `${ACTIVE_SCRYPT_TAG}$${hex(salt)}$${hex(await derive(password, salt, SCRYPT_PROFILES[ACTIVE_SCRYPT_TAG]))}`
}
export async function verifyPassword(password: string, encoded?: string) {
  const parts = encoded?.split('$')
  const profile = parts?.length === 3 ? SCRYPT_PROFILES[parts[0]] : undefined
  const valid = Boolean(profile) && /^[a-f0-9]{32}$/.test(parts![1]) && /^[a-f0-9]{64}$/.test(parts![2])
  const actual = await derive(password, valid ? unhex(parts![1]) : new Uint8Array(16), profile ?? SCRYPT_PROFILES[ACTIVE_SCRYPT_TAG])
  const equal = timingSafeEqual(actual, valid ? unhex(parts![2]) : new Uint8Array(32))
  return Boolean(valid && equal)
}

function cookieToken(request: Request) {
  return request.headers.get('cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith(`${passwordCookie}=`))?.slice(passwordCookie.length + 1) ?? ''
}

export class PasswordAuth {
  constructor(private db: D1Database) {}
  async register(name: string, email: string, password: string): Promise<PasswordCredential | null> {
    const id = crypto.randomUUID()
    const encoded = await hashPassword(password)
    // Conditional insertion and password creation share a transaction. Never
    // activate, replace or claim an existing account through public signup.
    const results = await this.db.batch([
      this.db.prepare(`INSERT INTO accounts (id, name, email, role, status, created_at)
        SELECT ?, ?, ?, 'coach', 'active', ? WHERE NOT EXISTS
        (SELECT 1 FROM accounts WHERE lower(trim(email)) = ?)`)
        .bind(id, name, email, new Date().toISOString(), email),
      this.db.prepare(`INSERT INTO account_passwords (account_id, email, password_hash)
        SELECT id, email, ? FROM accounts WHERE id = ?`).bind(encoded, id),
    ])
    return Number(results[0].meta?.changes ?? 0) ? { account_id: id, password_hash: encoded } : null
  }
  async user(request: Request) {
    const token = cookieToken(request)
    if (!/^[a-f0-9]{64}$/.test(token)) return null
    return (await this.db.prepare(`SELECT a.id, a.name, a.email, a.role, a.status FROM accounts a
      JOIN account_sessions s ON s.account_id = a.id WHERE s.token_hash = ? AND s.expires_at > ?`)
      .bind(await digest(token), Date.now()).all<Account>()).results[0] ?? null
  }
  // HTTP sessions carry the credential verified or saved by that request, so
  // a later password reset cannot be followed by issuance from an earlier one.
  async session(id: string, credentialHash?: string) {
    const token = randomToken()
    const credential = credentialHash === undefined ? '' : `AND EXISTS
      (SELECT 1 FROM account_passwords p WHERE p.account_id = accounts.id AND p.password_hash = ?)`
    const results = await this.db.batch([
      this.db.prepare('DELETE FROM account_sessions WHERE expires_at <= ?').bind(Date.now()),
      this.db.prepare(`INSERT INTO account_sessions (token_hash, account_id, expires_at)
        SELECT ?, id, ? FROM accounts WHERE id = ? AND status = 'active' ${credential}`)
        .bind(await digest(token), Date.now() + sessionSeconds * 1000, id, ...(credentialHash === undefined ? [] : [credentialHash])),
    ])
    return Number(results[1].meta?.changes ?? 0) ? token : null
  }
  async signOut(request: Request) {
    const token = cookieToken(request)
    if (!/^[a-f0-9]{64}$/.test(token)) return
    await this.db.prepare('DELETE FROM account_sessions WHERE token_hash = ?').bind(await digest(token)).run()
  }
  async clearThrottle(key: string) {
    await this.db.prepare('DELETE FROM auth_attempts WHERE key = ?').bind(await digest(key)).run()
  }
  async throttle(key: string, limit: number) {
    const now = Date.now()
    // One atomic UPSERT; concurrent requests cannot all pass a read-then-write check.
    const result = await this.db.prepare(`INSERT INTO auth_attempts (key, attempts, expires_at) VALUES (?, 1, ?)
      ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN expires_at <= ? THEN 1 ELSE attempts + 1 END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END RETURNING attempts`)
      .bind(await digest(key), now + 15 * 60 * 1000, now, now).all<{ attempts: number }>()
    await this.db.prepare('DELETE FROM auth_attempts WHERE expires_at < ?').bind(now - 24 * 60 * 60 * 1000).run()
    return result.results[0].attempts <= limit
  }
  async login(email: string, password: string) {
    return (await this.loginCredential(email, password))?.account_id ?? null
  }
  async loginCredential(email: string, password: string): Promise<PasswordCredential | null> {
    const row = (await this.db.prepare(`SELECT p.account_id, p.password_hash, a.status FROM account_passwords p
      JOIN accounts a ON a.id = p.account_id WHERE p.email = ?`).bind(email).all<{ account_id: string; password_hash: string; status: string }>()).results[0]
    const valid = await verifyPassword(password, row?.password_hash)
    return valid && row?.status === 'active' ? row : null
  }
  // Trusted provisioning helper. HTTP handlers use inviteAuthorized.
  async invite(accountId: string) {
    const token = randomToken()
    await this.db.prepare(`INSERT INTO account_invites (token_hash, account_id, expires_at) VALUES (?, ?, ?)
      ON CONFLICT(account_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at`)
      .bind(await digest(token), accountId, Date.now() + 48 * 60 * 60 * 1000).run()
    return token
  }
  async inviteAuthorized(accountId: string, actorId: string) {
    const token = randomToken()
    const admin = adminAccess(actorId), owner = adminAccess(actorId, true)
    // Promotion and invitation insertion serialize: a coach reset cannot be
    // issued from a role snapshot taken before they became an administrator.
    const result = await this.db.prepare(`INSERT INTO account_invites (token_hash, account_id, expires_at)
      SELECT ?, a.id, ? FROM accounts a WHERE a.id = ? AND a.status != 'disabled' AND (
        (${owner.sql})
        OR (a.role = 'coach' AND lower(trim(a.email)) != ? AND (${admin.sql}))
      ) ON CONFLICT(account_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at`)
      .bind(await digest(token), Date.now() + 48 * 60 * 60 * 1000, accountId, ...owner.values, ownerEmail, ...admin.values).run()
    return Number(result.meta?.changes ?? 0) ? token : null
  }
  async changePassword(accountId: string, currentPassword: string, password: string): Promise<PasswordCredential | null> {
    const row = (await this.db.prepare('SELECT password_hash FROM account_passwords WHERE account_id = ?')
      .bind(accountId).all<{ password_hash: string }>()).results[0]
    if (!await verifyPassword(currentPassword, row?.password_hash)) return null
    const encoded = await hashPassword(password)
    // Recheck status and the credential after hashing. Another password change
    // cannot be overwritten by a request authorized earlier.
    const saved = 'EXISTS (SELECT 1 FROM account_passwords WHERE account_id = ? AND password_hash = ?)'
    const results = await this.db.batch([
      this.db.prepare(`UPDATE account_passwords SET password_hash = ? WHERE account_id = ? AND password_hash = ?
        AND EXISTS (SELECT 1 FROM accounts WHERE id = ? AND status = 'active')`)
        .bind(encoded, accountId, row.password_hash, accountId),
      this.db.prepare(`DELETE FROM account_sessions WHERE account_id = ? AND ${saved}`).bind(accountId, accountId, encoded),
      this.db.prepare(`DELETE FROM account_invites WHERE account_id = ? AND ${saved}`).bind(accountId, accountId, encoded),
    ])
    return Number(results[0].meta?.changes ?? 0) ? { account_id: accountId, password_hash: encoded } : null
  }
  async invitation(token: string) {
    if (!/^[a-f0-9]{64}$/.test(token)) return null
    return (await this.db.prepare(`SELECT a.id, a.name, a.email, a.role, a.status FROM accounts a
      JOIN account_invites i ON a.id = i.account_id WHERE i.token_hash = ? AND i.expires_at > ? AND a.status != 'disabled'`)
      .bind(await digest(token), Date.now()).all<Account>()).results[0] ?? null
  }
  async accept(token: string, password: string, name: string) {
    return (await this.acceptCredential(token, password, name))?.account_id ?? null
  }
  async acceptCredential(token: string, password: string, name: string): Promise<PasswordCredential | null> {
    const invitation = await this.invitation(token)
    if (!invitation) return null
    const encoded = await hashPassword(password)
    const tokenHash = await digest(token)
    const now = Date.now()
    // Token consumption, password replacement, activation and revocation are one transaction.
    const eligible = `SELECT a.id FROM account_invites i JOIN accounts a ON a.id = i.account_id
      WHERE i.token_hash = ? AND i.expires_at > ? AND a.status != 'disabled'`
    const results = await this.db.batch([
      this.db.prepare(`INSERT INTO account_passwords (account_id, email, password_hash)
        SELECT a.id, lower(trim(a.email)), ? FROM accounts a WHERE a.id IN (${eligible})
        ON CONFLICT(account_id) DO UPDATE SET password_hash = excluded.password_hash`)
        .bind(encoded, tokenHash, now),
      this.db.prepare(`DELETE FROM account_sessions WHERE account_id IN (${eligible})`).bind(tokenHash, now),
      this.db.prepare(`UPDATE accounts SET name = ?, status = 'active' WHERE id IN (${eligible})`).bind(name, tokenHash, now),
      this.db.prepare('DELETE FROM account_invites WHERE token_hash = ?').bind(tokenHash),
    ])
    return Number(results[0].meta?.changes ?? 0) ? { account_id: invitation.id, password_hash: encoded } : null
  }
}
