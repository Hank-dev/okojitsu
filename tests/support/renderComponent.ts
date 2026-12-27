import { readFileSync } from 'node:fs'
import ts from 'typescript'

export type Element = { type: unknown; props: Record<string, any>; children: any[] }

const isElement = (value: any): value is Element => Boolean(value) && typeof value === 'object' && 'type' in value && 'props' in value && 'children' in value

/** An element and everything inside it, also elements passed as props. */
export const elementsIn = (value: any): Element[] => Array.isArray(value)
  ? value.flatMap(elementsIn)
  : isElement(value) ? [value, ...Object.values(value.props).flatMap(elementsIn), ...elementsIn(value.children)] : []

export const textOf = (value: any): string => Array.isArray(value)
  ? value.map(textOf).join('')
  : isElement(value) ? textOf(value.children) : typeof value === 'string' || typeof value === 'number' ? String(value) : ''

/**
 * Runs the real component from `src/<name>.tsx` without a DOM, with its imports replaced by `bindings`.
 * Child components show as elements, state is kept between renders, and effects do not run.
 */
export function renderComponent<P extends object>(name: string, bindings: Record<string, unknown>, initialProps: P) {
  const source = readFileSync(new URL(`../../src/${name}.tsx`, import.meta.url), 'utf8')
    .replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*$/gm, '')
    .replace(`export default function ${name}`, `function ${name}`)
  const compiled = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText
  const state: any[] = []
  let cursor = 0
  let props = initialProps
  const slot = (initial: () => unknown) => {
    const at = cursor++
    if (!(at in state)) state[at] = initial()
    return at
  }
  const scope: Record<string, unknown> = {
    React: {
      createElement: (type: unknown, elementProps: any, ...children: any[]): Element => ({ type, props: elementProps ?? {}, children }),
      Fragment: 'Fragment',
    },
    useState: (initial: any) => {
      const at = slot(() => typeof initial === 'function' ? initial() : initial)
      return [state[at], (next: any) => { state[at] = typeof next === 'function' ? next(state[at]) : next }]
    },
    useRef: (current: unknown) => state[slot(() => ({ current }))],
    useMemo: (compute: () => unknown) => compute(),
    useCallback: (callback: unknown) => callback,
    useEffect: () => {},
    window: { requestAnimationFrame: () => {}, sessionStorage: { getItem: () => null, setItem: () => {} } },
    ...bindings,
  }
  const component = new Function(...Object.keys(scope), `${compiled}\nreturn ${name}`)(...Object.values(scope)) as (props: P) => unknown

  const all = () => { cursor = 0; return elementsIn(component(props)) }
  const find = (predicate: (element: Element) => boolean) => {
    const element = all().find(predicate)
    if (!element) throw new Error(`Expected element not found: ${predicate}`)
    return element
  }
  return {
    all,
    find,
    /** The button with this text or label. */
    button: (label: string) => find(element => element.type === 'button' && (element.props['aria-label'] ?? textOf(element)) === label),
    has: (className: string) => all().some(element => String(element.props.className ?? '').split(' ').includes(className)),
    setProps: (next: Partial<P>) => { props = { ...props, ...next } },
  }
}
