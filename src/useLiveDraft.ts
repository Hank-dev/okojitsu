import { useCallback, useEffect, useRef, useState } from 'react'

// A live draft is edited by several people at once. Each field change is sent
// as a patch after a short pause; the draft is re-read every second and merged
// without overwriting the field being typed in or edits that are not yet saved.

export const LIVE_DRAFT_TIMING = { saveDelayMs: 400, pollIntervalMs: 1000 } as const
export type LiveDraftStatus = 'saved' | 'saving' | 'error'
export type LiveDraftTerminalState = 'published' | 'discarded'

type Revisioned = { id: string; revision: number; isPublishing: boolean }

/** How one kind of draft is stored and merged. */
export type LiveDraftModel<Draft extends Revisioned, Path, Patch extends { path: Path }, Published> = {
  get(id: string): Promise<Draft>
  patch(id: string, patches: Patch[]): Promise<Draft>
  publish(id: string): Promise<Published>
  remove(id: string, options?: { onlyIfEmpty: boolean }): Promise<void>
  apply(draft: Draft, patches: Patch[]): Draft
  mergeRemote(local: Draft, remote: Draft, activePath: Path | null): Draft
}

function statusCode(error: unknown): number | null {
  const status = typeof error === 'object' && error !== null ? (error as { status?: unknown }).status : undefined
  return typeof status === 'number' ? status : null
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error('Unable to update the live draft.')
}

/** After a request settles, the newer edits that were queued behind it, one per path. */
export function getNewerDraftPatches<Path, Patch extends { path: Path }>(
  pending: ReadonlyMap<Path, Patch>,
  released: readonly Patch[],
): Patch[] {
  const queued = new Map<Path, Patch>()
  for (const patch of released) {
    const next = pending.get(patch.path)
    if (next && next !== patch) queued.set(next.path, next)
  }
  return [...queued.values()]
}

/** Starts `start` unless the same operation is already running; concurrent callers share its promise. */
export function startDraftOperation<T>(slot: { current: Promise<T> | null }, start: () => Promise<T>): Promise<T> {
  if (slot.current) return slot.current
  const operation = Promise.resolve().then(start)
  slot.current = operation
  const release = () => { if (slot.current === operation) slot.current = null }
  void operation.then(release, release)
  return operation
}

/** Saves every pending patch once and waits for in-flight saves; true when nothing is left unsaved. */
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
    if (!inFlight.length && !unattempted.length) return success && !pending.length && !queue.hasFailedPatches()
    for (const patch of unattempted) attempted.add(patch)
    const settling = [...inFlight]
    if (unattempted.length) settling.push(queue.save(unattempted))
    success = (await Promise.all(settling)).every(Boolean) && success
  }
  return false
}

/** Takes a newer remote revision, keeping the focused field and re-applying unsaved local patches. */
export function mergeLiveDraft<Draft extends Revisioned, Path, Patch extends { path: Path }>(
  model: Pick<LiveDraftModel<Draft, Path, Patch, unknown>, 'apply' | 'mergeRemote'>,
  local: Draft,
  remote: Draft,
  activePath: Path | null,
  pending: Iterable<Patch>,
): Draft {
  if (remote.revision < local.revision) return local
  let merged = model.mergeRemote(local, remote, activePath)
  for (const patch of pending) if (patch.path !== activePath) merged = model.apply(merged, [patch])
  return merged
}

/** A draft that disappeared was published if this client or the server had started publishing it. */
export function terminalStateOf(draft: Pick<Revisioned, 'isPublishing'>, publishIntent: boolean): LiveDraftTerminalState {
  return draft.isPublishing || publishIntent ? 'published' : 'discarded'
}

export function useLiveDraft<Draft extends Revisioned, Path, Patch extends { path: Path }, Published>(
  initial: Draft,
  onPublished: (value: Published) => void,
  model: LiveDraftModel<Draft, Path, Patch, Published>,
) {
  const [draft, setDraft] = useState(initial)
  const [status, setStatus] = useState<LiveDraftStatus>('saved')
  const [error, setError] = useState<Error | null>(null)
  const [terminalState, setTerminalState] = useState<LiveDraftTerminalState | null>(null)

  const draftRef = useRef(initial)
  const onPublishedRef = useRef(onPublished)
  const mountedRef = useRef(true)
  const errorRef = useRef<Error | null>(null)
  const terminalRef = useRef<LiveDraftTerminalState | null>(null)
  const activePathRef = useRef<Path | null>(null)
  const saveTimerRef = useRef<number | null>(null)
  const pollingRef = useRef<number | null>(null)
  const pollingInFlightRef = useRef(false)
  const publishIntentRef = useRef(false)
  const publishInFlightRef = useRef(false)
  const publishPromiseRef = useRef<Promise<Published | null> | null>(null)
  const closePromiseRef = useRef<Promise<boolean> | null>(null)
  const pendingRef = useRef(new Map<Path, Patch>())
  const failedRef = useRef(new Set<Path>())
  const inFlightPathsRef = useRef(new Set<Path>())
  const inFlightRef = useRef(new Map<Path, Promise<boolean>>())

  useEffect(() => { onPublishedRef.current = onPublished }, [onPublished])

  const active = () => mountedRef.current && terminalRef.current === null
  const replaceDraft = useCallback((next: Draft) => { draftRef.current = next; setDraft(next) }, [])
  const getDraft = useCallback(() => draftRef.current, [])
  const getError = useCallback(() => errorRef.current, [])
  const setLiveError = useCallback((next: Error | null) => { errorRef.current = next; setError(next) }, [])
  const clearSaveTimers = useCallback(() => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = null
  }, [])
  const stopPolling = useCallback(() => {
    if (pollingRef.current !== null) window.clearInterval(pollingRef.current)
    pollingRef.current = null
  }, [])

  const markTerminal = useCallback((next: LiveDraftTerminalState) => {
    if (terminalRef.current !== null) return false
    terminalRef.current = next
    publishIntentRef.current = false
    publishInFlightRef.current = false
    clearSaveTimers()
    stopPolling()
    if (mountedRef.current) { setTerminalState(next); setLiveError(null); setStatus('saved') }
    return true
  }, [clearSaveTimers, setLiveError, stopPolling])

  /** 404 means someone else published or discarded the draft; anything else is shown with a retry. */
  const fail = useCallback((cause: unknown, failedPatches: Patch[] = []) => {
    if (statusCode(cause) === 404 && terminalRef.current === null) {
      markTerminal(terminalStateOf(draftRef.current, publishIntentRef.current))
    } else if (mountedRef.current && terminalRef.current === null) {
      for (const patch of failedPatches) failedRef.current.add(patch.path)
      setLiveError(asError(cause))
      setStatus('error')
    }
  }, [markTerminal, setLiveError])

  const save = useCallback(async (requested: Patch[]): Promise<boolean> => {
    if (!active()) return false
    const patches = requested.filter(patch => pendingRef.current.get(patch.path) === patch && !inFlightPathsRef.current.has(patch.path))
    if (!patches.length) {
      const inFlight = new Set(requested.filter(patch => pendingRef.current.get(patch.path) === patch)
        .flatMap(patch => inFlightRef.current.get(patch.path) ?? []))
      return inFlight.size ? (await Promise.all(inFlight)).every(Boolean) : true
    }
    for (const patch of patches) inFlightPathsRef.current.add(patch.path)
    setStatus('saving')

    // Assigned before the body runs, so `finally` can compare even if `patch` throws synchronously.
    let operation: Promise<boolean> = Promise.resolve(true)
    operation = (async () => {
      try {
        const remote = await model.patch(draftRef.current.id, patches)
        if (!active()) return false
        for (const patch of patches) {
          if (pendingRef.current.get(patch.path) === patch) pendingRef.current.delete(patch.path)
          failedRef.current.delete(patch.path)
        }
        replaceDraft(mergeLiveDraft(model, draftRef.current, remote, activePathRef.current, pendingRef.current.values()))
        return true
      } catch (saveError) {
        fail(saveError, patches)
        return false
      } finally {
        const queued = getNewerDraftPatches(pendingRef.current, patches)
        for (const patch of patches) {
          inFlightPathsRef.current.delete(patch.path)
          if (inFlightRef.current.get(patch.path) === operation) inFlightRef.current.delete(patch.path)
        }
        if (active()) {
          if (failedRef.current.size) setStatus('error')
          else if (!pendingRef.current.size && !inFlightPathsRef.current.size) { setLiveError(null); setStatus('saved') }
          else setStatus('saving')
          if (queued.length) void save(queued)
        }
      }
    })()
    for (const patch of patches) inFlightRef.current.set(patch.path, operation)
    return operation
  }, [fail, model, replaceDraft, setLiveError])

  const poll = useCallback(async () => {
    if (!active() || pollingInFlightRef.current || publishInFlightRef.current) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    pollingInFlightRef.current = true
    try {
      const remote = await model.get(draftRef.current.id)
      if (!active() || publishInFlightRef.current) return
      // A publish that failed on the server no longer counts as ours.
      if (!remote.isPublishing) publishIntentRef.current = false
      replaceDraft(mergeLiveDraft(model, draftRef.current, remote, activePathRef.current, pendingRef.current.values()))
      if (!errorRef.current && !pendingRef.current.size && !inFlightPathsRef.current.size) setStatus('saved')
    } catch (pollError) {
      if (!publishInFlightRef.current) fail(pollError)
    } finally {
      pollingInFlightRef.current = false
    }
  }, [fail, model, replaceDraft])

  const beginField = useCallback((path: Path) => {
    if (terminalRef.current === null) activePathRef.current = path
  }, [])

  const endField = useCallback((path: Path) => {
    if (activePathRef.current === path) activePathRef.current = null
  }, [])

  const update = useCallback((patch: Patch) => {
    if (terminalRef.current !== null) return
    const next = model.apply(draftRef.current, [patch])
    pendingRef.current.set(patch.path, patch)
    failedRef.current.delete(patch.path)
    replaceDraft(next)
    setLiveError(null)
    setStatus('saving')
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null
      const batch = [...pendingRef.current.values()].filter(entry => !failedRef.current.has(entry.path))
      if (batch.length) void save(batch)
    }, LIVE_DRAFT_TIMING.saveDelayMs)
  }, [model, replaceDraft, save, setLiveError])

  const retry = useCallback(async () => {
    if (terminalRef.current !== null) return false
    setLiveError(null)
    const inFlight = [...inFlightRef.current.values()]
    if (inFlight.length) await Promise.all(inFlight)
    const pending = [...pendingRef.current.values()]
    if (pending.length) return save(pending)
    await poll()
    return terminalRef.current === null && !errorRef.current
  }, [poll, save, setLiveError])

  const flushPending = useCallback(() => {
    clearSaveTimers()
    return flushDraftPatches({
      isActive: active,
      pendingPatches: () => [...pendingRef.current.values()],
      inFlightPromises: () => inFlightRef.current.values(),
      hasFailedPatches: () => Boolean(failedRef.current.size),
      save,
    })
  }, [clearSaveTimers, save])

  const close = useCallback(() => startDraftOperation(closePromiseRef, flushPending), [flushPending])

  const publish = useCallback(() => startDraftOperation(publishPromiseRef, async () => {
    if (terminalRef.current !== null || !(await flushPending()) || terminalRef.current !== null) return null
    publishIntentRef.current = true
    publishInFlightRef.current = true
    try {
      const published = await model.publish(draftRef.current.id)
      if (active() && markTerminal('published')) onPublishedRef.current(published)
      return published
    } catch (publishError) {
      fail(publishError)
      return null
    } finally {
      publishInFlightRef.current = false
    }
  }), [fail, flushPending, markTerminal, model])

  const discard = useCallback(async (options?: { onlyIfEmpty: boolean }) => {
    if (terminalRef.current !== null) return false
    try {
      await model.remove(draftRef.current.id, options)
      return markTerminal('discarded')
    } catch (discardError) {
      fail(discardError)
      return false
    }
  }, [fail, markTerminal, model])

  useEffect(() => {
    mountedRef.current = true
    const runVisiblePoll = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') void poll()
    }
    const handleOnline = () => {
      if (pendingRef.current.size || failedRef.current.size) void retry()
      else runVisiblePoll()
    }
    pollingRef.current = window.setInterval(runVisiblePoll, LIVE_DRAFT_TIMING.pollIntervalMs)
    window.addEventListener('online', handleOnline)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', runVisiblePoll)
    return () => {
      mountedRef.current = false
      clearSaveTimers()
      stopPolling()
      window.removeEventListener('online', handleOnline)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', runVisiblePoll)
    }
  }, [clearSaveTimers, poll, retry, stopPolling])

  return { draft, getDraft, getError, status, error, terminalState, beginField, endField, update, close, retry, publish, discard }
}
