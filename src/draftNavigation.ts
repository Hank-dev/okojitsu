export type DraftExitGuard = () => Promise<boolean>
export type RegisterDraftExitGuard = (guard: DraftExitGuard) => () => void

/** Editors stay mounted until their pending changes have been saved. */
export function createDraftNavigation() {
  const guards = new Set<DraftExitGuard>()
  let inFlight: Promise<boolean> | null = null

  const register: RegisterDraftExitGuard = guard => {
    guards.add(guard)
    return () => { guards.delete(guard) }
  }

  const navigate = (action: () => void): Promise<boolean> => {
    if (inFlight) return inFlight
    const operation = (async () => {
      // Flush a nested game form before the session editor containing it.
      for (const guard of [...guards].reverse()) {
        if (!await guard()) return false
      }
      action()
      return true
    })()
    inFlight = operation
    void operation.finally(() => { if (inFlight === operation) inFlight = null }).catch(() => {})
    return operation
  }

  return { register, navigate }
}
