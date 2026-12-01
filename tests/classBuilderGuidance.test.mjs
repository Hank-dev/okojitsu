import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const app = readFileSync('src/App.tsx', 'utf8')
const builder = readFileSync('src/BuilderPage.tsx', 'utf8')
const tools = readFileSync('src/PlanningTools.tsx', 'utf8')
const coaching = JSON.parse(readFileSync('src/data/coaching-full.json', 'utf8'))

test('links prominent class-builder guidance to the existing Session Plan article', () => {
  assert.ok(coaching.some(article => article.id === 'session-structure' && article.title === 'Session Plan'))
  assert.match(builder, /Set up a class around a clear problem\./)
  assert.match(builder, /href="#coaching\/session-structure"/)
  assert.match(app, /setCoachingArticleId\('session-structure'\)/)
})

test('keeps automatic planning tools available in a closed-by-default disclosure', () => {
  assert.match(builder, /const \[automaticToolsOpen, setAutomaticToolsOpen\] = useState\(false\)/)
  assert.match(builder, /aria-expanded=\{automaticToolsOpen\}/)
  assert.match(builder, /\{automaticToolsOpen && <SessionGenerator /)
  assert.match(builder, /\{automaticToolsOpen && <GameSuggestions /)
  assert.match(tools, /generateSession\(games,/)
  assert.match(tools, /getSuggestions\(slots\.map/)
})
