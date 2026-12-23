import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'

const read = file => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
const app = read('App.tsx')

function sourceFunction(start, end, dependencies, async = false, source = app) {
  const from = source.indexOf(start)
  assert.ok(from >= 0)
  const to = source.indexOf(end, from)
  assert.ok(to > from)
  const body = source.slice(from + start.length, to)
  const code = stripTypeScriptTypes(`${async ? 'async ' : ''}function run() {${body}}`)
  return new Function(...Object.keys(dependencies), `${code}; return run`)(...Object.values(dependencies))
}

test('a failed shared-game refresh preserves the last successful catalogue and deletion markers', async () => {
  const before = { games: [{ id: 'server-only-custom-game' }], categories: { custom: { label: 'Custom' } }, deletedGames: ['deleted-seed'], deletedCategories: ['retired-category'] }
  const state = structuredClone(before)
  let error = ''
  const refresh = sourceFunction('  const refreshSharedGames = useCallback(async () => {', '\n  }, [])', {
    gameRequestIdRef: { current: 0 },
    fetchSharedGames: async () => { throw new Error('Temporary network outage') },
    setShared: () => { state.games = [] },
    setGameSyncError: value => { error = value },
    errorMessage: (cause, fallback) => cause instanceof Error ? cause.message : fallback,
  }, true)
  await refresh()
  assert.deepEqual(state, before)
  assert.equal(error, 'Temporary network outage')
})

test('a successful refresh preserves administrator taxonomy edits without historical remapping', async () => {
  const custom = { id: 'alllevels-allfours-rear', category: 'standing', subcategory: '', level: 'beginner' }
  let shared
  const refresh = sourceFunction('  const refreshSharedGames = useCallback(async () => {', '\n  }, [])', {
    gameRequestIdRef: { current: 0 },
    fetchSharedGames: async () => ({ games: [custom], categories: {}, deletedSeedGameIds: [], deletedCategoryIds: [] }),
    setShared: value => { shared = value }, setGameSyncError: () => {}, errorMessage: () => '',
  }, true)
  await refresh()
  assert.deepEqual(shared.games, [custom])
})

test('applying a generated preview uses its captured settings even after controls change', () => {
  let used
  let cleared = false
  const apply = sourceFunction('  const use = () => {', '\n  }\n', {
    result: { games: [{ gameId: 'passing-game', duration: 6, phase: 'focus', reason: '' }], level: 'beginner', focus: 'guard-passing' },
    level: 'all-levels', focus: 'standing', categoryMeta: { 'guard-passing': { label: 'Guard Passing' }, standing: { label: 'Standing' } },
    onUse: (...args) => { used = args }, setResult: value => { cleared = value === null },
  }, false, read('PlanningTools.tsx'))
  apply()
  assert.deepEqual(used, [[{ gameId: 'passing-game', duration: 6 }], 'beginner', 'Guard Passing'])
  assert.equal(cleared, true)
})

test('navigation pauses editor input until all saves settle and restores input on failure', async () => {
  assert.match(app, /<main[^>]*inert=\{navigationPending\}[^>]*aria-busy=\{navigationPending\}/)
  for (const success of [true, false]) {
    let pending = false
    let page = 'builder'
    let error = ''
    let prompted = null
    let release
    const navigate = sourceFunction('  const navTo = async (next: Page, nextItemId?: string) => {', '\n  }\n\n  const leaveWithoutSaving', {
      next: 'sessions', nextItemId: undefined,
      routeRef: { current: { page: 'builder' } },
      builderActionsRef: { current: null },
      lastSessionsRef: { current: [] },
      shouldPromptBeforeLeavingDraft: () => false,
      setPendingLeaveNav: value => { prompted = value },
      sameRoute: (a, b) => a.page === b.page && a.itemId === b.itemId,
      errorMessage: (cause, fallback) => cause instanceof Error ? cause.message : fallback,
      setNavigationPending: value => { pending = value },
      setPage: value => { page = value }, setMobileMenuOpen: () => {},
      setNavigationError: value => { error = value },
      setFailedNavTarget: () => {},
      navigation: { navigate: async action => {
        await new Promise(resolve => { release = resolve })
        if (success) action()
        return success
      } },
    }, true)
    const saving = navigate()
    assert.equal(pending, true)
    assert.equal(page, 'builder')
    release()
    assert.equal(await saving, success)
    assert.equal(pending, false)
    assert.equal(prompted, null)
    assert.equal(page, success ? 'sessions' : 'builder')
    assert.equal(Boolean(error), !success)
  }
})

test('navigation prompts instead of silently leaving when builder has publishable unpublished edits', async () => {
  let page = 'builder'
  let error = ''
  let prompted = null
  const draft = { id: 'edit-1', publishMode: 'replace', sourceSessionId: 's1', session: { title: 'TTBJJ Tirsdag' } }
  const navigate = sourceFunction('  const navTo = async (next: Page, nextItemId?: string) => {', '\n  }\n\n  const leaveWithoutSaving', {
    next: 'sessions', nextItemId: undefined,
    routeRef: { current: { page: 'builder' } },
    builderActionsRef: { current: { getDraft: () => draft } },
    lastSessionsRef: { current: [] },
    shouldPromptBeforeLeavingDraft: () => true,
    setPendingLeaveNav: value => { prompted = value },
    sameRoute: (a, b) => a.page === b.page && a.itemId === b.itemId,
    errorMessage: (cause, fallback) => cause instanceof Error ? cause.message : fallback,
    setNavigationPending: () => {},
    setPage: value => { page = value }, setMobileMenuOpen: () => {},
    setNavigationError: value => { error = value },
    setFailedNavTarget: () => {},
    navigation: { navigate: async action => { action(); return true } },
  }, true)
  assert.equal(await navigate(), false)
  assert.equal(page, 'builder')
  assert.equal(error, '')
  assert.equal(prompted?.draft?.id, 'edit-1')
  assert.deepEqual(prompted?.target, { page: 'sessions' })
})
