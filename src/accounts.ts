export type AccountRole = 'admin' | 'coach'
export type AccountStatus = 'pending' | 'active' | 'disabled'
export interface Account {
  id: string
  name: string
  email: string
  role: AccountRole
  status: AccountStatus
  isOwner?: boolean
}
export interface AccountSession {
  user: Account | null
  isAdmin: boolean
  canManageAdmins: boolean
}
export function canManageSession(isAdmin: boolean, userId: string | undefined, ownerId?: string | null) {
  return isAdmin || Boolean(userId && ownerId === userId)
}
