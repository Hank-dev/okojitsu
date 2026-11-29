import type { Game } from './types'

export const handLockFamilies = [
  { title: 'Score touches and lock hands', gameIds: [
    'standard-jj-0342-snapdown-to-closed-hand-connection-game',
    'standard-jj-0447-hand-touch-knee-touch-with-close-hand-connection',
    'greg-closed-hands-snapdown',
    'standard-jj-0168-hand-fight-standing-touch-collection',
    'standard-jj-0554-hand-fight-three-touches-or-locked-hands-live-class-game-1',
    'standard-jj-0546-hand-fight-with-dual-win-conditions-week-11-game-1',
    'standard-jj-0555-hand-fight-three-touches-or-destabilizing-locked-hands-live-class-game-2',
    'greg-bteam-hand-fight-collect',
    'standard-jj-0302-standing-hand-fight-collect-three-touches',
    'standard-jj-0624-collect-three-underhooks-or-behind-knee-touches-before-connecting',
    'standard-jj-0023-hand-fight-with-precondition-game',
    'greg-hands-down-knee-touch',
  ] },
  { title: 'Earn a grip, score two touches, then lock', gameIds: [
    'standard-jj-0407-standing-open-grip-fight-to-two-touches-closed-hand-connection-set-win',
    'standard-jj-0406-standing-open-hand-fight-to-any-grip-position-two-touches-close',
    'standard-jj-0743-consecutive-touch-to-closed-hand-connection',
    'standard-jj-0402-inside-outside-elbow-tie-touches-to-closed-hand-connection',
    'standard-jj-0762-inside-outside-elbow-hand-fight-touches-and-closed-hand-connection',
    'standard-jj-0113-underhook-to-consecutive-touches-to-close-hands-game',
    'standard-jj-0190-underhook-touches-with-lock-hands',
    'standard-jj-0749-underhook-to-consecutive-touches-to-closed-hand-connection',
    'standard-jj-0755-underhook-to-consecutive-touches-to-body-lock-connection',
    'standard-jj-0737-hand-fight-to-closed-hand-connection-via-underhook',
  ] },
  { title: 'Race touches against a lock', gameIds: [
    'standard-jj-0561-consecutive-touches-vs-close-hand-connection-asymmetric-roles',
    'standard-jj-0106-role-based-consecutive-touch-vs-close-hand-game',
    'standard-jj-0397-standing-three-consecutive-touch-sets-vs-closed-hand-connection-race',
    'standard-jj-0048-consecutive-touches-with-clinch-counter',
    'standard-jj-0643-consecutive-touches-vs-closed-hand-connection',
  ] },
  { title: 'Lock hands from open standing', gameIds: [
    'scaling-handfight',
    'scott-frame-game',
    'transcript-connection-warmup',
  ] },
  { title: 'Earn an underhook or elbow tie, then lock', gameIds: [
    'standard-jj-0100-standing-hand-fight-to-close-hand-connection',
    'standard-jj-0729-2v1-hand-fight-to-underhook-to-close-hand-connection',
    'standard-jj-0368-under-behind-elbow-closed-hand-connection-to-body',
  ] },
  { title: 'Lock hands from an even clinch', gameIds: [
    'standard-jj-0654-over-under-hand-fight-to-connection',
    'standard-jj-0663-over-under-to-close-hand-connection',
    'standard-jj-0136-over-under-close-hand-connection-game',
    'standard-jj-0539-all-levels-standing-mutual-underhook-even-start-connect-armpits-to-ankles',
    'standard-jj-0176-standing-hand-connection-game',
    'standard-jj-0533-double-underhook-fight-from-underhook-overhook-connect-to-win',
    'standard-jj-0167-underhook-with-body-lock-connection',
  ] },
  { title: 'Lock hands from a fixed underhook', gameIds: [
    'standard-jj-0024-overhook-underhook-starting-position-game',
    'standard-jj-0625-overhook-vs-underhook-connected-position-game',
    '10p-overhook-underhook-sticking',
    'standard-jj-0316-overhook-underhook-continuous-connection-game-phase-1',
    'carvalho-foot-contact-capacity',
    'standard-jj-0456-overhook-movement-and-connection-game',
  ] },
  { title: 'Race a foot sweep against a lock', gameIds: [
    'custom-3a7aa615-bcf1-440a-8399-dac230d738d8',
    'standard-jj-0061-foot-sweep-game',
    'standard-jj-0343-foot-sweep-exposure-game-overhook-underhook',
    'standard-jj-0448-foot-to-foot-contact-with-overhook-underhook',
  ] },
  { title: 'Race a foot sweep against a lift or go-behind', gameIds: [
    'carvalho-stick-pull-or-lift',
    'standard-jj-0062-foot-sweep-with-stick-and-pull',
    'carvalho-inside-behind-foot-sweeps',
    'standard-jj-0458-in-between-or-behind-foot-sweep-game',
  ] },
  { title: 'Find a head, waist, or leg connection from an underhook', gameIds: [
    'standard-jj-0385-underhook-overhook-three-target-connection-hunt',
    'standard-jj-0202-underhook-overhook-position-game',
    'standard-jj-0716-underhook-vs-overhook-to-leg-waist-or-head-connection',
    'standard-jj-0386-underhook-vs-overhook-competing-connections',
  ] },
  { title: 'Finish a takedown or leg lift against head capture', gameIds: [
    '10p-stick-and-pull',
    'standard-jj-0474-overhook-vs-underhook-counterplay-game',
    'standard-jj-0317-overhook-underhook-game-with-win-conditions-phase-2',
    'standard-jj-0525-underhook-vs-overhook-closed-hand-connection-to-leg-version-1',
    'standard-jj-0722-underhook-with-all-connections-directed-to-the-leg',
    'standard-jj-0717-underhook-connections-with-required-destabilization-component',
  ] },
  { title: 'Get behind and lock hands', gameIds: [
    'standard-jj-0789-standing-fight-to-closed-hand-connection-and-get-behind',
    'standard-jj-0128-hand-fight-to-go-behind-game',
    'standard-jj-0455-general-close-hand-connection-to-back-take',
    'custom-019899fa-6a7e-4e12-9cf2-31461733faa9',
    'standard-jj-0234-standing-overhook-underhook-free-path-to-behind',
    'standard-jj-0244-standing-underhook-fight-from-connected-start',
  ] },
  { title: 'Turn an underhook into a hip connection', gameIds: [
    'standard-jj-0710-underhook-to-head-waist-or-leg-with-hip-centric-win',
    'standard-jj-0711-underhook-connections-with-destabilization-before-hip-transition',
    'standard-jj-0083-destabilization-with-knee-blocking-game',
  ] },
]

const reviewedMoves = [
  { objectives: ['Get to a leg','Fight for grips and inside position'], gameIds: [
    'standard-jj-0622-hand-fight-with-win-conditions-underhook-or-leg-pick',
    'standard-jj-0021-hand-fight-with-progression-game',
    'standard-jj-0022-uneven-hand-fight-game-upper-vs-lower',
    'standard-jj-0623-uneven-hand-fight-underhook-player-vs-single-leg-player',
  ] },
  { objectives: ['Get behind or control from behind','Off-balance to hands, knees or hips'], gameIds: [
    'standard-jj-0235-disconnected-start-hand-fight-to-underhook',
    'standard-jj-0245-standing-underhook-fight-from-disconnected-start',
    'standard-jj-0229-inside-vs-outside-elbow-tie-race-to-hips',
    'standard-jj-0220-hand-fight-inside-outside-to-connection-and-behind',
    'standard-jj-0774-inside-outside-elbow-hand-fight-to-closed-hand-connection-to-hip-behind',
    'standard-jj-0026-waist-control-leg-stuffing-game',
    'standard-jj-0627-tight-waist-stay-connected-and-use-leg-trip',
  ] },
  { objectives: ['Finish a leg attack'], gameIds: [
    'standard-jj-0699-single-leg-takedown-with-hip-cover',
    'standard-jj-0070-single-leg-with-hip-coverage-game',
    'standard-jj-0510-single-leg-connection-destabilize-to-hips-hands-standing',
    'standard-jj-0516-all-levels-scale-standing-knee-connection-to-hips',
    'standard-jj-0705-underhook-vs-overhook-full-destabilization-to-hip-coverage',
    'standard-jj-0369-leg-shot-finishing-defender-hands-behind-back',
    'standard-jj-0370-single-double-leg-get-close-get-vertical-covered-situation',
    'standard-jj-0411-playing-the-whole-space-standing-start-ankle-grip-to-three-wins',
  ] },
  { objectives: ['Off-balance to hands, knees or hips'], gameIds: [
    'standard-jj-0664-over-under-connection-to-destabilization-put-down-on-hips-or-hands',
  ] },
]

export const handLockObjectiveMoves = new Map(reviewedMoves.flatMap(({ objectives, gameIds }) =>
  gameIds.map(id => [id, objectives] as const),
))

export function hasUnfinishedHandLockRules(game: Game): boolean {
  return game.id === 'custom-03a0ad4f-0503-425b-b57c-55029fbb1dcb' && game.players[1]?.winCondition.trim() === 'adfasf'
}
