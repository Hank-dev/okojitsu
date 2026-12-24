import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import gamesJson from '../src/data/games.json' with { type: 'json' }
import gamesMeta from '../src/data/games-meta.json' with { type: 'json' }
import seminarsData from '../src/data/seminars.json' with { type: 'json' }
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import { getFinderPlacements } from '../src/finderIndex.ts'
import {
  buildSessionPlanFromSeminar,
  countSeminarBlocks,
  filterSeminarBlocks,
  formatTimestamp,
  getSeminarGameBlocks,
  resolveSeminarGames,
  seminarVideoUrl,
  type Seminar,
} from '../src/seminars.ts'

const seminars = seminarsData as Seminar[]
const gameById = new Map(SEED_GAMES.map(game => [game.id, game]))

test('every seminar game block resolves to a real library game with unique ids and valid timestamps', () => {
  assert.ok(seminars.length >= 1)
  const seminarIds = new Set<string>()
  for (const seminar of seminars) {
    assert.ok(!seminarIds.has(seminar.id), `duplicate seminar id ${seminar.id}`)
    seminarIds.add(seminar.id)

    const blockIds = new Set<string>()
    let previousNumber = 0
    for (const block of seminar.blocks) {
      assert.ok(!blockIds.has(block.id), `duplicate block id ${block.id}`)
      blockIds.add(block.id)
      if (typeof block.timestampSeconds === 'number') {
        assert.ok(block.timestampSeconds >= 0, `negative timestamp on ${block.id}`)
      }
      if (block.kind === 'game') {
        assert.equal(block.gameNumber, previousNumber + 1, `non-sequential gameNumber on ${block.id}`)
        previousNumber = block.gameNumber
        assert.ok(gameById.has(block.gameId), `missing library game ${block.gameId}`)
      }
    }
  }
})

test('all nine curated seminars resolve every game to SEED_GAMES with coach notes and Q&As', () => {
  const expectedCounts: Record<string, number> = {
    'greg-souders-queretaro-day-1': 6,
    'greg-souders-queretaro-day-2': 9,
    'deandre-corbe-kaohsiung': 4,
    'deandre-corbe-cebu-day-2': 6,
    'deandre-corbe-london-seminar': 5,
    'deandre-corbe-singapore-day-1': 5,
    'greg-souders-team-carvalho': 8,
    'greg-souders-munich-2026': 7,
    'greg-souders-10p-south-bay-session-1': 8,
  }
  assert.equal(seminars.length, Object.keys(expectedCounts).length)
  assert.equal(gamesMeta.totalGames, gamesJson.length)
  for (const [id, gameCount] of Object.entries(expectedCounts)) {
    const seminar = seminars.find(item => item.id === id)
    assert.ok(seminar, `missing seminar ${id}`)
    const counts = countSeminarBlocks(seminar)
    assert.equal(counts.games, gameCount, `${id}: expected ${gameCount} games, got ${counts.games}`)
    assert.ok(counts.notes >= 4, `${id}: expected >= 4 notes, got ${counts.notes}`)
    const resolved = resolveSeminarGames(seminar, gameById)
    assert.equal(resolved.length, gameCount)
    assert.ok(resolved.every(Boolean), `${id}: unresolved gameId`)
  }

  const queretaro = seminars.find(seminar => seminar.id === 'greg-souders-queretaro-day-1')!
  assert.equal(queretaro.videoId, '68v_M1Wa-es')
  assert.deepEqual(
    getSeminarGameBlocks(queretaro).map(block => block.gameId),
    [
      'whole-space-main',
      'whole-space-out-to-ankle',
      'whole-space-even-start',
      'standard-jj-0412-cross-leg-entanglement-three-conditions-to-win',
      'standard-jj-0413-cross-leg-entanglement-toes-capture-or-hip-lock-win',
      'standard-jj-0414-body-lock-transition-rear-hip-lock-to-shoulder-or-entanglement',
    ],
  )

  const day2 = seminars.find(seminar => seminar.id === 'greg-souders-queretaro-day-2')!
  assert.equal(day2.videoId, 'Y6sRkU28PDw')
  const day2Ids = getSeminarGameBlocks(day2).map(block => block.gameId)
  assert.equal(day2Ids.length, 9)
  for (let i = 0; i < day2Ids.length; i++) {
    const game = gameById.get(day2Ids[i])!
    assert.ok(['beginner', 'intermediate'].includes(game.level))
    assert.equal(game.sourceUrl, 'https://youtu.be/Y6sRkU28PDw')
    assert.doesNotMatch(JSON.stringify(game), /\b\d{1,2}:\d{2}\b/)
    assert.equal(game.progression?.step, i + 1)
    assert.equal(game.progression?.totalSteps, 9)
    assert.ok(getFinderPlacements(game).length >= 1, `missing Finder placement for ${game.id}`)
  }
})

test('formats timestamps and builds deep YouTube chapter links', () => {
  assert.equal(formatTimestamp(0), '0:00')
  assert.equal(formatTimestamp(204), '3:24')
  assert.equal(formatTimestamp(3822), '1:03:42')

  const seminar = seminars[0]
  assert.equal(seminarVideoUrl(seminar), 'https://youtu.be/68v_M1Wa-es')
  assert.equal(seminarVideoUrl(seminar, 2062), 'https://www.youtube.com/watch?v=68v_M1Wa-es&t=2062s')
})

test('filters seminar blocks by kind and searches across games, coach cues, notes, and Q&A', () => {
  const seminar = seminars[0]
  const gamesOnly = filterSeminarBlocks(seminar.blocks, 'games', '', gameById)
  assert.equal(gamesOnly.length, 6)
  assert.ok(gamesOnly.every(block => block.kind === 'game'))

  const notesOnly = filterSeminarBlocks(seminar.blocks, 'notes', '', gameById)
  assert.ok(notesOnly.length > 0)
  assert.ok(notesOnly.every(block => block.kind !== 'game'))

  // Matches text inside a resolved library game (not only the seminar wrapper).
  const kneeMatch = filterSeminarBlocks(seminar.blocks, 'games', 'slide your grip from the knee out to the ankle', gameById)
  assert.deepEqual(kneeMatch.map(block => block.id), ['game-2-out-to-the-ankle'])

  // Matches Q&A content.
  const judoMatch = filterSeminarBlocks(seminar.blocks, 'all', 'ne-waza 20-second', gameById)
  assert.deepEqual(judoMatch.map(block => block.id), ['qa-judo-and-time-constraints'])
})

test('builds a Class Builder session plan from a seminar preserving game order and coach cues', () => {
  const seminar = seminars[0]
  const plan = buildSessionPlanFromSeminar(seminar, gameById, '2026-12-01')
  assert.equal(plan.date, '2026-12-01')
  assert.equal(plan.games.length, 6)
  assert.equal(plan.duration, 48)
  assert.equal(plan.games[0].gameId, 'whole-space-main')
  assert.equal(plan.games[5].gameId, 'standard-jj-0414-body-lock-transition-rear-hip-lock-to-shoulder-or-entanglement')
  assert.match(plan.games[1].notes ?? '', /hip to touch the mat/i)
  assert.match(plan.notes, /youtu\.be\/68v_M1Wa-es/)
})

test('Seminars view stylesheet stays pure black, flat, and responsive', () => {
  const css = readFileSync(new URL('../src/seminars.css', import.meta.url), 'utf8')
  assert.doesNotMatch(css, /linear-gradient|radial-gradient|box-shadow/i)
  assert.match(css, /@media\s*\(max-width:\s*900px\)/)
  assert.match(css, /@media\s*\(max-width:\s*768px\)/)
  assert.match(css, /focus-visible/)
})
