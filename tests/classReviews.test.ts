import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { Account } from '../src/accounts.ts'
import { ApiError, errorMessage } from '../src/api.ts'
import { isClassReviewText, MAX_REVIEW_NOTE, VERDICT_LABELS, type ClassReview, type ClassReviewText } from '../src/classReviews.ts'
import { D1ClassReviewStore } from '../src/server/classReviewStore.ts'
import { D1SessionStore } from '../src/server/sessionStore.ts'
import { createWorker } from '../src/server/worker.ts'
import type { SessionPlan } from '../src/types.ts'
import { renderComponent, textOf } from './support/renderComponent.ts'
import { sqliteDatabase } from './support/sqlite.ts'

const account = (id: string, role: Account['role'], status: Account['status'] = 'active'): Account => ({ id, name: id, email: `${id}@example.test`, role, status })
const plan = (id: string, ownerId: string): SessionPlan => ({ id, ownerId, title: id, date: '2026-12-30', duration: 6, level: 'all-levels', focus: '', notes: '', games: [{ gameId: 'game-a', duration: 6 }] })

async function setup() {
  const { db } = sqliteDatabase()
  const store = new D1SessionStore(db)
  await store.create(plan('class-kari', 'kari'))
  await store.create(plan('class-ola', 'ola'))
  let user: Account | null = null
  const worker = createWorker({ store, reviewStore: new D1ClassReviewStore(db), getUser: async () => user, isAdmin: async () => user?.role === 'admin' && user.status === 'active' } as Parameters<typeof createWorker>[0])
  const send = async (path: string, method = 'GET', body?: unknown) => {
    const response = await worker.fetch(new Request(`https://okojitsu.test${path}`, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }))
    return { status: response.status, body: response.status === 204 ? null : await response.json() as any }
  }
  return { send, as: (next: Account | null) => { user = next }, save: (id: string, text: Partial<ClassReviewText>, replaces: string | null = null) => send(`/api/class-reviews/${id}`, 'PUT', { note: '', games: {}, ...text, replaces }) }
}

test('reviews are private: a coach has their own, an admin has all, nobody else gets any', async () => {
  const { send, as, save } = await setup()
  assert.equal((await send('/api/class-reviews')).status, 401)
  assert.equal((await save('class-kari', { note: 'x' })).status, 401)
  as(account('per', 'coach', 'disabled'))
  assert.equal((await send('/api/class-reviews')).status, 403)

  as(account('kari', 'coach'))
  assert.equal((await save('class-kari', { note: ' Too crowded ', games: { 'game-a': 'change' } })).body.review.note, 'Too crowded')
  assert.equal((await save('class-ola', { note: 'x' })).status, 403)
  assert.equal((await save('missing', { note: 'x' })).status, 404)
  as(account('ola', 'coach'))
  assert.deepEqual((await send('/api/class-reviews')).body.reviews, [])
  as(account('boss', 'admin'))
  assert.equal((await save('class-ola', { games: { 'game-a': 'again' } })).status, 200)
  assert.deepEqual((await send('/api/class-reviews')).body.reviews.map((review: ClassReview) => review.sessionId).sort(), ['class-kari', 'class-ola'])
  as(null)
  assert.doesNotMatch(JSON.stringify((await send('/api/sessions')).body), /Too crowded/, 'the public class list never has a review')
})

test('a review that changed meanwhile is not overwritten unseen, and an emptied one is removed', async () => {
  const { send, as, save } = await setup()
  as(account('boss', 'admin'))
  const first = (await save('class-kari', { note: 'First' })).body.review as ClassReview
  assert.equal((await save('class-kari', { note: 'Second phone' })).status, 409)
  await new Promise(done => setTimeout(done, 3))
  const second = (await save('class-kari', { note: 'Edited' }, first.updatedAt)).body.review as ClassReview
  assert.equal((await save('class-kari', { note: 'Stale' }, first.updatedAt)).status, 409)
  assert.equal((await send('/api/class-reviews')).body.reviews[0].note, 'Edited')
  assert.equal((await save('class-kari', {}, second.updatedAt)).body.review, null)
  assert.deepEqual((await send('/api/class-reviews')).body.reviews, [])
})

test('deleting a class deletes its review', async () => {
  const { db, sqlite } = sqliteDatabase()
  const store = new D1SessionStore(db)
  await store.create(plan('class-kari', 'kari'))
  await new D1ClassReviewStore(db).save('class-kari', { note: 'x', games: {} }, null)
  assert.equal(await store.delete('class-kari'), true)
  assert.equal(await store.delete('class-kari'), false)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM class_reviews').get()!.n, 0)
})

test('only known answers and a bounded note are accepted', () => {
  assert.ok(isClassReviewText({ note: '', games: { a: 'again', b: 'change', c: 'drop' } }))
  for (const bad of [null, { note: '' }, { note: 1, games: {} }, { note: '', games: { a: 'toString' } }, { note: '', games: [] }, { note: 'x'.repeat(MAX_REVIEW_NOTE + 1), games: {} }]) assert.equal(isClassReviewText(bad), false)
})

function form(props: Record<string, unknown> = {}) {
  const saves: [ClassReviewText, string | null][] = []
  const calls = { skipped: 0, saved: 0 }
  const view = renderComponent('ClassReviewForm', { ApiError, errorMessage, MAX_REVIEW_NOTE, VERDICT_LABELS }, {
    games: [{ id: 'a', title: 'Game A' }, { id: 'b', title: 'Game B' }], skipLabel: 'Skip',
    onSkip: () => { calls.skipped++ }, onSaved: () => { calls.saved++ }, onSave: async (text: ClassReviewText, replaces: string | null) => { saves.push([text, replaces]) }, ...props,
  })
  const answer = (game: string, label: string) => view.find(element => element.props.role === 'group' && element.props['aria-label'] === game).children.flat().find((button: any) => textOf(button) === label)
  const settle = () => new Promise(done => setTimeout(done, 0))
  return { view, saves, calls, answer, settle }
}

test('the review can be skipped, and an answer can be taken back', async () => {
  const { view, saves, calls, answer, settle } = form()
  assert.equal(view.button('Save').props.disabled, true, 'nothing to save yet')
  view.button('Skip').props.onClick()
  assert.deepEqual([calls.skipped, saves.length], [1, 0])
  answer('Game A', 'Drop').props.onClick()
  answer('Game B', 'Change').props.onClick()
  answer('Game B', 'Change').props.onClick()
  assert.equal(answer('Game A', 'Drop').props['aria-pressed'], true)
  view.button('Save').props.onClick()
  await settle()
  assert.deepEqual(saves, [[{ note: '', games: { a: 'drop' } }, null]])
  assert.equal(calls.saved, 1)
})

test('a failed save keeps the text; a conflict replaces only what was shown', async () => {
  const theirs: ClassReview = { sessionId: 's', note: 'Theirs', games: {}, updatedAt: 'v2' }
  let failure: Error = new ApiError('Taken', 409)
  const tried: (string | null)[] = []
  const { view, calls, settle } = form({ onSave: async (_text: ClassReviewText, replaces: string | null) => { tried.push(replaces); throw failure } })
  view.find(element => element.type === 'textarea').props.onChange({ target: { value: 'Mine' } })
  view.setProps({ saved: theirs })
  view.button('Save').props.onClick()
  await settle()
  assert.equal(view.find(element => element.type === 'textarea').props.value, 'Mine')
  assert.match(textOf(view.find(element => element.props.role === 'alert')), /Taken.*Theirs/)
  failure = new Error('offline')
  view.button('Replace and save').props.onClick()
  await settle()
  assert.deepEqual(tried, [null, 'v2'])
  assert.equal(calls.saved, 0)
  assert.equal(view.button('Skip').props.disabled, false)
})

test('the title button of a game card covers the card, with the other buttons on top', () => {
  const css = readFileSync('src/index.css', 'utf8')
  assert.match(css, /\.finder-card \{ position: relative; \}/)
  assert.match(css, /\.finder-card-open::after \{ content: ''; position: absolute; inset: 0;/)
  assert.match(css, /\.finder-card-head :is\(\.finder-add-btn, \.finder-archive-btn\) \{ position: relative; z-index: 1; \}/)
})
