import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

// Execute the hook itself with controlled React primitives and browser timers.
// This keeps asynchronous save tests deterministic without a DOM dependency.
export function mountHook(url, exportName, initial, dependencies, onPublished = () => {}, args = []) {
  const source = stripTypeScriptTypes(readFileSync(url, 'utf8'))
    .replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*$/gm, '')
    .replace(/^export /gm, '')
  const slots = [], effects = [], timers = new Map()
  let cursor = 0, timerId = 0, clock = 0, result
  const same = (left, right) => left && right && left.length === right.length && left.every((item, index) => Object.is(item, right[index]))
  const react = {
    useState(initialValue) {
      const index = cursor++
      if (!(index in slots)) slots[index] = initialValue
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value }]
    },
    useRef(current) {
      const index = cursor++
      if (!(index in slots)) slots[index] = { current }
      return slots[index]
    },
    useCallback(callback, deps) {
      const index = cursor++
      if (!same(slots[index]?.deps, deps)) slots[index] = { callback, deps }
      return slots[index].callback
    },
    useEffect(callback, deps) {
      const index = cursor++
      if (!same(slots[index]?.deps, deps)) effects.push(() => {
        slots[index]?.cleanup?.()
        slots[index] = { deps, cleanup: callback() }
      })
    },
  }
  const addTimer = (callback, delay, interval) => {
    const id = ++timerId
    timers.set(id, { callback, due: clock + delay, interval })
    return id
  }
  const listeners = new Map()
  const window = {
    addEventListener: (type, listener) => listeners.set(listener, type),
    removeEventListener: (_type, listener) => listeners.delete(listener),
    setTimeout: (callback, delay) => addTimer(callback, delay, null),
    clearTimeout: id => timers.delete(id),
    setInterval: (callback, delay) => addTimer(callback, delay, delay),
    clearInterval: id => timers.delete(id),
  }
  const bindings = { ...react, window, ...dependencies }
  const hook = new Function(...Object.keys(bindings), `${source}\nreturn ${exportName}`)(...Object.values(bindings))
  const render = () => {
    cursor = 0
    result = hook(initial, onPublished, ...args)
    while (effects.length) effects.shift()()
    return result
  }
  render()
  return {
    get result() { return result },
    render,
    advance(ms) {
      const end = clock + ms
      while (true) {
        const next = [...timers.entries()].filter(([, timer]) => timer.due <= end).sort((a, b) => a[1].due - b[1].due)[0]
        if (!next) break
        const [id, timer] = next
        clock = timer.due
        if (timer.interval === null) timers.delete(id)
        else timer.due += timer.interval
        timer.callback()
      }
      clock = end
    },
    emit(type) { for (const [listener, listenerType] of [...listeners]) if (listenerType === type) listener() },
    unmount() { for (const slot of slots) slot?.cleanup?.() },
  }
}
