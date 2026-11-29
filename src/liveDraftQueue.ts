export function getNewerDraftPatches<Path, Patch extends { path: Path }>(
  pending: ReadonlyMap<Path, Patch>,
  released: readonly Patch[],
): Patch[] {
  const queued: Patch[] = []
  const queuedPaths = new Set<Path>()
  for (const patch of released) {
    const next = pending.get(patch.path)
    if (next && next !== patch && !queuedPaths.has(next.path)) {
      queued.push(next)
      queuedPaths.add(next.path)
    }
  }
  return queued
}

export function startDraftOperation<T>(
  slot: { current: Promise<T> | null },
  start: () => Promise<T>,
): Promise<T> {
  if (slot.current) return slot.current
  const operation = Promise.resolve().then(start)
  slot.current = operation
  const release = () => { if (slot.current === operation) slot.current = null }
  void operation.then(release, release)
  return operation
}

export async function flushDraftPatches<Patch>(queue: {
  isActive: () => boolean
  pendingPatches: () => readonly Patch[]
  inFlightPromises: () => Iterable<Promise<boolean>>
  hasFailedPatches: () => boolean
  save: (patches: Patch[]) => Promise<boolean>
}): Promise<boolean> {
  const attempted = new Set<Patch>()
  let success = true
  while (queue.isActive()) {
    const inFlight = [...new Set(queue.inFlightPromises())]
    const pending = queue.pendingPatches()
    const unattempted = pending.filter(patch => !attempted.has(patch))
    if (!inFlight.length && !unattempted.length) {
      return success && !pending.length && !queue.hasFailedPatches()
    }
    for (const patch of unattempted) attempted.add(patch)
    const settling = [...inFlight]
    if (unattempted.length) settling.push(queue.save(unattempted))
    success = (await Promise.all(settling)).every(Boolean) && success
  }
  return false
}
