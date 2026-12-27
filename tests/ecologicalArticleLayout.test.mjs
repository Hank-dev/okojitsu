import assert from 'node:assert/strict'
import test from 'node:test'

import theory from '../src/data/theory-full.json' with { type: 'json' }
import coaching from '../src/data/coaching-full.json' with { type: 'json' }

test('keeps the Guide consolidated to five published Theory chapters and five Coaching chapters', () => {
  const publishedTheory = theory.filter((entry) => entry.id !== 'hidden-logic')
  assert.deepEqual(
    publishedTheory.map((entry) => entry.id),
    ['intro', 'ecological-approach', 'invariants', 'theory-matters', 'arguments'],
  )
  assert.deepEqual(
    coaching.map((entry) => entry.id),
    ['how-to-use-okojitsu', 'design-games', 'session-structure', 'scaling', 'coaching-cues'],
  )
  assert.equal(theory.find((entry) => entry.id === 'further-reading'), undefined)
  assert.equal(theory.find((entry) => entry.id === 'what-is-bjj'), undefined)
  assert.equal(theory.find((entry) => entry.id === 'cla-theory'), undefined)
})

test('keeps the How to Use ØkoJitsu chapter structured with core sections and no hardcoded game counts', () => {
  const guide = coaching.find((entry) => entry.id === 'how-to-use-okojitsu')
  assert.ok(guide)
  assert.equal(guide.title, 'How to Use ØkoJitsu')

  const h2s = guide.blocks
    .filter((block) => block.type === 'heading' && block.level === '2')
    .map((block) => block.text)
  assert.deepEqual(h2s, [
    'How ØkoJitsu Maps to Ecological Coaching',
    'Using the Game Library',
    'Sessions and Class Builder',
    'Studying Real-World Seminars',
    'For Admins: Maintaining the Library',
  ])

  const allText = JSON.stringify(guide.blocks)
  assert.doesNotMatch(allText, /\b\d+\s+games\b/i)
})

test('uses a clear heading hierarchy and comparison table in the ecological approach article', () => {
  const article = theory.find((entry) => entry.id === 'ecological-approach')

  assert.ok(article)
  assert.equal(article.title, 'The Ecological Approach & CLA')
  assert.deepEqual(
    article.blocks
      .filter((block) => block.type === 'heading')
      .map(({ level, text }) => ({ level, text })),
    [
      { level: '2', text: 'Core Principles' },
      { level: '2', text: 'Information Processing vs. Ecological Approach' },
      { level: '2', text: 'The Constraints-Led Approach (CLA)' },
      { level: '2', text: 'What CLA Looks Like in Jiu-Jitsu' },
      { level: '2', text: 'Examples Outside Jiu-Jitsu' },
      { level: '2', text: 'Evidence Supporting the Approach' },
      { level: '2', text: 'Implications for Practice' },
    ],
  )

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

test('keeps the key tables in Designing CLA Games, Running a Class, and Beginners, Advanced & Mixed Rooms', () => {
  const design = coaching.find((entry) => entry.id === 'design-games')
  assert.ok(design)
  const invIdx = design.blocks.findIndex((b) => b.type === 'table' && b.headers?.[0] === 'Position / Goal')
  assert.ok(invIdx >= 0)
  assert.equal(design.blocks[invIdx]?.rows?.length, 5)

  const session = coaching.find((entry) => entry.id === 'session-structure')
  assert.ok(session)
  const avoidIdx = session.blocks.findIndex((b) => b.type === 'heading' && b.text === 'What to Avoid')
  assert.ok(avoidIdx >= 0)
  assert.equal(session.blocks[avoidIdx + 1]?.type, 'table')
  assert.deepEqual(session.blocks[avoidIdx + 1]?.headers, ['Avoid', 'Why'])
  assert.equal(session.blocks[avoidIdx + 1]?.rows?.length, 5)

  const scaling = coaching.find((entry) => entry.id === 'scaling')
  assert.ok(scaling)
  const compareTable = scaling.blocks.find((b) => b.type === 'table')
  assert.ok(compareTable)
  assert.deepEqual(compareTable.headers, ['Dimension', 'Beginners', 'Advanced'])
  assert.equal(compareTable.rows?.length, 5)
})

test('keeps all published guide articles harmoniously structured without empty headings, inner h1s, or broken internal links', () => {
  const published = [
    ...coaching,
    ...theory.filter((entry) => entry.id !== 'hidden-logic'),
  ]
  const validGuideIds = new Set(published.map((entry) => entry.id))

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
      const text = typeof block.text === 'string' ? block.text : ''
      for (const match of text.matchAll(/\]\(\/guide\/([^)]+)\)/g)) {
        assert.ok(validGuideIds.has(match[1]), `broken /guide/${match[1]} link in ${article.id}`)
      }
    }
  }
})
