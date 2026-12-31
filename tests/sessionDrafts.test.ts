import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applySessionDraftPatches,
  createBlankSessionDraft,
  defaultSessionTitle,
  titleForDate,
  createSessionDraftFromSession,
  findExistingEditDraft,
  isEmptySessionDraft,
  isSessionDraft,
  isSessionDraftDate,
  isUnchangedSessionEditDraft,
  mergeRemoteSessionDraft,
  shouldPromptBeforeLeavingDraft,
} from '../src/sharedSessionDrafts.ts'

test('derives a draft session duration from its added games', () => {
  const draft = createBlankSessionDraft('draft-session')
  const updated = applySessionDraftPatches(draft, [{
    path: 'games', value: [{ gameId: 'guard-game', duration: 6 }, { gameId: 'mount-game', duration: 4 }],
  }])

  assert.equal(updated.session.duration, 10)
  assert.deepEqual(updated.session.games, [
    { gameId: 'guard-game', duration: 6 }, { gameId: 'mount-game', duration: 4 },
  ])
})

test('merges remote changes without replacing an active local text field', () => {
  const local = applySessionDraftPatches(createBlankSessionDraft('draft-session'), [{ path: 'title', value: 'Typing locally' }])
  const remote = {
    ...local,
    revision: 2,
    session: { ...local.session, title: 'Remote title', focus: 'Passing' },
  }

  const merged = mergeRemoteSessionDraft(local, remote, 'title')

  assert.equal(merged.session.title, 'Typing locally')
  assert.equal(merged.session.focus, 'Passing')
})

test('copies a published session into a distinct final session id', () => {
  const source = applySessionDraftPatches(createBlankSessionDraft('source-draft'), [{ path: 'games', value: [{ gameId: 'guard-game', duration: 6 }] }]).session
  const copy = createSessionDraftFromSession('copy-draft', source)

  assert.notEqual(copy.id, 'source-draft')
  assert.notEqual(copy.session.id, source.id)
  assert.equal(copy.publishMode, 'create')
  assert.equal(copy.sourceSessionId, source.id)
  assert.deepEqual(copy.session.games, source.games)
})

test('opens an existing session for replacement without changing its id', () => {
  const source = applySessionDraftPatches(createBlankSessionDraft('source-draft'), [{ path: 'games', value: [{ gameId: 'guard-game', duration: 6 }] }]).session
  const edit = createSessionDraftFromSession('edit-draft', source, 'replace')

  assert.equal(edit.publishMode, 'replace')
  assert.equal(edit.sourceSessionId, source.id)
  assert.equal(edit.session.id, source.id)
  assert.equal(edit.session.date, source.date.slice(0, 10))
  assert.deepEqual(edit.session.games, source.games)
})

test('allows a blank date while editing and validates actual calendar dates', () => {
  const empty = applySessionDraftPatches(createBlankSessionDraft('date-edit'), [{ path: 'date', value: '' }])
  assert.equal(empty.session.date, '')
  assert.equal(isSessionDraft(empty), true)
  assert.equal(isSessionDraftDate(empty.session.date), false)
  assert.equal(isSessionDraftDate('2026-02-30'), false)
  const filled = applySessionDraftPatches(empty, [{ path: 'date', value: '2028-02-29' }])
  assert.equal(isSessionDraft(filled), true)
  assert.equal(isSessionDraftDate(filled.session.date), true)
})

test('names a class after its weekday until the coach writes a title', () => {
  assert.equal(defaultSessionTitle('2027-01-04'), 'Monday class')
  assert.equal(defaultSessionTitle(''), 'New class')
  const blank = createBlankSessionDraft('weekday')
  assert.equal(blank.session.title, defaultSessionTitle(blank.session.date))
  assert.equal(titleForDate('Monday class', '2027-01-05'), 'Tuesday class')
  assert.equal(titleForDate('Monday class', ''), 'Monday class', 'a half-typed date leaves the title alone')
  assert.equal(titleForDate('NTNUI Mandagsøkt', '2027-01-05'), 'NTNUI Mandagsøkt')
  const source = { ...blank.session, date: '2020-01-01', title: 'Wednesday class' }
  const copy = createSessionDraftFromSession('copy', source, 'create').session
  assert.equal(copy.title, defaultSessionTitle(copy.date))
  assert.equal(createSessionDraftFromSession('edit', source, 'replace').session.title, 'Wednesday class')
})

test('identifies untouched new session drafts as empty while keeping edited or sourced drafts', () => {
  const blank = createBlankSessionDraft('empty-session')
  assert.equal(isEmptySessionDraft(blank), true)
  assert.equal(isEmptySessionDraft(applySessionDraftPatches(blank, [{ path: 'title', value: '' }])), true)
  assert.equal(isEmptySessionDraft(applySessionDraftPatches(blank, [{ path: 'title', value: 'Tuesday guard' }])), false)
  assert.equal(isEmptySessionDraft(applySessionDraftPatches(blank, [{ path: 'focus', value: 'Passing' }])), false)
  assert.equal(isEmptySessionDraft(applySessionDraftPatches(blank, [{ path: 'notes', value: 'Warm up light' }])), false)
  assert.equal(isEmptySessionDraft(applySessionDraftPatches(blank, [{ path: 'games', value: [{ gameId: 'guard-game', duration: 6 }] }])), false)
  for (const patch of [{ path: 'date', value: '2099-12-31' }, { path: 'date', value: '' }] as const) {
    assert.equal(isEmptySessionDraft(applySessionDraftPatches(blank, [patch])), false)
  }
  // A new class starts at the coach's usual level, so the level alone is nothing to keep.
  assert.equal(isEmptySessionDraft(createBlankSessionDraft('usual-level', 'all-levels')), true)
  assert.equal(isEmptySessionDraft(applySessionDraftPatches(blank, [{ path: 'title', value: 'New Session' }])), true, 'drafts from before the weekday title')
  assert.equal(isEmptySessionDraft({ ...blank, createdAt: '2000-01-01T23:59:59Z' }), true)
  const { initialDate: _, ...legacy } = blank
  assert.equal(isSessionDraft(legacy), true)
  assert.equal(isEmptySessionDraft(legacy), false)
  const sourced = createSessionDraftFromSession('sourced-empty', blank.session, 'replace')
  assert.equal(isEmptySessionDraft(sourced), false)
})

test('detects zero-diff replace drafts, deduplicates edit drafts, and prompts only for publishable unpublished work', () => {
  const source = {
    id: 'session-1',
    title: 'TTBJJ Tirsdag',
    date: '2026-12-15T17:15:00.000Z',
    duration: 6,
    level: 'all-levels',
    focus: 'Passing',
    notes: '',
    games: [{ gameId: 'guard-game', duration: 6 }],
  }

  const unchanged = createSessionDraftFromSession('edit-1', source, 'replace')
  assert.equal(isUnchangedSessionEditDraft(unchanged, [source]), true)
  assert.equal(isUnchangedSessionEditDraft(unchanged, []), false)
  assert.equal(shouldPromptBeforeLeavingDraft(unchanged, [source]), false)

  const edited = applySessionDraftPatches(unchanged, [{
    path: 'games',
    value: [{ gameId: 'guard-game', duration: 6, notes: 'Keep feet off of you' }],
  }])
  assert.equal(isUnchangedSessionEditDraft(edited, [source]), false)
  assert.equal(shouldPromptBeforeLeavingDraft(edited, [source]), true)

  const copy = createSessionDraftFromSession('copy-1', source, 'create')
  assert.equal(isUnchangedSessionEditDraft(copy, [source]), false)
  assert.equal(shouldPromptBeforeLeavingDraft(copy, [source]), true)

  const blank = createBlankSessionDraft('blank-1')
  assert.equal(shouldPromptBeforeLeavingDraft(blank, [source]), false)
  const titledNoGames = applySessionDraftPatches(blank, [{ path: 'title', value: 'Draft only' }])
  assert.equal(shouldPromptBeforeLeavingDraft(titledNoGames, [source]), false)
  const readyNew = applySessionDraftPatches(titledNoGames, [{ path: 'games', value: [{ gameId: 'guard-game', duration: 6 }] }])
  assert.equal(shouldPromptBeforeLeavingDraft(readyNew, [source]), true)

  const summaries = [
    { id: 'copy-1', title: 'TTBJJ Tirsdag', updatedAt: '2026-12-15T17:16:00.000Z' },
    { id: 'edit-1', title: 'TTBJJ Tirsdag', updatedAt: '2026-12-15T17:17:00.000Z', publishMode: 'replace' as const, sourceSessionId: 'session-1' },
  ]
  assert.equal(findExistingEditDraft(summaries, 'session-1')?.id, 'edit-1')
  assert.equal(findExistingEditDraft(summaries, 'other-session'), undefined)
})
