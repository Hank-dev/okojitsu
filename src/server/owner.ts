import type { Account } from '../accounts'

// The owner address comes from the OWNER_EMAIL secret, never from source.
// Unset means no account is the owner: administrator management stays locked.
export let ownerEmail = ''

export function configureOwner(environment: { OWNER_EMAIL?: string }) {
  ownerEmail = (environment.OWNER_EMAIL ?? '').trim().toLowerCase()
}

export function isOwnerEmail(email: string) {
  return ownerEmail !== '' && email.trim().toLowerCase() === ownerEmail
}

export function canManageAdministrators(user: Account | null) {
  return user?.status === 'active' && user.role === 'admin' && isOwnerEmail(user.email)
}
