import { useCallback, useEffect, useState } from 'react'
import { api, resetApiCache } from './api'
import type { Account, AccountSession } from './accounts'
import { AcceptInvitation, InviteForm, PasswordForm } from './AccountSignIn'

export default function AccountPage({ session, error, onRefresh, onStartSession }: {
  session: AccountSession | null; error: string; onRefresh: () => Promise<void>; onStartSession: () => void
}) {
  const [users, setUsers] = useState<Account[]>([])
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState<{ url: string; email: string; purpose: 'setup' | 'reset' } | null>(null)
  const [copied, setCopied] = useState(false)
  const [inviteRole, setInviteRole] = useState<'coach' | 'admin'>('coach')
  const [signInMode, setSignInMode] = useState<'login' | 'register'>('login')
  const manageAdmins = Boolean(session?.canManageAdmins)
  const [token, setToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('invite'))
  useEffect(() => {
    const readToken = () => setToken(new URLSearchParams(window.location.hash.slice(1)).get('invite'))
    window.addEventListener('hashchange', readToken)
    return () => window.removeEventListener('hashchange', readToken)
  }, [])
  const loadUsers = useCallback(async () => {
    if (!session?.isAdmin) { setUsers([]); return }
    const data = await api<{ users: Account[] }>('/api/accounts')
    setUsers(data.users)
  }, [session?.isAdmin])
  useEffect(() => { void loadUsers().catch(cause => setActionError(cause.message)) }, [loadUsers])
  async function act(path: string, method = 'POST', body?: unknown) {
    setBusy(true); setActionError('')
    try { await api(path, method, body); await onRefresh(); await loadUsers().catch(() => setUsers([])) }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Please try again.') }
    finally { setBusy(false) }
  }
  async function invite(body: unknown) {
    setBusy(true); setActionError(''); setLink(null); setCopied(false)
    try {
      const result = await api<{ token: string; email: string; purpose: 'setup' | 'reset' }>('/api/auth/invite', 'POST', body)
      setLink({ url: `${window.location.origin}/?account=1#invite=${result.token}`, email: result.email, purpose: result.purpose }); await loadUsers()
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Unable to create invitation.') }
    finally { setBusy(false) }
  }
  if (token) return <AcceptInvitation token={token} onRefresh={onRefresh} />
  return <section className="account-page">
    <div className="card account-card">
      <p className="sessions-eyebrow">ØkoJitsu coaches</p>
      <h1>Your account</h1>
      {(error || actionError) && <p role="alert" className="builder-session-error">{error || actionError}</p>}
      {!session ? <><p>{error ? 'Your account could not be loaded.' : 'Loading your account…'}</p><button className="btn btn-secondary" onClick={() => void onRefresh()}>Retry</button></> : <>
        {!session.user ? <><div className="account-actions"><button className={`btn ${signInMode === 'login' ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={signInMode === 'login'} onClick={() => setSignInMode('login')}>Sign in</button><button className={`btn ${signInMode === 'register' ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={signInMode === 'register'} onClick={() => setSignInMode('register')}>Create coach account</button></div><p>{signInMode === 'register' ? 'Anyone can create a coach account. Choose a password and start building your own sessions immediately.' : 'Sign in with your email and the password you chose for ØkoJitsu.'}</p><PasswordForm key={signInMode} mode={signInMode} onRefresh={onRefresh} /><div className="account-help"><p>No invitation is needed. New accounts are coaches; only Johannes can grant administrator access.</p><p>Forgot your password? Ask an administrator for a new password reset link.</p></div></> : <>
          <h2>{session.user.name}</h2>
          <p className="account-email">{session.user.email}</p>
          {session.user.status === 'active' ? <p className="account-role">{session.user.role === 'admin' ? 'Admin' : 'Coach'} · Active</p>
            : session.user.status === 'pending' ? <p>Your account setup is not finished. Open the latest setup link from an admin.</p>
            : <p>Your editing access is disabled. Contact an admin to restore it.</p>}
          {session.user.status === 'active' && <><button className="btn btn-primary" onClick={onStartSession}>Build a session</button>
            <details className="account-setup"><summary>Change password</summary><PasswordForm mode="change" onRefresh={onRefresh} /></details></>}
          <div className="account-actions"><button className="btn btn-secondary" onClick={() => void onRefresh()}>Refresh access</button><form action="/api/account/sign-out" method="post" target="_top" onSubmit={() => resetApiCache()}><button className="btn btn-secondary" type="submit">Sign out</button></form></div>
        </>}
      </>}
    </div>
    {session?.isAdmin && <div className="card account-card">
      <div className="account-heading"><div><p className="sessions-eyebrow">Admin</p><h2>Users and administrators</h2></div><button className="btn btn-secondary" disabled={busy} onClick={() => void loadUsers().catch(cause => setActionError(cause.message))}>Refresh users</button></div>
      <p>Coaches can register themselves. {manageAdmins ? 'To upgrade a registered coach, find them below and click “Make admin”. They keep their existing password and sessions. Email addresses are not verified automatically; confirm who the person is before granting access.' : 'Only Johannes can grant or change administrator access.'}</p>
      <details className="account-setup"><summary>Invite a new user with a setup link</summary>
      <ol className="account-steps"><li>Enter the person's name, email and role.</li><li>Create a setup link, copy it and send it to them.</li><li>They open the link and choose a password. Their account becomes active.</li></ol>
      <div className="account-actions"><button className={`btn ${inviteRole === 'coach' ? 'btn-primary' : 'btn-secondary'}`} disabled={busy} aria-pressed={inviteRole === 'coach'} onClick={() => setInviteRole('coach')}>Add coach</button>{manageAdmins && <button className={`btn ${inviteRole === 'admin' ? 'btn-primary' : 'btn-secondary'}`} disabled={busy} aria-pressed={inviteRole === 'admin'} onClick={() => setInviteRole('admin')}>Add administrator</button>}</div>
      <InviteForm key={`${inviteRole}-${manageAdmins}`} initialRole={manageAdmins ? inviteRole : 'coach'} allowAdmin={manageAdmins} onInvite={invite} busy={busy} />
      </details>
      {link && <div className="account-invitation" role="status"><strong>{link.purpose === 'reset' ? 'Password reset' : 'Account setup'} link for {link.email}</strong><p>{link.purpose === 'reset' ? 'Their current password still works until they use this link to choose a new one.' : 'The account becomes active when they use this link to choose a password.'} Copy and send the link privately. It expires in 48 hours and works once; a new link replaces the old one. No email has been sent.</p><textarea aria-label="Invitation link" readOnly value={link.url} onFocus={event => event.target.select()} /><button className="btn btn-primary" onClick={() => void navigator.clipboard.writeText(link.url).then(() => setCopied(true)).catch(() => setActionError('Select and copy the link above.'))}>{copied ? 'Link copied — ready to send' : 'Copy link'}</button></div>}
      <h3>Existing users</h3>
      {!users.length && <p>No accounts yet.</p>}
      <div className="account-users">{users.map(user => <div className="account-user" key={user.id}>
        <div><strong>{user.name}</strong><span className="account-email">{user.email}</span><span>{user.role === 'admin' ? 'Administrator' : 'Coach'} · {user.status === 'pending' ? 'Waiting for password setup' : user.status === 'disabled' ? 'Access disabled' : 'Active'}</span></div>
        <div className="account-actions">
          {(user.role !== 'admin' || manageAdmins) && (user.status === 'disabled' ? <button className="btn btn-primary" disabled={busy} onClick={() => void act('/api/accounts', 'PATCH', { id: user.id, role: 'coach', status: 'active' })}>Restore as coach</button> : <button className="btn btn-secondary" disabled={busy} onClick={() => void invite({ accountId: user.id })}>{user.status === 'pending' ? 'New setup link' : 'Reset password'}</button>)}
          {user.status === 'active' && manageAdmins && !user.isOwner && <button className="btn btn-secondary" disabled={busy} onClick={() => {
            if (window.confirm(`${user.role === 'admin' ? 'Remove admin access from' : 'Give full admin access to'} ${user.name} (${user.email})?${user.role === 'coach' ? ' Confirm that you know who owns this account. Email addresses are not automatically verified.' : ''}`)) void act('/api/accounts', 'PATCH', { id: user.id, role: user.role === 'admin' ? 'coach' : 'admin', status: 'active' })
          }}>{user.role === 'admin' ? 'Make coach' : 'Make admin'}</button>}
          {user.status !== 'disabled' && !user.isOwner && (user.role !== 'admin' || manageAdmins) && <button className="btn btn-secondary" disabled={busy} onClick={() => {
            if (window.confirm(`Disable editing access for ${user.name}?`)) void act('/api/accounts', 'PATCH', { id: user.id, role: user.role, status: 'disabled' })
          }}>Disable access</button>}
        </div>
      </div>)}</div>
    </div>}
  </section>
}
