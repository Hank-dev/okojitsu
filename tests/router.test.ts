import assert from 'node:assert/strict'
import test from 'node:test'
import { formatRouteUrl, pageDocumentTitle, parseRoute, sameRoute } from '../src/router.ts'

test('parses top-level and deep-linked routes including legacy account query', () => {
  assert.deepEqual(parseRoute({ pathname: '/', search: '' }), { page: 'home' })
  assert.deepEqual(parseRoute({ pathname: '/', search: '?account=1' }), { page: 'account' })
  assert.deepEqual(parseRoute({ pathname: '/account', search: '' }), { page: 'account' })
  assert.deepEqual(parseRoute({ pathname: '/library', search: '' }), { page: 'library' })
  assert.deepEqual(parseRoute({ pathname: '/library/beginner-feet-off', search: '' }), { page: 'library', itemId: 'beginner-feet-off' })
  assert.deepEqual(parseRoute({ pathname: '/library', search: '?game=beginner-feet-off' }), { page: 'library', itemId: 'beginner-feet-off' })
  assert.deepEqual(parseRoute({ pathname: '/sessions/session%201', search: '' }), { page: 'sessions', itemId: 'session 1' })
  assert.deepEqual(parseRoute({ pathname: '/seminars/greg-souders-queretaro-day-1', search: '' }), { page: 'seminars', itemId: 'greg-souders-queretaro-day-1' })
  assert.deepEqual(parseRoute({ pathname: '/guide', search: '' }), { page: 'guide' })
  assert.deepEqual(parseRoute({ pathname: '/guide/invariants', search: '' }), { page: 'guide', itemId: 'invariants' })
  assert.deepEqual(parseRoute({ pathname: '/coaching', search: '' }), { page: 'guide', itemId: 'design-games' })
  assert.deepEqual(parseRoute({ pathname: '/coaching/session-structure', search: '' }), { page: 'guide', itemId: 'session-structure' })
  assert.deepEqual(parseRoute({ pathname: '/theory', search: '' }), { page: 'guide' })
  assert.deepEqual(parseRoute({ pathname: '/theory/enter-real-game', search: '' }), { page: 'guide', itemId: 'enter-real-game' })
  assert.deepEqual(parseRoute({ pathname: '/unknown-path', search: '' }), { page: 'home' })
  assert.deepEqual(parseRoute({ pathname: '/library/%E0%A4%A', search: '' }), { page: 'library' })
})

test('formats clean URLs while preserving theme override and hash fragments', () => {
  assert.equal(formatRouteUrl({ page: 'home' }), '/')
  assert.equal(formatRouteUrl({ page: 'library', itemId: 'beginner-feet-off' }), '/library/beginner-feet-off')
  assert.equal(formatRouteUrl({ page: 'sessions', itemId: 'class 1' }, '?theme=nordic-cobalt&account=1'), '/sessions/class%201?theme=nordic-cobalt')
  assert.equal(formatRouteUrl({ page: 'account' }, '?account=1', '#invite=abc123'), '/account#invite=abc123')
  assert.equal(formatRouteUrl({ page: 'builder', itemId: 'ignored' }), '/builder')
  assert.equal(sameRoute({ page: 'library' }, { page: 'library', itemId: undefined }), true)
  assert.equal(sameRoute({ page: 'library', itemId: 'a' }, { page: 'library', itemId: 'b' }), false)
  assert.match(pageDocumentTitle({ page: 'library' }), /Game Library/)
})
