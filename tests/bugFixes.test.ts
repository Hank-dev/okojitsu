import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import ts from 'typescript'
import gamesJson from '../src/data/games.json' with { type: 'json' }
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { getRoundShape } from '../src/finderIndex.ts'
import { createSessionGameVariation, updateLibraryGameFromVariation } from '../src/sessionGameVariations.ts'
import { getPresentedTaskObjective } from '../src/sourceDocumentPresentation.ts'
import { getIncompleteGameFields } from '../src/sharedGames.ts'
import { getWinType, WIN_TYPE_LABELS, winLabel, withWinType } from '../src/winType.ts'
import { LEVEL_META, type Game } from '../src/types.ts'
import * as sessionModel from '../src/sharedSessionDrafts.ts'
import { mountHook } from './support/hookHarness.mjs'

const read = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')

test('publishing a game stays in Library or Class Builder instead of redirecting to Sessions', () => {
  const app = read('App.tsx')
  const library = read('LibraryPage.tsx')
  const builder = read('BuilderPage.tsx')
  assert.doesNotMatch(app, /onGamePublished=\{\(\) => \{ void navTo\('sessions'\) \}\}/)
  assert.match(library, /if \(game\) navigateFocusedGame\(game\.id\)/)
  assert.match(builder, /Published “\$\{game\.title\}” and added it to this session\./)
})

test('offline editors expose Retry, Leave/Close without saving, and auto-retry pending patches on reconnect', async () => {
  const app = read('App.tsx')
  const builder = read('BuilderPage.tsx')
  const gameForm = read('GameForm.tsx')
  assert.match(app, /Leave without saving/)
  assert.match(builder, /onClick=\{\(\) => void liveDraft\.retry\(\)\}>Retry<\/button>/)
  assert.match(builder, /onClick=\{onClose\}>Leave without saving<\/button>/)
  assert.match(gameForm, /onClick=\{onClose\}>Close without saving<\/button>/)

  // Verify useLiveDraft auto-retries a failed patch when the network comes back online
  let calls = 0
  let failing = true
  const initial = sessionModel.createBlankSessionDraft('offline-reconnect')
  let server = initial
  const model = {
    patch: async (_id: string, patches: sessionModel.SessionDraftPatch[]) => {
      calls += 1
      if (failing) throw Object.assign(new Error('Offline'), { status: 0 })
      server = { ...sessionModel.applySessionDraftPatches(server, patches), revision: server.revision + 1 }
      return server
    },
    get: async () => server,
    publish: async () => server.session,
    remove: async () => {},
    apply: sessionModel.applySessionDraftPatches,
    mergeRemote: sessionModel.mergeRemoteSessionDraft,
  }
  const hook = mountHook(new URL('../src/useLiveDraft.ts', import.meta.url), 'useLiveDraft', initial, {}, () => {}, [model])
  hook.result.update({ path: 'title', value: 'Mat class' })
  hook.advance(400)
  await setImmediate()
  assert.equal(calls, 1)
  assert.equal(hook.render().status, 'error')
  failing = false
  hook.emit('online')
  await setImmediate()
  assert.equal(calls, 2)
  assert.equal(hook.render().status, 'saved')
  assert.equal(hook.result.getDraft().session.title, 'Mat class')
  hook.unmount()
})

test('preserves distinct winCondition when editing non-objective fields and respects instructionsEdited on library seed edits', () => {
  const contTermSeed = SEED_GAMES.find(game => game.id === 'seated-handfight')!
  assert.equal(getRoundShape(contTermSeed), 'cont-term')

  const variation = createSessionGameVariation(contTermSeed)
  assert.equal(variation.players[0].winCondition, contTermSeed.players[0].winCondition)
  assert.equal(variation.players[1].winCondition, contTermSeed.players[1].winCondition)

  // Compile SessionGameEditor and edit only the title — distinct winConditions must survive
  const compiled = ts.transpileModule(read('SessionGameEditor.tsx'), {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace(/^import .*$/gm, '').replace('export default function', 'function')
  const values: unknown[] = []
  let cursor = 0
  const useState = (init: unknown) => {
    const i = cursor++
    if (!(i in values)) values[i] = typeof init === 'function' ? init() : init
    return [values[i], (next: any) => { values[i] = typeof next === 'function' ? next(values[i]) : next }]
  }
  type Node = { type: unknown; props: Record<string, any>; children: Node[] }
  const React = { createElement: (type: unknown, props: Record<string, any> | null, ...children: Node[]): Node => ({ type, props: props ?? {}, children }) }
  const Component = new Function('React', 'useState', 'GameDetailDialog', 'getIncompleteGameFields', 'LEVEL_META', 'getWinType', 'WIN_TYPE_LABELS', 'winLabel', 'withWinType', `${compiled}\nreturn SessionGameEditor`)(React, useState, 'Dialog', getIncompleteGameFields, LEVEL_META, getWinType, WIN_TYPE_LABELS, winLabel, withWinType)
  const saved: Game[] = []
  const props = { game: variation, libraryTitle: contTermSeed.title, sourceAvailable: true, isAdjusted: false, canCreate: true, canUpdate: true, onSave: (g: Game) => saved.push(g), onRestore: () => {}, onCreate: async () => {}, onUpdate: async () => {}, onClose: () => {} }
  const descendants = (tree: any): Node[] => Array.isArray(tree) ? tree.flatMap(descendants) : (!tree || typeof tree !== 'object' || !('children' in tree)) ? [] : [tree, ...descendants(tree.children)]
  const render = () => { cursor = 0; return Component(props) }
  descendants(render()).find(n => n.props.id === 'variation-title')!.props.onChange({ target: { value: 'Adjusted title only' } })
  descendants(render()).find(n => n.type === 'form')!.props.onSubmit({ preventDefault() {} })
  assert.equal(saved.length, 1)
  assert.equal(saved[0].title, 'Adjusted title only')
  assert.equal(saved[0].players[0].winCondition, contTermSeed.players[0].winCondition)
  assert.equal(saved[0].players[1].winCondition, contTermSeed.players[1].winCondition)
  const updatedLib = updateLibraryGameFromVariation(contTermSeed, saved[0])
  assert.equal(getRoundShape(updatedLib), 'cont-term')

  // Library edits mark instructionsEdited: true so source overrides never mask published edits
  const library = read('LibraryPage.tsx')
  assert.match(library, /instructionsEdited:\s*true/)
  const overriddenSeed = (gamesJson as Game[]).find(game => game.id === 'pj-adcc-simulation')!
  const edited = { ...structuredClone(overriddenSeed), instructionsEdited: true }
  edited.players[0].objective = 'Custom coach objective'
  assert.equal(getPresentedTaskObjective(edited, 0), 'Custom coach objective')

  // Builder exposes inline Coach cue editing wired to slot.notes
  const builder = read('BuilderPage.tsx')
  assert.match(builder, /className="session-slot-cue"/)
  assert.match(builder, /onNotesChange=\{\(id, nextNotes\) => updateSlot\(id, 'notes', nextNotes\)\}/)
})

test('Run class awaits AudioContext resume before scheduling alarm and persists station timers across block peeks', () => {
  const sessions = read('SessionsPage.tsx')
  const alerts = read('timerAlerts.ts')
  assert.match(alerts, /if \(ctx\.state === 'suspended' \|\| \(ctx\.state as string\) === 'interrupted'\) \{\s*return ctx\.resume\(\)\.then\(/s)
  assert.match(sessions, /const \[stationTimers, setStationTimers\] = useState<Map<string, TimerState>>\(\(\) => new Map\(\)\)/)
  assert.match(sessions, /deserializeTimerStates\(window\.sessionStorage\.getItem/)
  assert.match(sessions, /A game timer is still running\. Exit class\?/)
})
