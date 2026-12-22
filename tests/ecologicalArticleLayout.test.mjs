import assert from 'node:assert/strict'
import test from 'node:test'

import theory from '../src/data/theory-full.json' with { type: 'json' }
import coaching from '../src/data/coaching-full.json' with { type: 'json' }

test('keeps the ecological article title single and promotes its first section heading', () => {
  const article = theory.find((entry) => entry.id === 'ecological-approach')

  assert.ok(article)
  assert.equal(article.title, 'The Ecological Approach & CLA')
  assert.deepEqual(article.blocks[0], {
    type: 'heading',
    level: '2',
    text: 'The Ecological Approach – Core Principles',
  })
  assert.doesNotMatch(article.blocks[0].text, /🌳/)
  assert.doesNotMatch(article.blocks[0].text, /Based on Rob Gray/i)
})

test('uses a clear heading hierarchy throughout the ecological approach article', () => {
  const article = theory.find((entry) => entry.id === 'ecological-approach')

  assert.ok(article)
  assert.deepEqual(
    article.blocks
      .filter((block) => block.type === 'heading')
      .map(({ level, text }) => ({ level, text })),
    [
      { level: '2', text: 'The Ecological Approach – Core Principles' },
      { level: '2', text: 'Two Approaches to Skill Acquisition: Key Differences' },
      { level: '2', text: 'The Constraints-Led Approach (CLA) – What It Is' },
      { level: '3', text: 'Four Key Goals of the CLA' },
      { level: '2', text: 'Practical Examples' },
      { level: '3', text: 'Baseball – Bat Speed (Lars Nootbaar / Drive Line)' },
      { level: '3', text: 'Baseball – Forearm Flyout (Connection Ball)' },
      { level: '3', text: 'Small-Sided Games (Soccer, Basketball, etc.)' },
      { level: '2', text: 'Evidence Supporting the Ecological Approach' },
      { level: '2', text: 'Key Implications for Practice Design' },
    ],
  )
})

test('restores the comparison table after the information processing introduction', () => {
  const article = theory.find((entry) => entry.id === 'ecological-approach')
  const introductionIndex = article.blocks.findIndex((block) =>
    block.text === 'Rob Gray contrasts the ecological approach with the traditional **Information Processing (IP) approach**:',
  )

  assert.ok(introductionIndex >= 0)
  assert.deepEqual(article.blocks[introductionIndex + 1], {
    type: 'table',
    headers: ['Aspect', 'Information Processing', 'Ecological Approach'],
    rows: [
      ['Perception', 'Indirect — cues must be interpreted', 'Direct — information specifies what to do'],
      ['Action control', 'Predictive, based on internal models', 'Prospective, online adjustment via control laws'],
      ['Skill', 'Stored motor programs', 'Emerges through self-organization'],
      ['Coaching', 'Prescribe technique, correct errors', 'Destabilize ineffective solutions, guide exploration'],
      ['Variability', 'Added later, for adjustability', 'Added early, for adaptability'],
      ['Expertise', 'Knowledge about (in your head)', 'Knowledge of (in the relationship)'],
      ['Decomposition', 'Effective — modules trained separately', 'Counterproductive — perception and action inseparable'],
    ],
  })
})

test('removes the About this document article from the theory manual', () => {
  assert.equal(theory.find((entry) => entry.id === 'further-reading'), undefined)
  assert.equal(theory.find((entry) => entry.title === 'About this document'), undefined)
})

test('does not repeat Session Plan as an inner article heading', () => {
  const article = coaching.find((entry) => entry.id === 'session-structure')

  assert.ok(article)
  assert.equal(article.blocks.some((block) => block.text === '🐇Session Plan'), false)
})

test('structures the Beginner Session Guide with section hierarchy, schedule table, lists, and restored What to Avoid table', () => {
  const article = coaching.find((entry) => entry.id === 'beginner-guide')
  assert.ok(article)

  const h2s = article.blocks.filter((b) => b.type === 'heading' && b.level === '2').map((b) => b.text)
  assert.deepEqual(h2s, [
    'Core Philosophy Before You Start',
    'Session Structure (60 minutes)',
    'Game Design Rules',
    'Guarded Work — Example Games',
    'Pinning Work — Example Games',
    'Scaling for Mixed Levels',
    'Key Coaching Principles',
    'What to Avoid',
    'One-Line Summary',
  ])

  const avoidIndex = article.blocks.findIndex((b) => b.type === 'heading' && b.text === 'What to Avoid')
  assert.ok(avoidIndex >= 0)
  assert.equal(article.blocks[avoidIndex + 1]?.type, 'table')
  assert.deepEqual(article.blocks[avoidIndex + 1]?.headers, ['Avoid', 'Why'])
  assert.equal(article.blocks[avoidIndex + 1]?.rows?.length, 5)
})

test('restores the missing invariant examples and one-sentence objection tables', () => {
  const design = coaching.find((entry) => entry.id === 'design-games')
  assert.ok(design)
  const invIdx = design.blocks.findIndex((b) => b.type === 'heading' && b.text === 'Examples of invariants:')
  assert.ok(invIdx >= 0)
  assert.equal(design.blocks[invIdx + 1]?.type, 'table')
  assert.equal(design.blocks[invIdx + 1]?.rows?.length, 5)

  const objections = theory.find((entry) => entry.id === 'arguments')
  assert.ok(objections)
  const refIdx = objections.blocks.findIndex((b) => b.type === 'heading' && b.text === 'Quick Reference: The One-Sentence Answers')
  assert.ok(refIdx >= 0)
  assert.equal(objections.blocks[refIdx + 1]?.type, 'table')
  assert.equal(objections.blocks[refIdx + 1]?.rows?.length, 11)
})

test('keeps all published coaching and theory articles harmoniously structured without empty headings or inner h1s', () => {
  const published = [
    ...coaching,
    ...theory.filter((entry) => entry.id !== 'hidden-logic'),
  ]

  for (const article of published) {
    let seenH2 = false
    for (let i = 0; i < article.blocks.length; i += 1) {
      const block = article.blocks[i]
      assert.notEqual(
        block.type === 'heading' && block.level === '1',
        true,
        `unexpected inner h1 in ${article.id}: ${block.text}`,
      )
      if (block.type === 'heading') {
        const level = Number(block.level)
        assert.ok(level === 2 || level === 3, `expected h2 or h3 in ${article.id}, got h${block.level}: ${block.text}`)
        if (level === 2) seenH2 = true
        if (level === 3) assert.ok(seenH2, `h3 before any h2 in ${article.id}: ${block.text}`)
        const next = article.blocks[i + 1]
        assert.ok(next, `trailing empty heading in ${article.id}: ${block.text}`)
        if (next.type === 'heading') {
          assert.ok(Number(next.level) > level, `empty heading in ${article.id}: ${block.text}`)
        }
      }
      if (block.type === 'list' && !block.ordered) {
        for (const item of block.items ?? []) {
          assert.doesNotMatch(item, /^\*\*\d+\./, `manual numbered bullet in ${article.id}: ${item}`)
        }
      }
    }
  }
})
