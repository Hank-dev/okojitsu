import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { createSessionGameVariation } from '../src/sessionGameVariations.ts'
import { getIncompleteGameFields } from '../src/sharedGames.ts'
import { getWinType, WIN_TYPE_LABELS, winLabel, withWinType } from '../src/winType.ts'
import type { Game } from '../src/types.ts'
import { LEVEL_META } from '../src/types.ts'

type Node = { type: unknown; props: Record<string, any>; children: Node[] }
// Exercise the actual form handlers with controlled state; no browser or DOM shim.
const compiled = ts.transpileModule(readFileSync(new URL('../src/SessionGameEditor.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText.replace(/^import .*$/gm, '').replace('export default function', 'function')

function mount(overrides: Record<string, unknown> = {}) {
  const values: unknown[] = []
  let cursor = 0
  const useState = (initial: unknown) => {
    const index = cursor++
    if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial
    return [values[index], (next: any) => { values[index] = typeof next === 'function' ? next(values[index]) : next }]
  }
  const React = { createElement: (type: unknown, props: Record<string, any> | null, ...children: Node[]): Node => ({ type, props: props ?? {}, children }) }
  const Component = new Function('React', 'useState', 'GameDetailDialog', 'getIncompleteGameFields', 'LEVEL_META', 'getWinType', 'WIN_TYPE_LABELS', 'winLabel', 'withWinType', `${compiled}\nreturn SessionGameEditor`)(React, useState, 'Dialog', getIncompleteGameFields, LEVEL_META, getWinType, WIN_TYPE_LABELS, winLabel, withWinType)
  const saved: Game[] = []
  let closed = 0, restored = 0
  const original = createSessionGameVariation(SEED_GAMES[0])
  const props = { game: original, libraryTitle: SEED_GAMES[0].title, sourceAvailable: true, isAdjusted: true, canCreate: true, canUpdate: true, onSave: (game: Game) => saved.push(game), onCreate: async () => {}, onUpdate: async () => {}, onClose: () => { closed++ }, onRestore: () => { restored++ }, ...overrides }
  const render = (): Node => { cursor = 0; return Component(props) }
  function descendants(tree: any): Node[] {
    if (Array.isArray(tree)) return tree.flatMap(descendants)
    if (!tree || typeof tree !== 'object' || !('children' in tree)) return []
    return [tree, ...descendants(tree.children)]
  }
  const find = (predicate: (node: Node) => boolean) => descendants(render()).find(predicate)!
  const button = (label: string) => find(node => node.type === 'button' && node.children.includes(label as any))
  const change = (id: string, value: string) => find(node => node.props.id === id).props.onChange({ target: { value } })
  const submit = () => find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  return { original, saved, render, find, button, change, submit, get closed() { return closed }, get restored() { return restored } }
}

test('saving edits cleans multiline fields and synchronizes the player objective without mutating the original', () => {
  // Older games have task focus lines of their own; only those games show the field.
  const older = createSessionGameVariation(SEED_GAMES[0])
  older.players[0].taskFocus = ['Balance']
  const form = mount({ game: older })
  const before = structuredClone(form.original)
  form.change('variation-title', '  No grips variation  ')
  form.change('variation-objective-0', '  Stand up  ')
  form.change('variation-win-0', '  Getting to your feet.  ')
  form.change('variation-constraints', ' No grips\n\nReset after a stand-up ')
  form.change('variation-focus-0', ' Balance\n\nConnection ')
  form.submit()
  assert.equal(form.saved.length, 1)
  assert.equal(form.saved[0].title, 'No grips variation')
  assert.equal(form.saved[0].players[0].objective, 'Stand up')
  assert.equal(form.saved[0].players[0].winCondition, 'Getting to your feet.')
  assert.deepEqual(form.saved[0].constraints, ['No grips', 'Reset after a stand-up'])
  assert.deepEqual(form.saved[0].players[0].taskFocus, ['Balance', 'Connection'])
  assert.deepEqual(form.original, before)
})

test('a win condition that only repeats the task follows the task; a separate one is kept', () => {
  const original = createSessionGameVariation(SEED_GAMES[0])
  original.players[0].winCondition = original.players[0].objective
  const separate = original.players[1].winCondition
  const form = mount({ game: original })
  assert.equal(form.find(node => node.props.id === 'variation-win-0').props.value, '')
  form.change('variation-objective-0', 'Stand up')
  form.change('variation-objective-1', 'Hold them down')
  form.submit()
  assert.equal(form.saved[0].players[0].winCondition, 'Stand up')
  assert.equal(form.saved[0].players[1].winCondition, separate)
})

test('task focus is optional, but a player without a win condition keeps the editor open', () => {
  const form = mount()
  assert.equal(form.find(node => node.props.id === 'variation-focus-0'), undefined)
  form.change('variation-objective-0', '   ')
  form.submit()
  assert.equal(form.saved.length, 1)
  assert.equal(form.saved[0].players[0].objective, '')
  form.change('variation-win-0', '   ')
  form.submit()
  assert.equal(form.saved.length, 1)
  assert.ok(form.find(node => node.props.role === 'alert').children.join('').includes('Player 1 win condition'))
})

test('new game creation disables editing while pending, reports failure and preserves edits for retry', async () => {
  let reject!: (error: Error) => void
  let received!: Game
  const form = mount({ onCreate: (game: Game) => { received = game; return new Promise<void>((_resolve, rejectPromise) => { reject = rejectPromise }) } })
  form.change('variation-title', ' My new game ')
  const pending = form.button('Create as new game').props.onClick()
  assert.equal(received.title, 'My new game')
  assert.equal(form.find(node => node.type === 'fieldset').props.disabled, true)
  form.render().props.onClose()
  assert.equal(form.closed, 0)
  reject(new Error('Sync failed'))
  // The event deliberately starts an async handler without returning its promise.
  await pending; await Promise.resolve(); await Promise.resolve()
  assert.equal(form.find(node => node.type === 'fieldset').props.disabled, false)
  assert.ok(form.find(node => node.props.role === 'alert').children.includes('Sync failed' as any))
  assert.equal(form.find(node => node.props.id === 'variation-title').props.value, ' My new game ')
})

test('library creation is offered only to admins, and restoring requires a saved variation and available source', () => {
  assert.equal(mount({ canCreate: false }).button('Create as new game'), undefined)
  assert.equal(mount({ sourceAvailable: false }).button('Use library version'), undefined)
  assert.equal(mount({ isAdjusted: false }).button('Use library version'), undefined)
  const form = mount()
  form.button('Use library version').props.onClick()
  assert.equal(form.restored, 1)
  form.button('Cancel').props.onClick()
  assert.equal(form.closed, 1)
  assert.equal(form.saved.length, 0)
})

test('adding and removing player tasks preserves at least one player', () => {
  const form = mount({ game: { ...createSessionGameVariation(SEED_GAMES[0]), players: [createSessionGameVariation(SEED_GAMES[0]).players[0]] } })
  assert.equal(form.button('Remove last player'), undefined)
  form.button('Add player').props.onClick()
  assert.ok(form.find(node => node.props.id === 'variation-role-1'))
  form.button('Remove last player').props.onClick()
  assert.equal(form.find(node => node.props.id === 'variation-role-1'), undefined)
})

test('session-only save is the default and updating the library requires explicit confirmation', async () => {
  const updates: Game[] = []
  const form = mount({ onUpdate: async (game: Game) => { updates.push(game) } })
  assert.equal(form.button('Save to this session').props.type, 'submit')
  assert.equal(form.button('Save to session and update library').props.type, 'button')
  form.change('variation-title', '  Better library title  ')
  form.button('Save to session and update library').props.onClick()
  assert.equal(updates.length, 0)
  form.submit()
  assert.equal(form.saved.length, 0)
  form.button('Keep editing').props.onClick()
  assert.equal(updates.length, 0)
  assert.equal(form.find(node => node.props.id === 'variation-title').props.value, '  Better library title  ')
  form.button('Save to session and update library').props.onClick()
  form.button('Update shared game').props.onClick()
  await Promise.resolve(); await Promise.resolve()
  assert.equal(updates.length, 1)
  assert.equal(updates[0].title, 'Better library title')
  assert.equal(form.saved.length, 0)
})

test('library updates are unavailable without permission or an existing source', () => {
  assert.equal(mount({ canUpdate: false }).button('Save to session and update library'), undefined)
  assert.equal(mount({ sourceAvailable: false }).button('Save to session and update library'), undefined)
  const form = mount()
  form.change('variation-start', ' ')
  form.button('Save to session and update library').props.onClick()
  assert.equal(form.button('Update shared game'), undefined)
})

test('failed library update preserves input, blocks closure while pending and can be retried', async () => {
  let reject!: (cause: Error) => void
  let attempts = 0
  const form = mount({ onUpdate: () => { attempts++; return new Promise<void>((_resolve, failure) => { reject = failure }) } })
  form.change('variation-title', 'My improvement')
  form.button('Save to session and update library').props.onClick()
  form.button('Update shared game').props.onClick()
  assert.equal(form.find(node => node.type === 'fieldset').props.disabled, true)
  form.render().props.onClose()
  assert.equal(form.closed, 0)
  reject(new Error('Library changed'))
  await Promise.resolve(); await Promise.resolve()
  assert.equal(form.find(node => node.type === 'fieldset').props.disabled, false)
  assert.ok(form.find(node => node.props.role === 'alert').children.includes('Library changed' as any))
  assert.equal(form.find(node => node.props.id === 'variation-title').props.value, 'My improvement')
  form.button('Update shared game').props.onClick()
  assert.equal(attempts, 2)
  reject(new Error('Still unavailable'))
  await Promise.resolve(); await Promise.resolve()
})
