import type { Account } from '../accounts'
import { canManageAdministrators, ownerEmail } from './owner'
import { D1AccountStore } from './accountStore'
import { normalizedEmail, PasswordAuth, sessionCookie, validEmail, validPassword, type PasswordCredential } from './passwordAuth'

const reply = (data: unknown, status = 200, cookie?: string) => new Response(JSON.stringify(data), { status, headers: {
  'content-type': 'application/json', 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}),
} })
const fail = (error: string, status = 400) => reply({ error }, status)

export async function passwordRoutes(request: Request, auth: PasswordAuth, accounts: D1AccountStore, user: Account | null, isAdmin: boolean, previousAccount: boolean, legacyAdmin: boolean): Promise<Response> {
  if (request.method !== 'POST') return fail('Method not allowed.', 405)
  // These endpoints only accept small JSON payloads, including password setup forms.
  if (!request.headers.get('content-type')?.startsWith('application/json')) return fail('JSON is required.', 415)
  const reader = request.body?.getReader()
  if (!reader) return fail('A request body is required.')
  const chunks: Uint8Array[] = []; let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > 8192) { await reader.cancel(); return fail('Request too large.', 413) }
    chunks.push(value)
  }
  let body: Record<string, unknown>
  try {
    const bytes = new Uint8Array(length); let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
    const parsed = JSON.parse(new TextDecoder().decode(bytes))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail('Invalid request.')
    body = parsed
  } catch { return fail('Invalid request.') }
  const path = new URL(request.url).pathname
  const ip = request.headers.get('cf-connecting-ip') || 'unknown'
  const startSession = async (credential: PasswordCredential) => {
    const token = await auth.session(credential.account_id, credential.password_hash)
    if (token) return reply({ ok: true }, 200, sessionCookie(token))
    if ((await accounts.get(credential.account_id))?.status === 'active') return fail('Email or password is incorrect.', 401)
    return fail('This account is no longer active.', 403)
  }

  if (path === '/api/auth/register') {
    const email = normalizedEmail(body.email)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!validEmail(email) || !name || name.length > 100) return fail('Enter your name and a valid email.')
    if (!validPassword(body.password)) return fail('Use a password of at least 15 characters (maximum 256).')
    if (!await auth.throttle(`register-ip:${ip}`, 5)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    if (email === ownerEmail) return fail('This address is reserved for the owner. Use your existing account or administrator setup link.', 409)
    const credential = await auth.register(name, email, body.password)
    return credential ? startSession(credential) : fail('This email already has an account. Sign in or ask an administrator for a password reset link.', 409)
  }

  if (path === '/api/auth/login') {
    const email = normalizedEmail(body.email)
    if (!validEmail(email) || typeof body.password !== 'string' || !body.password.length || body.password.length > 256) return fail('Email or password is incorrect.', 401)
    if (!await auth.throttle(`login-ip:${ip}`, 50) || !await auth.throttle(`login-email:${email}`, 10)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    const credential = await auth.loginCredential(email, body.password)
    return credential ? startSession(credential) : fail('Email or password is incorrect.', 401)
  }
  if (path === '/api/auth/invitation') {
    if (!await auth.throttle(`invite-read:${ip}`, 100)) return fail('Too many attempts. Try again later.', 429)
    const invite = await auth.invitation(typeof body.token === 'string' ? body.token : '')
    return invite ? reply({ name: invite.name, email: invite.email }) : fail('This link has expired or was already used. Ask an admin for a new one.', 410)
  }
  if (path === '/api/auth/accept') {
    if (!validPassword(body.password)) return fail('Use a password of at least 15 characters (maximum 256).')
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name || name.length > 100) return fail('Enter your name (maximum 100 characters).')
    if (!await auth.throttle(`invite-accept:${ip}`, 30)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    const credential = await auth.acceptCredential(typeof body.token === 'string' ? body.token : '', body.password, name)
    return credential ? startSession(credential) : fail('This link has expired or was already used. Ask an admin for a new one.', 410)
  }
  if (path === '/api/auth/invite') {
    if (!isAdmin) return fail('Admin access is required.', 403)
    const actor = { userId: user?.id ?? null, legacyAdmin }
    const canBootstrap = async (target: Account) => !user && legacyAdmin && target.role === 'admin'
      && target.status === 'pending' && normalizedEmail(target.email) === ownerEmail && !await auth.hasPassword(target.id)
    let target: Account | null
    if (typeof body.accountId === 'string') {
      target = await accounts.get(body.accountId)
      if (!target || target.status === 'disabled') return fail('Restore this account before creating a link.', 409)
      if ((target.role === 'admin' || normalizedEmail(target.email) === ownerEmail) && !canManageAdministrators(user) && !await canBootstrap(target)) return fail('Only Johannes can reset administrator accounts.', 403)
    } else {
      const email = normalizedEmail(body.email)
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (!validEmail(email) || !name || name.length > 100 || !['coach', 'admin'].includes(body.role as string)) return fail('Enter a name, valid email and role.')
      // The shared password can bootstrap the owner, but cannot grant admin
      // rights to other addresses. Public registration reserves the owner email.
      const ownerSetup = !user && legacyAdmin && email === ownerEmail && body.role === 'admin'
      if ((body.role === 'admin' || email === ownerEmail) && !canManageAdministrators(user) && !ownerSetup) return fail('Only Johannes can add administrators.', 403)
      const existing = (await accounts.findEmail(email))[0]
      if (existing) {
        if (!ownerSetup || !await canBootstrap(existing)) return fail('This email already has an account. Use its setup/reset link button below.', 409)
        target = existing
      } else target = await accounts.createInvitedAuthorized(name, email, body.role as 'admin' | 'coach', actor)
      if (!target) return fail('This email already has an account. Refresh the user list below.', 409)
    }
    const token = await auth.inviteAuthorized(target.id, actor)
    return token ? reply({ token, email: target.email, purpose: target.status === 'pending' ? 'setup' : 'reset' })
      : fail('Account access changed. Refresh the user list and try again.', 403)
  }
  if (path === '/api/auth/migrate' || path === '/api/auth/change-password') {
    if (!user || user.status !== 'active') return fail('Sign in first.', 401)
    if (!validPassword(body.password)) return fail('Use a password of at least 15 characters (maximum 256).')
    if (!await auth.throttle(`password-change:${user.id}`, 10)) return fail('Too many attempts. Try again in 15 minutes.', 429)
    let credential: PasswordCredential | null
    if (path === '/api/auth/migrate') {
      if (!previousAccount || await auth.hasPassword(user.id)) return fail('Use your existing password to make this change.', 403)
      credential = await auth.migratePassword(user.id, body.password)
    } else {
      if (typeof body.currentPassword !== 'string' || body.currentPassword.length > 256) return fail('Current password is incorrect.', 401)
      credential = await auth.changePassword(user.id, body.currentPassword, body.password)
      if (!credential) return fail('Current password is incorrect or was changed. Please try again.', 401)
    }
    return credential ? startSession(credential) : fail('Unable to set your password. Try again.', 409)
  }
  return fail('Not found.', 404)
}
