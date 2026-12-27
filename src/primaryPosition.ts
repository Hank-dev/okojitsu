import { getPickedPlace, type FinderPlace } from './finderPlace'
import type { Game } from './types'

export type PrimaryPositionId = 'standing' | 'guarded' | 'pinning-finishing' | 'legs' | 'whole-space'

const POSITION_LABELS: Readonly<Record<PrimaryPositionId, string>> = {
  standing: 'Standing',
  guarded: 'Guarded',
  'pinning-finishing': 'Pinning',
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
  'standard-jj-0290-whole-game-round-open-guard-starting-position': 'whole-space',
  'standard-jj-0309-cross-leg-and-inside-position-toggle-game': 'legs',
  'standard-jj-0351-triangle-setup-game-1-lock-the-bend-guard': 'guarded',
  'standard-jj-0352-triangle-setup-game-2-fight-to-the-finish-guard': 'guarded',
  'standard-jj-0490-phase-transition-standing-to-ground-game': 'whole-space',
  'standard-jj-0498-upper-vs-lower-body-division-game-open-hand-connections': 'standing',
  'standard-jj-0499-three-touch-precursor-win-condition-game': 'standing',
  'standard-jj-0630-full-standing-round-all-connections-open': 'standing',
  'standard-jj-0813-inside-position-and-cross-leg-toggling': 'legs',
  'sjj-foundations-pt2-w3-knee-shield-lift-to-entangle': 'legs',
  'crab-ride-hips-shoulders': 'pinning-finishing',
  'diego-pato-inside-vs-standing': 'guarded',
  'standard-jj-0222-disconnected-start-shoulder-connection-to-entangle-chain': 'guarded',
  'standard-jj-0248-grounded-over-under-to-hips': 'pinning-finishing',
  'standard-jj-0249-grounded-over-under-full-sequence-to-back-or-pin': 'pinning-finishing',
  'standard-jj-0284-dogfight-bilateral-pass-to-shoulders-or-re-guard': 'guarded',
  'standard-jj-0285-dogfight-cover-the-hips': 'guarded',
  'standard-jj-0325-wrestle-up-entanglement-from-seated-guard': 'guarded',
  'standard-jj-0340-playing-the-whole-space-full-combination-game': 'legs',
  'standard-jj-0359-chest-to-chest-hips-to-shoulders-head-and-arm-attachment': 'guarded',
  'standard-jj-0394-knee-shield-half-guard-closed-guard-shoulder-connection-and-entanglement-switching': 'guarded',
  'standard-jj-0395-seated-open-guard-vs-double-knees-mixed-shoulder-and-entanglement-connection-game': 'guarded',
  'standard-jj-0420-full-closed-guard-combination-game-guard-attacks-and-leg-entanglements': 'guarded',
  'standard-jj-0479-takedown-to-ground-transition-game': 'whole-space',
  'standard-jj-0507-two-win-conditions-cross-leg-to-hips-or-inside-entanglement': 'guarded',
  'standard-jj-0509-full-integration-standing-round-back-take-or-inside-entanglement': 'whole-space',
  'standard-jj-0568-knee-shield-half-guard-bottom-player-transitions-to-guard-or-entanglement': 'guarded',
  'standard-jj-0577-two-legs-around-one-destabilize-then-entangle-or-wrestle-up': 'guarded',
  'standard-jj-0584-close-guard-full-game-with-entanglement-and-wrestle-up': 'guarded',
  'standard-jj-0649-playing-the-whole-space-standing-start': 'whole-space',
  'standard-jj-0689-closed-guard-entangle-to-toe-catch-or-double-x-or-upper-body-attack-from-closed-guard': 'guarded',
  'standard-jj-0775-shoulder-connected-lift-knees-to-put-back-down-or-entangle': 'guarded',
  'standard-jj-0791-ground-scramble-start-on-partner-s-ankles': 'whole-space',
  'standard-jj-0848-phase-shifted-finish-condition-game': 'guarded',
  'standard-jj-0852-hip-to-shoulder-connection-to-submission-waist-grip-start': 'guarded',
  'standard-jj-0147-disconnected-leg-entanglement-game': 'guarded',
  'standard-jj-0391-front-headlock-to-rear-hip-lock-sequential-transition-game': 'standing',
  'standard-jj-0414-body-lock-transition-rear-hip-lock-to-shoulder-or-entanglement': 'pinning-finishing',
  'standard-jj-0817-arm-lock-breaking-position-control-only': 'guarded',
  'standard-jj-0818-arm-lock-breaking-position-full-submission': 'guarded',
  'standard-jj-0226-front-headlock-hands-to-floor': 'standing',
  'standard-jj-0280-alternating-ankle-front-headlock-to-hips': 'standing',
  'standard-jj-0508-back-position-hips-to-shoulders-hold-down-with-entanglement-option': 'pinning-finishing',
  'standard-jj-0768-front-headlock-to-hip-connection-continuous-chain': 'standing',
  'standard-jj-0090-cross-hook-inside-position-game': 'legs',
  'standard-jj-0091-inside-position-with-both-feet-game': 'legs',
  'standard-jj-0251-continuous-inside-and-cross-leg-toggle-bottom-player': 'legs',
  'standard-jj-0532-freestyle-regular-round-with-guard-passing-task-focus': 'whole-space',
  'standard-jj-0545-regular-round-with-win-condition-bridges-head-and-arm-or-inside-entanglement': 'whole-space',
  'standard-jj-0648-playing-the-whole-space-ground-start': 'whole-space',
  'standard-jj-0650-playing-the-whole-space-even-start': 'whole-space',
  'standard-jj-0800-continuous-connected-game-front-headlock-example': 'standing',
  'standard-jj-0843-merged-arm-lock-head-arm-strangle-from-shoulder-trap': 'pinning-finishing',
  'standard-jj-0847-continuous-guard-pass-no-pause-reset': 'whole-space',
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
export function getPrimaryPositionId(game: Game, seriesPlace?: FinderPlace): PrimaryPositionId {
  const override = (getPickedPlace(game) ?? seriesPlace)?.position ?? POSITION_OVERRIDES[game.id]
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

/** `seriesPlace`: where the game's series was moved to, if it was. */
export function getPrimaryPositionLabel(game: Game, seriesPlace?: FinderPlace): string {
  return game.category || seriesPlace || getPickedPlace(game) ? POSITION_LABELS[getPrimaryPositionId(game, seriesPlace)] : 'Other'
}
