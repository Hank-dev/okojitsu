import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const builder = readFileSync('src/BuilderPage.tsx', 'utf8')
const tools = readFileSync('src/PlanningTools.tsx', 'utf8')
const coaching = JSON.parse(readFileSync('src/data/coaching-full.json', 'utf8'))

test('keeps the Session Plan article in Coaching and omits the superfluous builder setup-guide card', () => {
  assert.ok(coaching.some(article => article.id === 'session-structure' && article.title === 'Session Plan'))
  assert.doesNotMatch(builder, /builder-setup-guide|Set up a class around a clear problem\./)
})

test('keeps the generator as an experimental extra at the end of the games, not a main view', () => {
  assert.match(builder, /\{view === 'games' && <p className="builder-experimental">[\s\S]*?Experimental: /)
  assert.equal(builder.match(/showView\('generate'\)/g)?.length, 1)
  assert.match(builder, /className="builder-generate" aria-label="Generate a class" hidden=\{view !== 'generate'\}/)
  assert.match(builder, /<SessionGenerator [^>]*sessionLevel=\{session\.level\} replacesSession=\{slots\.length > 0\}/)
  assert.match(builder, /\{view === 'generate' && <GameSuggestions /)
  assert.match(tools, /replacesSession \? 'Replace session with this' : 'Use this class'/)
  assert.match(tools, /generateSession\(games,/)
  assert.match(tools, /getSuggestions\(slots\.map/)
})
