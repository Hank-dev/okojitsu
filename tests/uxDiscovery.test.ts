import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import seminarsData from '../src/data/seminars.json' with { type: 'json' }
import theoryData from '../src/data/theory-full.json' with { type: 'json' }
import coachingData from '../src/data/coaching-full.json' with { type: 'json' }
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { filterGames, gameMatchesSearch } from '../src/library.ts'
import {
  buildSeminarGameIndex,
  buildSeminarSearchTextByGameId,
  searchAllSeminars,
  type Seminar,
} from '../src/seminars.ts'
import {
  extractArticleToc,
  getRenderableBlocks,
  presentBlocks,
  searchManualArticles,
  type ManualArticle,
} from '../src/fieldManual.ts'
import { selectLaunchpadSession } from '../src/sessions.ts'
import type { SessionPlan } from '../src/types.ts'

const seminars = seminarsData as Seminar[]
const theoryArticles = (theoryData as ManualArticle[]).filter(article => article.id !== 'hidden-logic')
const coachingArticles = coachingData as ManualArticle[]
const gameById = new Map(SEED_GAMES.map(game => [game.id, game]))

test('multi-token full-text Library search finds cross-field queries and hyphen variants', () => {
  const singleLegHips = SEED_GAMES.filter(game => gameMatchesSearch(game, 'single leg hips'))
  assert.ok(singleLegHips.length >= 30, `expected >= 30 hits for "single leg hips", got ${singleLegHips.length}`)

  const standUp = SEED_GAMES.filter(game => gameMatchesSearch(game, 'stand up'))
  const hyphenStandUp = SEED_GAMES.filter(game => gameMatchesSearch(game, 'stand-up'))
  assert.ok(standUp.length >= 40, `expected >= 40 hits for "stand up", got ${standUp.length}`)
  assert.equal(standUp.length, hyphenStandUp.length)

  // Seminar coach cues extend Library search when passed via extraSearchText
  const appearances = buildSeminarGameIndex(seminars)
  const extraSearch = buildSeminarSearchTextByGameId(appearances)
  const cueMatches = filterGames(
    SEED_GAMES,
    { level: 'all', type: 'all', skill: 'all', query: 'deandre bilateral shin' },
    extraSearch,
  )
  assert.ok(cueMatches.some(game => game.id === 'standard-jj-0304-guard-passing-left-right-condition-game'))
})

test('seminar game index surfaces all 145 coach cues, timestamps, and multi-seminar appearances', () => {
  const index = buildSeminarGameIndex(seminars)
  let totalAppearances = 0
  let totalCues = 0
  for (const entries of index.values()) {
    totalAppearances += entries.length
    for (const entry of entries) {
      totalCues += entry.coachCues.length
      assert.match(entry.videoUrl, /^https:\/\/www\.youtube\.com\/watch\?v=|^https:\/\/youtu\.be\//)
    }
  }
  assert.equal(index.size, 57)
  assert.equal(totalAppearances, 58)
  assert.equal(totalCues, 145)

  const multi = index.get('pinning-stopping-rotation-back') ?? []
  assert.equal(multi.length, 2)
  assert.deepEqual(
    multi.map(item => item.seminarId).sort(),
    ['deandre-corbe-cebu-day-2', 'greg-souders-10p-south-bay-session-1'],
  )
})

test('cross-seminar search finds games, cues, notes, and Q&A across all nine seminars', () => {
  const shinGroups = searchAllSeminars(seminars, 'all', 'deandre bilateral shin', gameById)
  assert.equal(shinGroups.length, 1)
  assert.equal(shinGroups[0].seminar.id, 'deandre-corbe-kaohsiung')
  assert.equal(shinGroups[0].blocks[0].id, 'game-2-both-sides-shin-precursor')

  const chestToBack = searchAllSeminars(seminars, 'games', 'chest to back', gameById)
  assert.ok(chestToBack.length >= 2, `expected matches across >= 2 seminars, got ${chestToBack.length}`)

  const notesOnly = searchAllSeminars(seminars, 'notes', 'exposure opportunity', gameById)
  assert.ok(notesOnly.length >= 1)
  assert.ok(notesOnly.every(group => group.blocks.every(block => block.kind !== 'game')))
})

test('Field Manual extracts section TOC and searches across all chapters with section anchors', () => {
  const designGames = coachingArticles.find(article => article.id === 'design-games')!
  const toc = extractArticleToc(presentBlocks(getRenderableBlocks(designGames), 'coaching'))
  assert.ok(toc.length >= 15, `expected >= 15 TOC entries for design-games, got ${toc.length}`)
  assert.ok(toc.some(item => item.stepNumber === 1 && /invariant/i.test(item.title)))

  const coachingHits = searchManualArticles(coachingArticles, 'coaching', 'win condition')
  assert.ok(coachingHits.length >= 2)
  assert.ok(coachingHits.some(hit => hit.articleId === 'design-games' && Boolean(hit.sectionId)))

  const theoryHits = searchManualArticles(theoryArticles, 'theory', 'periphery center mass')
  assert.ok(theoryHits.some(hit => hit.articleId === 'invariants'))

  const reader = readFileSync(new URL('../src/FieldManualPage.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(reader, /field-manual-toc/)
  assert.doesNotMatch(reader, /In this chapter/)
})

test('selectLaunchpadSession prioritizes today, then soonest upcoming, then latest real club session', () => {
  const make = (id: string, date: string, title = id): SessionPlan => ({
    id, title, date, duration: 60, level: 'all-levels', focus: '', notes: '', games: [{ gameId: 'beginner-feet-off', duration: 6 }],
  })
  assert.equal(selectLaunchpadSession([], '2026-12-15'), null)

  // Prefers real club sessions over newer seed templates
  const clubAndSeed = [
    make('seed-template', '2026-12-20', 'Template'),
    make('club-past', '2026-12-10', 'Tuesday Class'),
  ]
  assert.deepEqual(selectLaunchpadSession(clubAndSeed, '2026-12-15')?.session.id, 'club-past')
  assert.equal(selectLaunchpadSession(clubAndSeed, '2026-12-15')?.kind, 'latest')

  // Picks soonest upcoming over further future or past
  const withUpcoming = [
    make('club-past', '2026-12-10'),
    make('club-next-week', '2026-12-22'),
    make('club-tomorrow', '2026-12-16'),
  ]
  const upcomingPick = selectLaunchpadSession(withUpcoming, '2026-12-15')
  assert.equal(upcomingPick?.session.id, 'club-tomorrow')
  assert.equal(upcomingPick?.kind, 'upcoming')

  // Picks today over upcoming
  const withToday = [...withUpcoming, make('club-today', '2026-12-15')]
  const todayPick = selectLaunchpadSession(withToday, '2026-12-15')
  assert.equal(todayPick?.session.id, 'club-today')
  assert.equal(todayPick?.kind, 'today')

  // Falls back to seed sessions when no real club sessions exist
  const seedsOnly = [make('seed-a', '2026-07-01'), make('seed-b', '2026-08-01')]
  assert.equal(selectLaunchpadSession(seedsOnly, '2026-12-15')?.session.id, 'seed-b')
})

test('wires Sticky Session Bar, Coach Launchpad, GameDetail seminar cues, and Resources Memes cleanly', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const builder = readFileSync(new URL('../src/BuilderPage.tsx', import.meta.url), 'utf8')
  const detail = readFileSync(new URL('../src/GameDetail.tsx', import.meta.url), 'utf8')
  const resources = readFileSync(new URL('../src/ResourcesPage.tsx', import.meta.url), 'utf8')

  // Home keeps gameCatalogue lazy and removes Memes & Seminars from top-level header nav
  assert.match(app, /const needsGames = page === 'library' \|\| page === 'builder' \|\| page === 'sessions' \|\| page === 'seminars'/)
  assert.doesNotMatch(app, /\['memes',\s*'Memes'\]/)
  assert.doesNotMatch(app, /\['seminars',\s*'Seminars'\]/)
  assert.match(app, /home-launchpad/)
  assert.match(app, /autoRunSessionId=\{pendingRunSessionId\}/)
  assert.match(resources, /Open Seminar Breakdowns →/)
  assert.match(resources, /id="resources-memes-heading">Memes<\/h2>/)

  // Builder sticky session bar & expandable lineup
  assert.match(builder, /className="builder-sticky-bar"/)
  assert.match(builder, /aria-controls="builder-sticky-lineup"/)
  assert.match(builder, /aria-label="Target class duration"/)

  // GameDetail seminar cues & seminar jump
  assert.match(detail, /Seminar notes & coach cues/)
  assert.match(detail, /Open in seminar →/)

  // GameFinder keeps Econaut tucked in the footer without prominent depth toggle, hint copy, or mode guide
  const finder = readFileSync(new URL('../src/GameFinder.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(finder, /finder-depth-switch|finder-depth-hint|finder-depth-guide|Compare modes/)
  assert.match(finder, /className="finder-depth-footer"/)
  assert.match(finder, /Full archive \(Econaut\)/)
})
