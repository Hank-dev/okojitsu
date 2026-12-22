import type { Game } from './types'

export type PrimaryPositionId = 'standing' | 'guarded' | 'pinning-finishing' | 'legs' | 'whole-space'

const POSITION_LABELS: Readonly<Record<PrimaryPositionId, string>> = {
  standing: 'Standing',
  guarded: 'Guarded',
  'pinning-finishing': 'Pinning & Finishing',
  legs: 'Legs',
  'whole-space': 'Whole Space',
}

// Games whose curated or inferred primary engagement differs from their category default.
const POSITION_OVERRIDES: Readonly<Record<string, PrimaryPositionId>> = {
  'pj-takedown-to-back-control': 'standing',
  'pj-adcc-simulation': 'whole-space',
  'pj-down-two-points': 'whole-space',
  'supine-inside-vs-entanglement': 'legs',
  'halfguard-knee-shield-entanglement': 'legs',
  'triangle-threat-lock': 'guarded',
  'triangle-full-finish': 'guarded',
  'just-stand-up-hand-denial': 'standing',
  'just-stand-up-reattack': 'standing',
  'just-stand-up-one-hand-knee': 'pinning-finishing',
  'just-stand-up-chest-no-hands': 'pinning-finishing',
  'just-stand-up-chest-free-grip': 'pinning-finishing',
  'fundamentals-whole-game': 'whole-space',
  'standard-jj-0346-playing-the-whole-space-ground-entanglement-game': 'whole-space',
  'standard-jj-0262-lockdown-feet-first-game-talia': 'whole-space',
  'standard-jj-0290-whole-game-round-open-guard-starting-position': 'whole-space',
  'standard-jj-0309-cross-leg-and-inside-position-toggle-game': 'legs',
  'standard-jj-0351-triangle-setup-game-1-lock-the-bend-guard': 'guarded',
  'standard-jj-0352-triangle-setup-game-2-fight-to-the-finish-guard': 'guarded',
  'standard-jj-0469-fleeing-game-get-out-drill': 'whole-space',
  'standard-jj-0490-phase-transition-standing-to-ground-game': 'whole-space',
  'standard-jj-0498-upper-vs-lower-body-division-game-open-hand-connections': 'whole-space',
  'standard-jj-0499-three-touch-precursor-win-condition-game': 'whole-space',
  'standard-jj-0630-full-standing-round-all-connections-open': 'whole-space',
  'standard-jj-0813-inside-position-and-cross-leg-toggling': 'legs',
  'standard-jj-0850-continuous-guard-pass-disconnected-start': 'whole-space',
  'standard-jj-0851-continuous-guard-pass-connected-start-with-constraint-adaptation': 'whole-space',
  'sjj-foundations-pt2-w3-knee-shield-lift-to-entangle': 'legs',
  'custom-3a7aa615-bcf1-440a-8399-dac230d738d8': 'standing',
  'custom-1787506789109': 'standing',
  'custom-019899fa-6a7e-4e12-9cf2-31461733faa9': 'standing',
  'custom-03a0ad4f-0503-425b-b57c-55029fbb1dcb': 'standing',
  'custom-ff40f44b-b5b3-4569-8e71-db405a0fa8cb': 'standing',
  'custom-c2871660-20c2-47b4-906b-78b0537c217a': 'standing',
  'custom-09a11a2d-bacb-45ec-930f-791ce17bbfbe': 'standing',
  'custom-484f0138-a988-4636-839f-60bf884e4e9a': 'guarded',
  'custom-74dd4889-72fe-42c1-9897-1f47a2788f53': 'guarded',
  'custom-bd8d997b-d1c0-4e6c-a4d8-0c2ee37a457a': 'guarded',
  'custom-25cc9448-f8c3-478a-adec-9e0aed8e1693': 'guarded',
  'custom-1787602769475': 'pinning-finishing',
  'custom-variation-267cef02-3878-4588-8852-42e00423847d': 'pinning-finishing',
  'custom-359df540-2449-4dfa-b691-3e62203a6e8a': 'pinning-finishing',
  'custom-8979da8d-b9cf-4642-b59b-ee45d50bf450': 'legs',
  'custom-47391664-31a1-4b13-9b5e-173098fbbdbd': 'legs',
  'custom-2857763a-9033-4a4e-a181-8feda1c9cf54': 'legs',
}

/** Lightweight engagement label lookup for views (e.g. Sessions) that should not bundle the full Game Finder. */
export function getPrimaryPositionId(game: Game): PrimaryPositionId {
  const override = POSITION_OVERRIDES[game.id]
  if (override) return override
  switch (game.category) {
    case 'standing':
      return /\b(?:open (?:standing |wrestling )?round|full standing round|full integration|adcc|simulation|full round)\b/i.test(`${game.title} ${game.startingPosition}`)
        ? 'whole-space'
        : 'standing'
    case 'guard':
    case 'guard-passing':
    case 'stand-up':
      return 'guarded'
    case 'pinning':
    case 'turtle':
    case 'back-control':
      return 'pinning-finishing'
    case 'submissions':
      return /\btriangle\b|\bclosed guard\b/i.test(`${game.title} ${game.startingPosition}`)
        ? 'guarded'
        : 'pinning-finishing'
    case 'leg-locks':
      return 'legs'
    case 'whole-space':
    default:
      return 'whole-space'
  }
}

export function getPrimaryPositionLabel(game: Game): string {
  return game.category ? POSITION_LABELS[getPrimaryPositionId(game)] : 'Other'
}
