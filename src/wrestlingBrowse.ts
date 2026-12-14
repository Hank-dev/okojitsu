import gamesData from './data/games.json'
import { normalizeLegacyGame } from './gameCatalogue'
import { handLockFamilies } from './wrestlingHandLocks'
import type { Game } from './types'

export const WRESTLING_CONNECTION_GOAL = 'Keep or break a connection'

const singleLegHoldGameIds = [
  'standard-jj-0670-single-leg-stay-connected-and-move-your-partner-continuous',
  'standard-jj-0064-single-leg-connection-game',
  'standard-jj-0123-single-leg-holding-game',
  'standard-jj-0150-single-leg-hold-and-movement-game',
  'standard-jj-0692-single-leg-connection-stay-and-move',
  'standard-jj-0796-single-leg-maintain-and-move',
]

export const wrestlingFamilies = [
  { title: 'Keep a single leg and move your partner', objective: WRESTLING_CONNECTION_GOAL, gameIds: singleLegHoldGameIds },
  { title: 'Keep a single leg and off-balance repeatedly', objective: 'Off-balance to hands, knees or hips', gameIds: [
    'standard-jj-0676-single-leg-stay-connected-and-continuously-destabilize-continuous',
    'standard-jj-0152-destabilizing-single-leg-game',
    'standard-jj-0331-connecting-around-knee-destabilization-and-connection-change-game',
    'standard-jj-0027-single-leg-connection-control-game',
    'standard-jj-0628-single-leg-knee-to-ankle-transition-and-foot-trip',
  ] },
  { title: 'Put them down from a single leg', objective: 'Finish a leg attack', gameIds: [
    'standard-jj-0671-single-leg-make-partner-fall-to-hands-or-hips-terminal',
    'standard-jj-0065-single-leg-takedown-game',
    'standard-jj-0124-single-leg-takedown-to-hip-connection-game',
    'standard-jj-0682-single-leg-stay-connected-destabilize-using-only-the-leg-connection-terminal',
    'standard-jj-0693-single-leg-takedown-to-ground',
    'standard-jj-0797-single-leg-to-takedown',
    'standard-jj-0858-single-leg-destabilization-two-paths',
    'custom-1787506789109',
  ] },
  { title: 'Finish a single leg and cover the hips', objective: 'Finish a leg attack', gameIds: [
    'standard-jj-0677-single-leg-destabilize-and-cover-the-hips-terminal',
    'standard-jj-0070-single-leg-with-hip-coverage-game',
    'standard-jj-0151-single-leg-with-hip-transition-game',
    'standard-jj-0153-single-leg-to-hip-control-game',
    'standard-jj-0154-arm-involved-single-leg-takedown-game',
    'standard-jj-0510-single-leg-connection-destabilize-to-hips-hands-standing',
    'standard-jj-0516-all-levels-scale-standing-knee-connection-to-hips',
    'standard-jj-0517-all-levels-scale-standing-ankle-connection-to-hips',
    'standard-jj-0683-single-leg-slide-to-ankle-attack-second-leg-with-arms-cover-hips-terminal',
    'standard-jj-0699-single-leg-takedown-with-hip-cover',
    'standard-jj-0779-single-leg-destabilize-to-hips-hands-then-connect-or-cover-hips',
  ] },
  { title: 'Pick up a leg from an underhook', objective: 'Get to a leg', gameIds: [
    'standard-jj-0704-underhook-vs-overhook-to-single-leg',
    'standard-jj-0076-underhook-introduction-game',
  ] },
  { title: 'Use both head and hand position to pick up a leg', objective: 'Get to a leg', gameIds: [
    'standard-jj-0816-head-and-hand-conditions-for-leg-pickup-disconnected-start',
    'standard-jj-0815-head-and-hand-conditions-for-leg-pickup-connected-start',
    'standard-jj-0364-equal-battle-head-and-arm-inside-position-standing-clinch',
  ] },
  { title: 'Use head or elbow contact to connect to the head or leg', objective: 'Get to a leg', gameIds: [
    'standard-jj-0823-head-or-hand-conditions-to-head-leg-connection-week-26-refresh',
    'standard-jj-0829-head-hand-condition-to-connection-game',
    'standard-jj-0835-head-leg-connection-game-standing',
    'standard-jj-0824-head-or-hand-conditions-destabilization',
    'standard-jj-0830-head-hand-condition-destabilization-game',
    'standard-jj-0836-head-leg-connection-destabilization-standing',
  ] },
  { title: 'Reach the hips from a head or leg grip', objective: 'Get behind or control from behind', gameIds: [
    'standard-jj-0841-one-condition-head-leg-hips',
    'standard-jj-0842-one-condition-head-leg-hips-destabilization-knee-hip-touch',
  ] },
  { title: 'Win elbow and head position', objective: 'Fight for grips and inside position', gameIds: [
    'standard-jj-0621-hand-fight-inside-or-outside-with-head-continuous',
    'standard-jj-0620-hand-fight-inside-and-outside-elbow-with-head',
    'standard-jj-0019-standing-hand-fight-inside-outside-game',
    'pj-hand-fighting-inside-position',
    'pj-hand-fighting-post-round',
    'standard-jj-0794-elbow-position-hand-fighting',
  ] },
  { title: 'Earn two contacts, then an underhook', objective: 'Fight for grips and inside position', gameIds: [
    'standard-jj-0728-2v1-hand-fight-to-underhook',
    'standard-jj-0093-hand-fight-to-underhook-game',
    'standard-jj-0203-disconnected-2v1-hand-fight-to-underhook',
  ] },
  { title: 'Race to an underhook or a leg pickup', objective: 'Get to a leg', gameIds: [
    'standard-jj-0622-hand-fight-with-win-conditions-underhook-or-leg-pick',
    'standard-jj-0021-hand-fight-with-progression-game',
    'standard-jj-0623-uneven-hand-fight-underhook-player-vs-single-leg-player',
    'standard-jj-0022-uneven-hand-fight-game-upper-vs-lower',
  ] },
  { title: 'Off-balance from a rear waist grip', objective: 'Off-balance to hands, knees or hips', excludeLegFinish: true, gameIds: [
    'standard-jj-0767-hip-connection-knee-block-and-hand-touch-or-lift',
    'standard-jj-0186-hip-body-lock-from-behind-continuous-pressure',
    'standard-jj-0213-rear-body-lock-continuous-destabilization',
    'standard-jj-0390-rear-body-lock-knee-block-destabilization-continuous',
    'standard-jj-0026-waist-control-leg-stuffing-game',
    'standard-jj-0627-tight-waist-stay-connected-and-use-leg-trip',
  ] },
  { title: 'Switch between head, waist and leg grips', objective: WRESTLING_CONNECTION_GOAL, gameIds: [
    'greg-bteam-stay-connected',
    'standard-jj-0303-alternating-connection-points-game',
    'standard-jj-0028-multiple-connection-type-switch-game',
    'standard-jj-0629-multi-connection-switching-head-to-leg-to-waist-with-hands-down-requirement',
  ] },
  { title: 'Score consecutive touches with an underhook', objective: 'Score consecutive touches', gameIds: [
    'standard-jj-0754-standing-underhook-to-consecutive-touches-live-class-version',
    'standard-jj-0748-underhook-required-consecutive-touches',
    'standard-jj-0736-hand-fight-with-underhook-and-knee-hand-touches',
    'standard-jj-0099-hand-fight-with-underhook-touch-game',
    'standard-jj-0189-underhook-consecutive-touches',
  ] },
  { title: 'Get behind and stay behind', objective: 'Get behind or control from behind', gameIds: [
    'custom-c2871660-20c2-47b4-906b-78b0537c217a',
    'custom-ff40f44b-b5b3-4569-8e71-db405a0fa8cb',
  ] },
  { title: 'Connect and off-balance from an even clinch', objective: 'Off-balance to hands, knees or hips', gameIds: [
    'standard-jj-0655-over-under-connection-to-destabilization',
    'standard-jj-0137-over-under-to-destabilization-game',
    'standard-jj-0664-over-under-connection-to-destabilization-put-down-on-hips-or-hands',
    'standard-jj-0540-all-levels-standing-mutual-underhook-connect-then-destabilize',
  ] },
]

export const reviewedWrestlingGoals = new Map(wrestlingFamilies.flatMap(({ objective, gameIds }) =>
  gameIds.map(id => [id, objective] as const),
))

export const rearWaistOffBalanceGames = new Set(wrestlingFamilies
  .filter(family => family.excludeLegFinish)
  .flatMap(family => family.gameIds),
)

const archivedListings = [
  ['standard-jj-0654-over-under-hand-fight-to-connection', 'standard-jj-0663-over-under-to-close-hand-connection'],
  ['standard-jj-0728-2v1-hand-fight-to-underhook', 'standard-jj-0093-hand-fight-to-underhook-game'],
  ['standard-jj-0622-hand-fight-with-win-conditions-underhook-or-leg-pick', 'standard-jj-0021-hand-fight-with-progression-game'],
  ['greg-bteam-stay-connected', 'standard-jj-0303-alternating-connection-points-game'],
  ['standard-jj-0823-head-or-hand-conditions-to-head-leg-connection-week-26-refresh', 'standard-jj-0829-head-hand-condition-to-connection-game'],
  ['standard-jj-0823-head-or-hand-conditions-to-head-leg-connection-week-26-refresh', 'standard-jj-0835-head-leg-connection-game-standing'],
]

function gameplay(game: Game) {
  return JSON.stringify([
    game.category, game.type, game.startingPosition, game.roundOutcome ?? '', game.constraints,
    game.players.map(player => [player.role, player.objective, player.winCondition, player.constraints]),
  ])
}

type ArchiveRules = {
  singleLegHoldRules: { id: string; rules: string }[]
  reviewedListings: { originalId: string; duplicateId: string; originalRules: string; duplicateRules: string }[]
}

let cachedArchiveRules: ArchiveRules | null = null

function getArchiveRules(): ArchiveRules {
  if (cachedArchiveRules) return cachedArchiveRules
  const seedById = new Map((gamesData as Game[]).map(normalizeLegacyGame).map(game => [game.id, game]))
  cachedArchiveRules = {
    singleLegHoldRules: singleLegHoldGameIds.flatMap(id => {
      const game = seedById.get(id)
      return game ? [{ id, rules: gameplay(game) }] : []
    }),
    reviewedListings: archivedListings.flatMap(([originalId, duplicateId]) => {
      const original = seedById.get(originalId)
      const duplicate = seedById.get(duplicateId)
      return original && duplicate ? [{
        originalId, duplicateId, originalRules: gameplay(original), duplicateRules: gameplay(duplicate),
      }] : []
    }),
  }
  return cachedArchiveRules
}

// Restore a listing when its preferred game falls outside the filters or either ruleset is edited.
export function hideArchivedWrestlingDuplicates(games: Game[], search: string): Game[] {
  const { singleLegHoldRules, reviewedListings } = getArchiveRules()
  const query = search.trim().toLowerCase()
  const matching = new Map(games.map(game => [game.id, game]))
  const matchingHolds = singleLegHoldRules.flatMap(({ id, rules }) => {
    const game = matching.get(id)
    return game && gameplay(game) === rules ? [game] : []
  })
  const preferredHold = matchingHolds.find(game => game.title.toLowerCase() === query) ?? matchingHolds[0]
  const hiddenIds = new Set<string>()
  for (const game of matchingHolds) {
    if (game !== preferredHold) hiddenIds.add(game.id)
  }
  if (!query) {
    for (const { originalId, duplicateId, originalRules, duplicateRules } of reviewedListings) {
      const original = matching.get(originalId)
      const duplicate = matching.get(duplicateId)
      if (original && duplicate && gameplay(original) === originalRules && gameplay(duplicate) === duplicateRules) {
        hiddenIds.add(duplicateId)
      }
    }
  }
  return hiddenIds.size ? games.filter(game => !hiddenIds.has(game.id)) : games
}

type WrestlingBrowseRow = { game: Game; family?: { title: string; variants: Game[] } }

export function groupWrestlingGames(games: readonly Game[], groupsFirst = false): WrestlingBrowseRow[] {
  const byId = new Map(games.map(game => [game.id, game]))
  const memberIds = new Set<string>()
  const familiesByDefault = new Map<string, NonNullable<WrestlingBrowseRow['family']>>()
  for (const { title, gameIds } of [...handLockFamilies, ...wrestlingFamilies]) {
    const matches = gameIds.flatMap(id => {
      const game = byId.get(id)
      return game?.category === 'standing' ? [game] : []
    })
    const [game, ...variants] = matches
    if (!game) continue
    matches.forEach(match => memberIds.add(match.id))
    familiesByDefault.set(game.id, { title, variants })
  }
  const rows: WrestlingBrowseRow[] = games.flatMap(game => {
    const family = familiesByDefault.get(game.id)
    if (family) return [{ game, family }]
    return memberIds.has(game.id) ? [] : [{ game }]
  })
  return groupsFirst ? rows.sort((a, b) => Number(Boolean(b.family)) - Number(Boolean(a.family))) : rows
}
