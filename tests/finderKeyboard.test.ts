import assert from 'node:assert/strict'
import test from 'node:test'
import { nextInDirection, type Arrow, type Box } from '../src/finderKeyboard.ts'

const box = (left: number, top: number, width = 100, height = 40): Box => ({ left, top, right: left + width, bottom: top + height })

/** Names of the boxes reached by pressing the arrows one after another; a press with nowhere to go stays put. */
function walk(boxes: Record<string, Box>, start: string, arrows: Arrow[]) {
  let at = start
  return arrows.map(arrow => {
    const others = Object.keys(boxes).filter(name => name !== at)
    at = others[nextInDirection(boxes[at], others.map(name => boxes[name]), arrow)] ?? at
    return at
  })
}

test('arrows follow the rows and columns of a two-column grid', () => {
  const grid = { a: box(0, 0), b: box(120, 0), c: box(0, 60), d: box(120, 60) }
  assert.deepEqual(walk(grid, 'a', ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']), ['b', 'd', 'c', 'a'])
  assert.deepEqual(walk(grid, 'a', ['ArrowUp', 'ArrowLeft']), ['a', 'a'])
})

test('a full-width card at the end is reached from both columns', () => {
  const cards = { a: box(0, 0), b: box(120, 0), wide: box(0, 60, 220) }
  assert.deepEqual(walk(cards, 'a', ['ArrowDown', 'ArrowUp']), ['wide', 'a'])
  assert.deepEqual(walk(cards, 'b', ['ArrowDown']), ['wide'])
})

test('up and down stay in their own column when the columns have different lengths', () => {
  const series = {
    left1: box(0, 0), left2: box(0, 40),
    right1: box(120, 0), right2: box(120, 40), right3: box(120, 80), right4: box(120, 120),
    next: box(0, 200),
  }
  assert.deepEqual(walk(series, 'left2', ['ArrowDown']), ['next'])
  assert.deepEqual(walk(series, 'right4', ['ArrowDown']), ['next'], 'falls back to the other column when its own has ended')
  assert.deepEqual(walk(series, 'right4', ['ArrowLeft']), ['left2'], 'sideways goes to the nearest height')
})

test('boxes that overlap by a rounding error still count as neighbours', () => {
  const steps = { one: box(0, 0), two: box(0, 39.5) }
  assert.deepEqual(walk(steps, 'one', ['ArrowDown', 'ArrowUp']), ['two', 'one'])
})
