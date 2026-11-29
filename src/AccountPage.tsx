import { useCallback, useEffect, useState } from 'react'
import { accountRequest, type Account, type AccountSession } from './accounts'
import { AcceptInvitation, InviteForm, PasswordForm } from './AccountSignIn'

export default function AccountPage({ session, error, onRefresh, onLegacySignIn, onLegacySignOut, onStartSession }: {
  session: AccountSession | null; error: string; onRefresh: () => Promise<void>;
  onLegacySignIn: () => void; onLegacySignOut: () => Promise<void>
  onStartSession: () => void
}) {
  const [users, setUsers] = useState<Account[]>([])
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState<{ url: string; email: string; purpose: 'setup' | 'reset' } | null>(null)
  const [copied, setCopied] = useState(false)
  const [inviteRole, setInviteRole] = useState<'coach' | 'admin'>('coach')
  const [signInMode, setSignInMode] = useState<'login' | 'register'>('login')
  const manageAdmins = Boolean(session?.canManageAdmins)
  const setupOwner = Boolean(session?.legacyAdmin && !session.identity)
  const [token, setToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('invite'))
  useEffect(() => {
    const readToken = () => setToken(new URLSearchParams(window.location.hash.slice(1)).get('invite'))
    window.addEventListener('hashchange', readToken)
    return () => window.removeEventListener('hashchange', readToken)
  }, [])
  const loadUsers = useCallback(async () => {
    if (!session?.isAdmin) { setUsers([]); return }
    const data = await accountRequest<{ users: Account[] }>('/api/accounts')
    setUsers(data.users)
  }, [session?.isAdmin])
  useEffect(() => { void loadUsers().catch(cause => setActionError(cause.message)) }, [loadUsers])
  async function act(path: string, method = 'POST', body?: unknown) {
    setBusy(true); setActionError('')
    try { await accountRequest(path, method, body); await onRefresh(); await loadUsers().catch(() => setUsers([])) }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Please try again.') }
    finally { setBusy(false) }
  }
  async function invite(body: unknown) {
    setBusy(true); setActionError(''); setLink(null); setCopied(false)
    try {
      const result = await accountRequest<{ token: string; email: string; purpose: 'setup' | 'reset' }>('/api/auth/invite', 'POST', body)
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
        {!session.identity ? <><div className="account-actions"><button className={`btn ${signInMode === 'login' ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={signInMode === 'login'} onClick={() => setSignInMode('login')}>Sign in</button><button className={`btn ${signInMode === 'register' ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={signInMode === 'register'} onClick={() => setSignInMode('register')}>Create coach account</button></div><p>{signInMode === 'register' ? 'Anyone can create a coach account. Choose a password and start building your own sessions immediately.' : 'Sign in with your email and the password you chose for ØkoJitsu.'}</p><PasswordForm key={signInMode} mode={signInMode} onRefresh={onRefresh} /><div className="account-help"><p>No invitation or ChatGPT account is needed. New accounts are coaches; only Johannes can grant administrator access.</p><p>Forgot your password? Ask an administrator for a new password reset link.</p></div></> : <>
          <h2>{session.user?.name || session.identity.name}</h2>
          <p className="account-email">{session.identity.email}</p>
          {session.user?.status === 'active' ? <p className="account-role">{session.user.role === 'admin' ? 'Admin' : 'Coach'} · Active</p>
            : session.user?.status === 'pending' ? <p>Your account setup is not finished. Open the latest setup link from an admin.</p>
            : session.user?.status === 'disabled' ? <p>Your editing access is disabled. Contact an admin to restore it.</p>
            : <p>Ask an admin for a setup link.</p>}
          {session.user?.status === 'active' && <button className="btn btn-primary" onClick={onStartSession}>Build a session</button>}
          {session.user?.status === 'active' && (session.authMethod === 'previous-account' ? <><p>Set an ØkoJitsu password to keep your existing account and sessions. Future sign-ins use your email and password.</p><PasswordForm mode="migrate" onRefresh={onRefresh} /></> : <details className="account-setup"><summary>Change password</summary><PasswordForm mode="change" onRefresh={onRefresh} /></details>)}
          <div className="account-actions"><button className="btn btn-secondary" onClick={() => void onRefresh()}>Refresh access</button><form action="/api/account/sign-out" method="post" target="_top"><button className="btn btn-secondary" type="submit">Sign out</button></form></div>
        </>}
        {session.legacyEnabled && <details className="account-setup" open={setupOwner}>
          <summary>Have the old shared admin password? Start here</summary>
          <ol className="account-steps"><li>Click “Enter existing admin password” and sign in with the shared password.</li><li>Below, click “Set up owner account”. Enter Johannes's name and the owner email set as the OWNER_EMAIL secret, then create a setup link.</li><li>Open that setup link and choose a personal password.</li><li>Sign in as Johannes. Existing coaches can then be upgraded with “Make admin”, or new administrators added with a setup link.</li></ol>
          <p>The shared password stops working automatically once two administrators have set up their personal passwords.</p>
          {!session.legacyAdmin ? <button className="btn btn-secondary" onClick={onLegacySignIn}>Enter existing admin password</button> : <>
            <button className="btn btn-secondary" onClick={() => void onLegacySignOut().then(onRefresh).catch(cause => setActionError(cause.message))}>End shared admin session</button>
          </>}
        </details>}
        {!session.user && <details className="account-setup"><summary>Already used the previous sign-in?</summary><p>If you already activated a ChatGPT-based account, open it once to set an ØkoJitsu password and keep your sessions.</p><a className="btn btn-secondary" href="/signin-with-chatgpt?return_to=%2F%3Faccount%3D1" target="_top">Open previous account</a></details>}
      </>}
    </div>
    {session?.isAdmin && <div className="card account-card">
      <div className="account-heading"><div><p className="sessions-eyebrow">Admin</p><h2>Users and administrators</h2></div><button className="btn btn-secondary" disabled={busy} onClick={() => void loadUsers().catch(cause => setActionError(cause.message))}>Refresh users</button></div>
      <p>Coaches can register themselves. {manageAdmins ? 'To upgrade a registered coach, find them below and click “Make admin”. They keep their existing password and sessions. Email addresses are not verified automatically; confirm who the person is before granting access.' : 'Only Johannes can grant or change administrator access.'}</p>
      <details className="account-setup" open={setupOwner}><summary>{setupOwner ? 'Set up your owner account' : 'Invite a new user with a setup link'}</summary>
      <ol className="account-steps"><li>Enter the person's name, email and role.</li><li>Create a setup link, copy it and send it to them.</li><li>They open the link and choose a password. Their account becomes active.</li></ol>
      <div className="account-actions"><button className={`btn ${inviteRole === 'coach' ? 'btn-primary' : 'btn-secondary'}`} disabled={busy} aria-pressed={inviteRole === 'coach'} onClick={() => setInviteRole('coach')}>Add coach</button>{(manageAdmins || setupOwner) && <button className={`btn ${inviteRole === 'admin' ? 'btn-primary' : 'btn-secondary'}`} disabled={busy} aria-pressed={inviteRole === 'admin'} onClick={() => setInviteRole('admin')}>{setupOwner ? 'Set up owner account' : 'Add administrator'}</button>}</div>
      <InviteForm key={`${inviteRole}-${manageAdmins}-${setupOwner}`} initialRole={manageAdmins || setupOwner ? inviteRole : 'coach'} allowAdmin={manageAdmins || setupOwner} setupOwner={setupOwner && inviteRole === 'admin'} onInvite={invite} busy={busy} />
      </details>
      {link && <div className="account-invitation" role="status"><strong>{link.purpose === 'reset' ? 'Password reset' : 'Account setup'} link for {link.email}</strong><p>{link.purpose === 'reset' ? 'Their current password still works until they use this link to choose a new one.' : 'The account becomes active when they use this link to choose a password.'} Copy and send the link privately. It expires in 48 hours and works once; a new link replaces the old one. No email has been sent.</p><textarea aria-label="Invitation link" readOnly value={link.url} onFocus={event => event.target.select()} /><button className="btn btn-primary" onClick={() => void navigator.clipboard.writeText(link.url).then(() => setCopied(true)).catch(() => setActionError('Select and copy the link above.'))}>{copied ? 'Link copied — ready to send' : 'Copy link'}</button>{setupOwner && <a className="btn btn-secondary" href={link.url}>Open my setup link</a>}</div>}
      <h3>Existing users</h3>
      {!users.length && <p>No accounts yet. Add yourself as an administrator first if you are using the old shared password.</p>}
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
