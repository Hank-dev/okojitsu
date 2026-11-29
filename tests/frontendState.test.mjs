import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'

const source = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')

function sourceFunction(start, end, dependencies, async = false) {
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
  const ref = { current: null }
  const refresh = sourceFunction('  const refreshSharedGames = useCallback(async (afterCurrent = false) => {', '  }, [isAdmin])', {
    gameRefreshInFlightRef: ref, gameRequestIdRef: { current: 0 }, isAdmin: false,
    fetchSharedGames: async () => { throw new Error('Temporary network outage') },
    setCustomGames: value => { state.games = value }, setCustomCategories: value => { state.categories = value },
    setDeletedSeedGameIds: value => { state.deletedGames = value }, setDeletedCategoryIds: value => { state.deletedCategories = value },
    setGameSyncError: value => { error = value },
  }, true)
  await refresh()
  assert.deepEqual(state, before)
  assert.equal(error, 'Temporary network outage')
  assert.equal(ref.current, null)
})

test('a successful refresh preserves administrator taxonomy edits without historical remapping', async () => {
  const custom = { id: 'alllevels-allfours-rear', category: 'standing', subcategory: '', level: 'beginner' }
  let games = []
  const refresh = sourceFunction('  const refreshSharedGames = useCallback(async (afterCurrent = false) => {', '  }, [isAdmin])', {
    gameRefreshInFlightRef: { current: null }, gameRequestIdRef: { current: 0 }, isAdmin: false,
    fetchSharedGames: async () => ({ games: [custom], categories: {}, deletedSeedGameIds: [], deletedCategoryIds: [] }),
    setCustomGames: value => { games = value }, setCustomCategories: () => {}, setDeletedSeedGameIds: () => {},
    setDeletedCategoryIds: () => {}, setGameSyncError: () => {},
  }, true)
  await refresh()
  assert.deepEqual(games, [custom])
})

test('applying a generated preview uses its captured settings even after controls change', () => {
  const changes = []
  let slots = []
  let cleared = false
  const apply = sourceFunction('  const useGeneratedSession = () => {', '\n  }\n\n  const swapGenGame', {
    genResult: { games: [{ gameId: 'passing-game', duration: 6 }], options: { level: 'beginner', focus: 'guard-passing' } },
    genLevel: 'all-levels', genFocus: 'standing', categoryMeta: { 'guard-passing': { label: 'Guard Passing' }, standing: { label: 'Standing' } },
    updateSlots: value => { slots = value }, liveDraft: { update: patch => { changes.push(patch) } }, setGenResult: value => { cleared = value === null },
  })
  apply()
  assert.deepEqual(slots, [{ gameId: 'passing-game', duration: 6 }])
  assert.deepEqual(changes, [{ path: 'level', value: 'beginner' }, { path: 'focus', value: 'Guard Passing' }])
  assert.equal(cleared, true)
})

test('navigation pauses editor input until all saves settle and restores input on failure', async () => {
  assert.match(source, /<main[^>]*inert=\{navigationPending\}[^>]*aria-busy=\{navigationPending\}/)
  for (const success of [true, false]) {
    let pending = false
    let page = 'builder'
    let error = ''
    let release
    const navigate = sourceFunction('  const navTo = async (p: Page) => {', '\n  }\n  const signIn', {
      p: 'sessions', page: 'builder',
      setNavigationPending: value => { pending = value },
      setPage: value => { page = value }, setMobileMenuOpen: () => {},
      setNavigationError: value => { error = value },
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
    assert.equal(page, success ? 'sessions' : 'builder')
    assert.equal(Boolean(error), !success)
  }
})
