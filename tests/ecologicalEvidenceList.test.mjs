import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import theory from '../src/data/theory-full.json' with { type: 'json' }

const article = theory.find((entry) => entry.id === 'ecological-approach')
const evidenceIndex = article.blocks.findIndex((block) => block.text === 'Evidence Supporting the Approach')
const evidenceBlocks = article.blocks.slice(evidenceIndex + 1, evidenceIndex + 4)

test('presents ecological evidence as grouped prose covering the core studies', () => {
  assert.ok(evidenceIndex >= 0)
  assert.equal(evidenceBlocks.length, 3)
  assert.ok(evidenceBlocks.every((block) => block.type === 'paragraph'))
  const combined = evidenceBlocks.map((block) => block.text).join('\n')
  assert.match(combined, /Decker et al\./)
  assert.match(combined, /Schöllhorn/)
  assert.match(combined, /ACL injury risk markers/)
  assert.match(combined, /Ramos et al\./)
})

test('renders ordered manual lists with their own presentation class', () => {
  const reader = readFileSync('src/FieldManualPage.tsx', 'utf8')
  const css = readFileSync('src/index.css', 'utf8')
  assert.match(reader, /manual-ordered-list/)
  assert.match(css, /\.manual-ordered-list\s*\{/)
})
