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

test('keeps automatic planning tools available in a closed-by-default disclosure', () => {
  assert.match(builder, /const \[automaticToolsOpen, setAutomaticToolsOpen\] = useState\(false\)/)
  assert.match(builder, /aria-expanded=\{automaticToolsOpen\}/)
  assert.match(builder, /\{automaticToolsOpen && <SessionGenerator /)
  assert.match(builder, /\{automaticToolsOpen && <GameSuggestions /)
  assert.match(tools, /generateSession\(games,/)
  assert.match(tools, /getSuggestions\(slots\.map/)
})
