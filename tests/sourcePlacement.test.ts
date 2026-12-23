import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { ECO_SAVANT_RETIRED_SEED_GAMES } from '../src/gameCatalogue.ts'
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import { ADVANCED_CURATED_BUNDLES } from '../src/finderCuration'
import { buildEconautIndex } from '../src/finderIndex'
import { mergeSavantGames } from '../src/library'

/** Engagements that fit the Position label the Standard JJ workbook gives a game. Empty when the label names none. */
function sourceEngagements(position: string): string[] {
  const label = position.toLowerCase()
  const found: string[] = []
  if (/entangle|ashi|leg lock|50/.test(label)) found.push('legs')
  if (/guard|belly|seated|supine|double unders|bottom attack/.test(label)) found.push('guarded')
  if (/pin|mount|side control|back control|back pos|rear|turtle|chest|front head|all.fours|submission|arm ?(bar|lock)|passed|triangle|kimura/.test(label)) found.push('pinning-finishing')
  if (/stand|clinch|takedown|neutral|hand fight/.test(label) && !/vs\.? stand|partner stand/.test(label)) found.push('standing')
  if (/all pos|whole|any|general|transition|full game/.test(label)) found.push('whole-space')
  return found
}

/** Reviewed against the workbook's setup and description: the label is looser than the game itself. */
const REVIEWED: Record<string, string> = {
  '0206': 'legs', // Starts with the false grip already on.
  '0242': 'pinning-finishing', // Front headlock won by submission, back or mount.
  '0248': 'pinning-finishing', // Same week-20 dogfight as 0238, which the workbook labels Pinning.
  '0249': 'pinning-finishing', // Same week-20 dogfight as 0239, labelled Back Control.
  '0387': 'legs', // Introduces the entanglement.
  '0388': 'legs', // Won by re-entangling.
  '0451': 'legs', // Passing and entangling as paired wins for the top player.
  '0452': 'legs', // Top player wins by entangling.
  '0479': 'whole-space', // "Standing to ground": the phase change is the game.
  '0490': 'whole-space', // "Standing to guard": the phase change is the game.
  '0528': 'legs', // Won by entangling.
  '0649': 'whole-space', // From the "Playing the Whole Space" series.
  '0738': 'legs', // "Guarded / Ground", but an inside-entanglement false grip.
  '0739': 'legs', // As 0738.
  '0744': 'legs', // As 0738.
  '0791': 'whole-space', // Random scramble start, any submission.
  '0863': 'pinning-finishing', // Defender starts on all fours.
}

test('Curated Standard JJ games sit in the engagement the source gives them, apart from reviewed exceptions', () => {
  const rows = JSON.parse(readFileSync(new URL('../docs/standard-jj-import.json', import.meta.url), 'utf8')).rows as { entry: number; sourcePosition: string }[]
  const positions = new Map(rows.map(row => [String(row.entry).padStart(4, '0'), row.sourcePosition]))
  // Games outside the curated families are placed by their category and start text, not reviewed one by one.
  const curated = new Set(ADVANCED_CURATED_BUNDLES.flatMap(bundle => bundle.gameIds))
  const homes = new Map<string, Set<string>>()
  for (const family of buildEconautIndex(mergeSavantGames(SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES)).families) for (const { game } of family.versions) {
    const entry = /^standard-jj-(\d{4})-/.exec(game.id)?.[1]
    if (entry && curated.has(game.id)) homes.set(entry, (homes.get(entry) ?? new Set()).add(family.position))
  }
  assert.ok(homes.size > 250, `${homes.size} workbook games checked`)

  const problems: string[] = []
  for (const [entry, home] of homes) {
    const expected = REVIEWED[entry] ? [REVIEWED[entry]] : sourceEngagements(positions.get(entry) ?? '')
    if (expected.length && !expected.some(position => home.has(position))) problems.push(`${entry}: source "${positions.get(entry)}", placed in ${[...home]}`)
  }
  assert.deepEqual(problems, [])
})
