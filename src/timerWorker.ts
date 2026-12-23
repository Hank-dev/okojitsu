// Lightweight same-origin worker for reliable timer ticks when a mobile tab is backgrounded.
let intervalId: ReturnType<typeof setInterval> | null = null

const workerScope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<{ type?: string; intervalMs?: number }>) => void) | null
  postMessage: (message: { type: 'tick'; nowMs: number }) => void
}

workerScope.onmessage = (event) => {
  const type = event.data?.type
  if (type === 'start') {
    const intervalMs = Math.max(100, Math.min(1000, Number(event.data?.intervalMs) || 250))
    if (intervalId !== null) clearInterval(intervalId)
    intervalId = setInterval(() => {
      workerScope.postMessage({ type: 'tick', nowMs: Date.now() })
    }, intervalMs)
    return
  }
  if (type === 'stop' && intervalId !== null) {
    clearInterval(intervalId)
    intervalId = null
  }
}
