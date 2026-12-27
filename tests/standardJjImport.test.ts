import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import gamesData from '../src/data/games.json' with { type: 'json' }
import seminars from '../src/data/seminars.json' with { type: 'json' }
import originalTexts from '../src/data/originalGameTexts.json' with { type: 'json' }
import { ECO_SAVANT_RETIRED_SEED_GAMES, normalizeLegacyGame } from '../src/gameCatalogue.ts'
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import { ADVANCED_CURATED_BUNDLES } from '../src/finderCuration.ts'
import { buildEconautIndex } from '../src/finderIndex.ts'
import type { Game } from '../src/types.ts'
import { CATEGORY_META, LEVEL_META } from '../src/types.ts'
import { filterGames, mergeSavantGames } from '../src/library.ts'
import { createGameDraftFromGame, applyGameDraftPatches, isGameDraft } from '../src/sharedGameDrafts.ts'
import { isGame, getIncompleteGameFields } from '../src/sharedGames.ts'
import { createLibraryGameFromVariation, createSessionGameVariation, updateLibraryGameFromVariation } from '../src/sessionGameVariations.ts'
import { generateSession } from '../src/sessionGenerator.ts'
import { getSuggestions } from '../src/suggestionEngine.ts'
import { REMOVED_SERIES_GAMES } from '../src/data/coreSeedData.ts'
import { RETIRED_SEED_GAMES } from '../src/retiredGames.ts'
import { D1CustomGameStore } from '../src/server/customGameStore.ts'
import { sqliteDatabase } from './support/sqlite.ts'

const audit = JSON.parse(readFileSync(new URL('../docs/standard-jj-import.json', import.meta.url), 'utf8'))
// The import audit covers every imported record, including duplicates retired from the library.
const records = (gamesData as Game[]).map(normalizeLegacyGame)
const imported = records.filter(game => game.id.startsWith('standard-jj-'))
const byId = new Map(records.map(game => [game.id, game]))
// Games in the library, or shown in a series or a seminar, are rewritten to its own format; the others keep their source grade and outcome.
const shownIds = new Set([...REMOVED_SERIES_GAMES.map(game => game.id), ...seminars.flatMap(seminar => seminar.blocks.map(block => block.gameId ?? ''))])
const isRewritten = (id: string) => shownIds.has(id) || !Object.hasOwn(RETIRED_SEED_GAMES, id)

test('accounts for every source row, resolves aliases and validates every new game', () => {
  assert.equal(audit.sourceCount, 863)
  assert.equal(audit.rows.length, audit.sourceCount)
  assert.equal(imported.length, audit.addedCount)
  assert.equal(audit.addedCount + audit.reusedCount, audit.sourceCount)
  assert.equal(new Set(audit.rows.map((row: { row: number }) => row.row)).size, 863)
  for (const row of audit.rows) assert.ok(byId.has(row.gameId), `row ${row.row}`)
  for (const game of imported) {
    assert.ok(isGame(game), game.id)
    assert.deepEqual(getIncompleteGameFields(game), [], game.id)
    assert.ok(CATEGORY_META[game.category], game.id)
    assert.ok(LEVEL_META[game.level], game.id)
    assert.ok(isRewritten(game.id) || game.roundOutcome?.trim() || (originalTexts as Record<string, { outcome?: string }>)[game.id]?.outcome, game.id)
    assert.ok(isGameDraft(createGameDraftFromGame(`draft-${game.id}`, game, 'replace')), game.id)
  }
})

test('every imported ladder is contiguous, reciprocal, acyclic and usable by suggestions', () => {
  for (const ladder of audit.ladders) {
    const ids: string[] = ladder.gameIds
    assert.ok(ids.length >= 2)
    assert.equal(new Set(ids).size, ids.length)
    ids.forEach((id, i) => {
      const progression = byId.get(id)!.progression!
      assert.equal(progression.chain, ladder.chain)
      assert.equal(progression.step, i + 1)
      assert.equal(progression.totalSteps, ids.length)
      assert.equal(progression.prevId, ids[i - 1] ?? null)
      assert.equal(progression.nextId, ids[i + 1] ?? null)
      if (i + 1 < ids.length) {
        const suggested = getSuggestions(ids.slice(0, i + 1), SEED_GAMES).some(s => s.gameId === ids[i + 1] && s.type === 'progression')
        assert.equal(suggested, !byId.get(ids[i + 1])!.tags.includes('source-review'))
      }
    })
  }
})

test('all source difficulty tiers filter and survive drafts and session-only edits', () => {
  for (const level of ['beginner', 'intermediate', 'advanced']) {
    const pool = filterGames(imported.filter(game => !isRewritten(game.id)), { category: 'all', level, type: 'all', skill: 'all', query: '' })
    const rewritten = audit.rows.filter((row: { gameId: string; disposition: string; sourceDifficulty: string }) => row.disposition === 'added' && isRewritten(row.gameId) && row.sourceDifficulty.toLowerCase().includes(level))
    assert.equal(pool.length, audit.difficultyCounts[level] - rewritten.length)
    const game = pool[0]
    const draft = applyGameDraftPatches(createGameDraftFromGame('draft', game, 'create'), [
      { path: 'roundOutcome', value: 'Reset after each score.' },
      { path: 'progressionNotes', value: 'Reduce starting connections.' },
    ])
    assert.equal(draft.game.level, level)
    assert.equal(draft.game.roundOutcome, 'Reset after each score.')
    const variation = createSessionGameVariation(game)
    assert.equal(variation.level, level)
    assert.equal(variation.roundOutcome, game.roundOutcome)
    assert.equal(variation.progressionNotes, game.progressionNotes)
    assert.equal(createLibraryGameFromVariation(variation).level, level)
    assert.equal(updateLibraryGameFromVariation(game, variation).roundOutcome, game.roundOutcome)
  }
})

test('D1 create, replace and bulk updates preserve grades and source outcomes', async () => {
  const { db, sqlite } = sqliteDatabase()
  try {
    const store = new D1CustomGameStore(db)
    for (const level of ['intermediate', 'advanced', 'all-levels']) {
      const game = { ...imported[0], id: `grade-${level}`, level }
      assert.equal((await store.create(game))?.level, level)
      assert.equal((await store.replace(game.id, { ...game, roundOutcome: 'Updated outcome' }))?.level, level)
      await store.upsertMany([{ ...game, id: `${game.id}-bulk` }])
    }
    for (const game of await store.list()) {
      assert.ok(game.id.includes(game.level))
      assert.ok(game.roundOutcome)
    }
  } finally { sqlite.close() }
})

test('beginner generation never widens into intermediate or advanced games', () => {
  const advanced = imported.filter(game => game.level === 'advanced')
  const unavailable = generateSession(advanced, { duration: 60, level: 'beginner', focus: 'balanced' })
  assert.deepEqual(unavailable.games, [])
  assert.match(unavailable.warnings.join(' '), /no games at or below/)
  for (let seed = 0; seed < 20; seed++) {
    const result = generateSession(SEED_GAMES, { duration: 60, level: 'beginner', focus: 'balanced', seed })
    assert.ok(result.games.length)
    for (const slot of result.games) assert.ok(['beginner', 'all-levels'].includes(byId.get(slot.gameId)!.level))
    assert.ok(result.totalDuration <= 60)
  }
})

test('continuous rounds and asymmetric games retain their distinct endpoint styles', () => {
  const row = (number: number) => byId.get(audit.rows.find((r: { row: number }) => r.row === number).gameId)!
  for (const number of [31, 275, 621, 631, 737, 743, 749, 795, 804, 808]) assert.equal(row(number).type, 'continuous', `row ${number}`)
  for (const number of [77, 89, 187, 322, 327, 333, 338, 424, 428, 477, 501, 628, 634, 675, 705, 851, 852]) assert.equal(row(number).type, 'mixed', `row ${number}`)
  for (const number of [391, 393, 404]) assert.equal(row(number).type, 'terminal', `explicit endpoints at row ${number}`)
})

test('different workbook grades do not get flattened into existing beginner games', () => {
  for (const number of [297, 349, 651]) {
    const record = audit.rows.find((r: { row: number }) => r.row === number)
    assert.equal(record.disposition, 'added')
    assert.equal(byId.get(record.gameId)!.level, number === 651 ? 'intermediate' : 'advanced')
  }
})

test('ambiguous source records remain inspectable but are excluded from automatic picks', () => {
  const review = imported.filter(game => game.tags.includes('source-review'))
  assert.equal(review.length, 9)
  for (const game of review) {
    assert.match(game.progressionNotes!, /Source needs review/)
    assert.ok(isGame(game))
  }
  const reviewIds = new Set(review.map(game => game.id))
  assert.deepEqual(generateSession(review, { duration: 60, level: 'all-levels', focus: 'balanced' }).games, [])
  for (let seed = 0; seed < 20; seed++) {
    const result = generateSession(SEED_GAMES, { duration: 60, level: 'all-levels', focus: 'balanced', seed })
    assert.ok(result.games.every(slot => !reviewIds.has(slot.gameId)))
    assert.ok(getSuggestions(result.games.map(slot => slot.gameId), SEED_GAMES).every(suggestion => !reviewIds.has(suggestion.gameId)))
  }
})

test('games with swapped workbook columns give each player the task its win condition names', () => {
  const corrected = audit.rows.filter((row: { taskCorrection?: string }) => row.taskCorrection?.includes('wrong way round'))
  assert.deepEqual(corrected.map((row: { entry: number }) => row.entry), [387, 388, 394, 395, 399, 403, 408, 410])
  const bottomTask = [/re-entangl/i, /re-entangl/i, /switching to a different shoulder connection/i, /switching from one shoulder connection to any other/i, /collecting the toes with a false grip/i, /achieving all three/i, /shoulder connection \(any type\), or an entanglement/i, /entangling at the hip/i]
  corrected.forEach((row: { gameId: string }, i: number) => {
    const [top, bottom] = byId.get(row.gameId)!.players
    assert.match(top.role, /^Top/)
    assert.match(`${bottom.winCondition} ${bottom.objective}`, bottomTask[i], row.gameId)
    assert.doesNotMatch(`${top.winCondition} ${top.objective}`, bottomTask[i], row.gameId)
    assert.doesNotMatch(top.objective, /same as/i, row.gameId)
  })
})

test('no curated game in the library gives a player a stock task that does not fit the game', () => {
  const stock = /^(Defend the leg entanglement; work to free legs|Escape the pin or coverage; work back to guard|Defend against top player's objectives;)/
  // The other workbook games kept on this branch still carry some stock tasks from the import.
  const curated = new Set(ADVANCED_CURATED_BUNDLES.flatMap(bundle => bundle.gameIds))
  const shown = buildEconautIndex(mergeSavantGames(SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES, [])).families.flatMap(family => family.versions.map(version => version.game)).filter(game => curated.has(game.id))
  assert.ok(shown.length > 400)
  assert.deepEqual(shown.filter(game => game.players.some(player => stock.test(player.objective))).map(game => game.id), [])
})
