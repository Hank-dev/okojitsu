import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'

// Windows and default macOS treat file names case-insensitively, so two tracked
// files that differ only in letter case (e.g. GameFinder.tsx vs gameFinder.ts
// imported as './GameFinder') resolve to the wrong module there.
test('no tracked paths differ only in letter case', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
  const seen = new Map()
  const collisions = []
  for (const file of files) {
    // Compare without extension too: imports omit it, so Foo.tsx and foo.ts collide.
    for (const key of [file.toLowerCase(), file.toLowerCase().replace(/\.(tsx?|mjs|js)$/, '')]) {
      const other = seen.get(key)
      if (other && other !== file) collisions.push(`${other} <-> ${file}`)
      else seen.set(key, file)
    }
  }
  assert.deepEqual(collisions, [])
})
