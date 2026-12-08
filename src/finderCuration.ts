// Pure declarative curation tables for the Simplified (default) and Trimmed Advanced finders.
// No React imports. Every retirement/exclusion/alias is reversible in one line.
import type { CommonThreadId, FinderPositionId, FinderSide } from './gameFinder'
import { K_GUARD_ALIGNMENT } from './guardObjectives'

export interface CuratedAdvancedBundle {
  readonly position: FinderPositionId
  readonly side: FinderSide
  readonly problem: string
  readonly title: string
  readonly representative: string
  readonly gameIds: readonly string[]
  readonly thread: CommonThreadId
  readonly alignment?: string
}

export type SimplifiedItemSpec =
  | {
      readonly kind: 'game'
      readonly gameId: string
      /** Optional preference order (e.g., use a club custom game when present, else seed fallback). */
      readonly preferIds?: readonly string[]
      readonly concept?: string
      readonly alignment?: string
      readonly mirrored?: boolean
    }
  | {
      readonly kind: 'series'
      readonly id: string
      readonly label: string
      readonly stepIds: readonly string[]
      readonly alignment?: string
      readonly crossLink?: { readonly position: FinderPositionId; readonly label: string }
    }

export interface SimplifiedSectionSpec {
  readonly id: string
  readonly position: FinderPositionId
  readonly side: FinderSide
  readonly label: string
  readonly hint: string
  readonly items: readonly SimplifiedItemSpec[]
}

/**
 * Duplicate/overlapping session games canonicalized onto their video/seminar or primary equivalent
 * in Simplified mode. Their session usage counts roll up onto the canonical game so zero duplicates
 * appear while historical sessions remain untouched.
 */
export const SIMPLIFIED_GAME_ALIASES: Readonly<Record<string, string>> = {
  "standard-jj-0094-hand-fight-to-connection-game": "standard-jj-0729-2v1-hand-fight-to-underhook-to-close-hand-connection",
  "standard-jj-0670-single-leg-stay-connected-and-move-your-partner-continuous": "sjj-queretaro-day2-single-leg-hold-and-move",
  "standard-jj-0500-belly-up-vs-standing-continuous-inside-position-and-destabilization": "supine-competing-destabilizations",
  "standard-jj-0519-all-levels-scale-guard-both-feet-inside-most-connected": "supine-guard-to-hip-control",
  "seated-destabilising-wrestling-up": "corbe-london-wrestle-up-or-hips",
  "beginner-get-under-elbows": "bteam-get-under-elbow",
  "bteam-stay-under-elbows-submit": "10p-submitting-under-elbows",
  "standard-jj-0674-mount-stay-under-both-elbows-continuous": "pinning-holding-elbows-mount",
  "armbar-retention-holddown": "armbar-holding-breaking-position"
}

/** Games never auto-injected into Simplified even if referenced in a historical session. */
export const SIMPLIFIED_EXCLUDED_IDS: ReadonlySet<string> = new Set([
  "custom-03a0ad4f-0503-425b-b57c-55029fbb1dcb",
  "greg-hands-down-knee-touch",
  "standard-jj-0094-hand-fight-to-connection-game",
  "standard-jj-0670-single-leg-stay-connected-and-move-your-partner-continuous",
  "standard-jj-0500-belly-up-vs-standing-continuous-inside-position-and-destabilization",
  "standard-jj-0519-all-levels-scale-guard-both-feet-inside-most-connected",
  "seated-destabilising-wrestling-up",
  "beginner-get-under-elbows",
  "bteam-stay-under-elbows-submit",
  "standard-jj-0674-mount-stay-under-both-elbows-continuous",
  "armbar-retention-holddown"
])

/**
 * Protected (series/seminar/custom) duplicates kept in games.json and Series/Seminars views
 * but excluded from Advanced Finder browse lists so bundles stay crisp (2–5 distinct variants).
 */
export const ADVANCED_EXCLUDED_IDS: ReadonlySet<string> = new Set([
  "armbar-full-process-mount",
  "armbar-holding-above-shoulder",
  "armbar-holding-from-mount",
  "corbe-cebu-back-arm-trap-to-shoulders",
  "scott-get-to-back",
  "sjj-queretaro-day2-entanglement-outside-and-inside",
  "sjj-queretaro-day2-inside-entangle-both-legs",
  "sjj-queretaro-day2-standing-destabilize-then-entangle",
  "standard-jj-0002-knee-pit-touchdown-game",
  "standard-jj-0003-around-the-legs-passing-game",
  "standard-jj-0051-chest-to-back-connection-maintenance",
  "standard-jj-0057-frame-control-game-half-guard",
  "standard-jj-0058-half-guard-frame-control-with-alternation",
  "standard-jj-0233-chest-to-chest-pin-past-the-knee-line",
  "standard-jj-0234-standing-overhook-underhook-free-path-to-behind",
  "standard-jj-0235-disconnected-start-hand-fight-to-underhook",
  "standard-jj-0246-seated-shin-to-shin-guard-vs-drop-pass",
  "standard-jj-0247-supine-shin-to-shin-must-sit-up-first",
  "standard-jj-0295-double-underhook-elbow-control-hold",
  "standard-jj-0296-getting-under-elbows-from-mount",
  "standard-jj-0297-chest-to-back-anti-rotation-game",
  "standard-jj-0298-complete-the-pin-from-side",
  "standard-jj-0299-segmentation-game-clearing-hands-to-shoulders",
  "standard-jj-0300-passing-with-feet-and-knee-position",
  "standard-jj-0309-cross-leg-and-inside-position-toggle-game",
  "standard-jj-0310-inside-position-with-hip-access-win-condition",
  "standard-jj-0311-single-leg-x-to-outside-entanglement-toggle",
  "standard-jj-0312-cross-leg-inside-feet-capture-second-leg",
  "standard-jj-0313-capture-toes-in-armpit-both-sides",
  "standard-jj-0314-entangle-and-keep-partner-down",
  "standard-jj-0315-progressive-distance-leg-finish-game",
  "standard-jj-0344-front-headlock-back-to-mat-game",
  "standard-jj-0345-front-headlock-strangle-finishing-game",
  "standard-jj-0346-playing-the-whole-space-ground-entanglement-game",
  "standard-jj-0347-playing-the-whole-space-standing-leg-ride-game",
  "standard-jj-0355-head-position-and-leg-touches-four-touch-game",
  "standard-jj-0398-inside-entanglement-battle-cross-leg-inside-feet-both-legs",
  "standard-jj-0417-wrist-and-elbow-control-to-shoulder-underhook-connection-closed-guard",
  "standard-jj-0418-inside-position-and-leg-entanglement-game-standing-vs-ground",
  "standard-jj-0419-cross-hook-and-same-side-grip-entanglement-game-standing-vs-ground",
  "standard-jj-0428-frame-passing-game-with-elbow-underhook",
  "standard-jj-0429-full-guard-passing-game-merged-wrist-leg-control",
  "standard-jj-0446-hand-touch-knee-touch-collection-game",
  "standard-jj-0447-hand-touch-knee-touch-with-close-hand-connection",
  "standard-jj-0448-foot-to-foot-contact-with-overhook-underhook",
  "standard-jj-0453-head-and-arm-strangle-close-position-start",
  "standard-jj-0456-overhook-movement-and-connection-game",
  "standard-jj-0457-stick-and-pull-foot-sweep-game",
  "standard-jj-0458-in-between-or-behind-foot-sweep-game",
  "standard-jj-0459-rear-strangle-depth-control-game",
  "standard-jj-0460-build-to-rear-strangle-game",
  "standard-jj-0462-front-headlock-back-control-game",
  "standard-jj-0463-front-headlock-grip-and-hip-control-game",
  "standard-jj-0586-standard-entanglement-false-grip-hold",
  "standard-jj-0587-foot-switching-standard-to-outside-entanglement",
  "standard-jj-0588-cross-leg-orientation-with-foot-precursor",
  "standard-jj-0595-counter-game-steal-inside-to-entangle",
  "standard-jj-0596-phase-transition-counter-game-standing-to-counter",
  "standard-jj-0646-chest-to-back-retention-game",
  "standard-jj-0647-back-to-top-submission-transition-game",
  "standard-jj-0672-belly-up-open-guard-stay-connected-with-hooks-and-hands-continuous",
  "standard-jj-0673-belly-up-open-guard-stay-connected-destabilize-wrestle-up-terminal",
  "standard-jj-0794-elbow-position-hand-fighting",
  "standard-jj-0796-single-leg-maintain-and-move",
  "standard-jj-0812-top-player-foot-management-and-line-stepping",
  "standard-jj-0813-inside-position-and-cross-leg-toggling",
  "standard-jj-0814-inside-cross-leg-to-entanglement-or-top",
  "standard-jj-0829-head-hand-condition-to-connection-game",
  "standard-jj-0830-head-hand-condition-destabilization-game",
  "standard-jj-0837-unlock-breaking-position-arm-isolation-finish",
  "standard-jj-0838-closed-guard-head-cover-from-shoulder-control",
  "standard-jj-0862-front-headlock-open-hand-continuous",
  "standard-jj-0863-front-headlock-connection-points-for-strangles"
])

const kGuardEntries = ['kguard-inside-position', 'dlr-vs-standing', 'standard-jj-0486-reverse-x-hip-collection-game']

/** Consolidated Advanced Finder concept bundles across all four ecological engagements. */
export const ADVANCED_CURATED_BUNDLES: readonly CuratedAdvancedBundle[] = [
  {
    "position": "standing",
    "side": "any",
    "problem": "Win grips & inside space",
    "title": "Grip advantage & elbow-head handfighting",
    "representative": "grip-fighting-more-grips",
    "gameIds": [
      "grip-fighting-more-grips",
      "standard-jj-0621-hand-fight-inside-or-outside-with-head-continuous",
      "pj-hand-fighting-post-round",
      "standard-jj-0274-uneven-handfighting-continuous-taylor-2",
      "pj-hand-fighting-inside-position"
    ],
    "thread": "connection"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Win grips & inside space",
    "title": "Win head position",
    "representative": "standard-jj-0807-head-position-fighting-game",
    "gameIds": [
      "standard-jj-0807-head-position-fighting-game",
      "standard-jj-0377-two-rams-head-collision-game",
      "standard-jj-0349-head-position-game-1-hold-the-position",
      "standard-jj-0811-head-position-to-leg-elbow-entry-game-craig-s-variant"
    ],
    "thread": "connection"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Win grips & inside space",
    "title": "Consecutive hands-down & knee touches",
    "representative": "standard-jj-0105-consecutive-touch-hand-fight-game",
    "gameIds": [
      "standard-jj-0105-consecutive-touch-hand-fight-game",
      "standard-jj-0047-consecutive-touches-game",
      "standard-jj-0788-hand-fight-warm-up-hands-down-knee-touches-go-behinds",
      "standard-jj-0742-consecutive-touches-with-meaningful-hand-position"
    ],
    "thread": "connection"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Win grips & inside space",
    "title": "Win an underhook from open standing",
    "representative": "standard-jj-0728-2v1-hand-fight-to-underhook",
    "gameIds": [
      "standard-jj-0728-2v1-hand-fight-to-underhook",
      "standard-jj-0094-hand-fight-to-connection-game",
      "standard-jj-0227-introductory-underhook-retention-game",
      "standard-jj-0623-uneven-hand-fight-underhook-player-vs-single-leg-player"
    ],
    "thread": "connection"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Win grips & inside space",
    "title": "Switch continuously between head, waist & leg connections",
    "representative": "greg-bteam-stay-connected",
    "gameIds": [
      "greg-bteam-stay-connected",
      "greg-connection-cycling",
      "standard-jj-0185-underhook-standing-continuous-connection",
      "standard-jj-0631-advanced-player-vs-beginner-scaled-connected-game"
    ],
    "thread": "connection"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Lock hands around center mass",
    "title": "Score touches, then lock hands (or race touches vs. lock)",
    "representative": "greg-bteam-hand-fight-collect",
    "gameIds": [
      "greg-bteam-hand-fight-collect",
      "greg-hands-down-knee-touch",
      "standard-jj-0048-consecutive-touches-with-clinch-counter",
      "standard-jj-0624-collect-three-underhooks-or-behind-knee-touches-before-connecting"
    ],
    "thread": "segmentation"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Lock hands around center mass",
    "title": "Earn an underhook or elbow tie, then lock hands",
    "representative": "standard-jj-0729-2v1-hand-fight-to-underhook-to-close-hand-connection",
    "gameIds": [
      "standard-jj-0729-2v1-hand-fight-to-underhook-to-close-hand-connection",
      "standard-jj-0402-inside-outside-elbow-tie-touches-to-closed-hand-connection",
      "standard-jj-0749-underhook-to-consecutive-touches-to-closed-hand-connection",
      "standard-jj-0368-under-behind-elbow-closed-hand-connection-to-body"
    ],
    "thread": "segmentation"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Lock hands around center mass",
    "title": "Lock hands from open standing (scaling & framing)",
    "representative": "scaling-handfight",
    "gameIds": [
      "scaling-handfight",
      "scott-frame-game",
      "transcript-connection-warmup"
    ],
    "thread": "segmentation"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Lock hands around center mass",
    "title": "Lock hands from an even over-under clinch",
    "representative": "standard-jj-0663-over-under-to-close-hand-connection",
    "gameIds": [
      "standard-jj-0663-over-under-to-close-hand-connection",
      "standard-jj-0533-double-underhook-fight-from-underhook-overhook-connect-to-win",
      "scott-over-under-disconnect",
      "standard-jj-0539-all-levels-standing-mutual-underhook-even-start-connect-armpits-to-ankles"
    ],
    "thread": "segmentation"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Lock hands around center mass",
    "title": "Overhook vs. underhook — sticking, locking & three targets",
    "representative": "10p-overhook-underhook-sticking",
    "gameIds": [
      "10p-overhook-underhook-sticking",
      "carvalho-foot-contact-capacity",
      "standard-jj-0386-underhook-vs-overhook-competing-connections",
      "standard-jj-0711-underhook-connections-with-destabilization-before-hip-transition"
    ],
    "thread": "segmentation"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Lock hands around center mass",
    "title": "Foot sweeps & stick-and-pull vs. clinch lifts",
    "representative": "standard-jj-0061-foot-sweep-game",
    "gameIds": [
      "standard-jj-0061-foot-sweep-game",
      "10p-stick-and-pull",
      "carvalho-stick-pull-or-lift",
      "carvalho-inside-behind-foot-sweeps",
      "custom-3a7aa615-bcf1-440a-8399-dac230d738d8"
    ],
    "thread": "segmentation"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Destabilize to hands, knees or hips",
    "title": "Snapdown & hands-down destabilization",
    "representative": "corbe-singapore-snap-or-lift",
    "gameIds": [
      "corbe-singapore-snap-or-lift",
      "standard-jj-0656-neutral-to-connection-to-destabilization",
      "standard-jj-0479-takedown-to-ground-transition-game",
      "standard-jj-0281-wrist-elbow-head-only-hand-fight-to-hips"
    ],
    "thread": "destabilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Destabilize to hands, knees or hips",
    "title": "Off-balance from an even over-under clinch",
    "representative": "standard-jj-0664-over-under-connection-to-destabilization-put-down-on-hips-or-hands",
    "gameIds": [
      "standard-jj-0664-over-under-connection-to-destabilization-put-down-on-hips-or-hands",
      "standard-jj-0137-over-under-to-destabilization-game",
      "standard-jj-0526-underhook-vs-overhook-all-connections-to-leg-destabilize-version-2",
      "standard-jj-0534-double-underhook-fight-work-to-behind-leg-destabilize-or-head-touch-game-2"
    ],
    "thread": "destabilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Destabilize to hands, knees or hips",
    "title": "Off-balance continuously from a rear body lock",
    "representative": "standard-jj-0390-rear-body-lock-knee-block-destabilization-continuous",
    "gameIds": [
      "standard-jj-0390-rear-body-lock-knee-block-destabilization-continuous",
      "standard-jj-0627-tight-waist-stay-connected-and-use-leg-trip"
    ],
    "thread": "destabilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Destabilize to hands, knees or hips",
    "title": "Off-balance continuously while holding a single leg",
    "representative": "standard-jj-0676-single-leg-stay-connected-and-continuously-destabilize-continuous",
    "gameIds": [
      "standard-jj-0676-single-leg-stay-connected-and-continuously-destabilize-continuous",
      "standard-jj-0628-single-leg-knee-to-ankle-transition-and-foot-trip",
      "standard-jj-0331-connecting-around-knee-destabilization-and-connection-change-game"
    ],
    "thread": "destabilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Attack & finish legs",
    "title": "Hold a single leg and move your partner",
    "representative": "sjj-queretaro-day2-single-leg-hold-and-move",
    "gameIds": [
      "sjj-queretaro-day2-single-leg-hold-and-move",
      "standard-jj-0670-single-leg-stay-connected-and-move-your-partner-continuous"
    ],
    "thread": "destabilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Attack & finish legs",
    "title": "Enter a single leg from open standing or clinch",
    "representative": "standard-jj-0622-hand-fight-with-win-conditions-underhook-or-leg-pick",
    "gameIds": [
      "standard-jj-0622-hand-fight-with-win-conditions-underhook-or-leg-pick",
      "standard-jj-0795-hand-fight-to-single-leg",
      "scott-two-on-one-single",
      "standard-jj-0704-underhook-vs-overhook-to-single-leg"
    ],
    "thread": "destabilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Attack & finish legs",
    "title": "Head-on-chest position to knee touches & leg pickup",
    "representative": "standard-jj-0356-head-position-and-leg-pickup",
    "gameIds": [
      "standard-jj-0356-head-position-and-leg-pickup",
      "standard-jj-0350-head-position-game-2-head-position-with-knee-touches",
      "standard-jj-0815-head-and-hand-conditions-for-leg-pickup-connected-start"
    ],
    "thread": "destabilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Attack & finish legs",
    "title": "Head-or-hand preconditions from neutral to leg/head & takedown",
    "representative": "standard-jj-0823-head-or-hand-conditions-to-head-leg-connection-week-26-refresh",
    "gameIds": [
      "standard-jj-0823-head-or-hand-conditions-to-head-leg-connection-week-26-refresh",
      "standard-jj-0824-head-or-hand-conditions-destabilization",
      "standard-jj-0816-head-and-hand-conditions-for-leg-pickup-disconnected-start"
    ],
    "thread": "destabilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Attack & finish legs",
    "title": "Put them down from a single leg",
    "representative": "standard-jj-0671-single-leg-make-partner-fall-to-hands-or-hips-terminal",
    "gameIds": [
      "standard-jj-0671-single-leg-make-partner-fall-to-hands-or-hips-terminal",
      "sjj-queretaro-day2-single-leg-ankle-to-hips",
      "custom-1787506789109",
      "standard-jj-0858-single-leg-destabilization-two-paths",
      "standard-jj-0797-single-leg-to-takedown"
    ],
    "thread": "destabilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Attack & finish legs",
    "title": "Finish a single leg and cover the hips (or double leg)",
    "representative": "standard-jj-0677-single-leg-destabilize-and-cover-the-hips-terminal",
    "gameIds": [
      "standard-jj-0677-single-leg-destabilize-and-cover-the-hips-terminal",
      "standard-jj-0683-single-leg-slide-to-ankle-attack-second-leg-with-arms-cover-hips-terminal",
      "standard-jj-0482-double-leg-development-progression-game",
      "standard-jj-0649-playing-the-whole-space-standing-start"
    ],
    "thread": "destabilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Attack & finish legs",
    "title": "Open standing or clinch entry to full single-leg finish",
    "representative": "sjj-queretaro-day2-over-under-to-single-leg",
    "gameIds": [
      "sjj-queretaro-day2-over-under-to-single-leg",
      "standard-jj-0859-open-hand-fight-to-single-leg-destabilization",
      "standard-jj-0705-underhook-vs-overhook-full-destabilization-to-hip-coverage",
      "standard-jj-0780-hip-connection-same-win-new-start"
    ],
    "thread": "destabilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Get behind & control from behind",
    "title": "Get behind from open standing",
    "representative": "custom-019899fa-6a7e-4e12-9cf2-31461733faa9",
    "gameIds": [
      "custom-019899fa-6a7e-4e12-9cf2-31461733faa9",
      "10p-upper-vs-lower",
      "standard-jj-0229-inside-vs-outside-elbow-tie-race-to-hips",
      "custom-03a0ad4f-0503-425b-b57c-55029fbb1dcb"
    ],
    "thread": "immobilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Get behind & control from behind",
    "title": "Get behind from underhook, clinch or precondition",
    "representative": "standard-jj-0244-standing-underhook-fight-from-connected-start",
    "gameIds": [
      "standard-jj-0244-standing-underhook-fight-from-connected-start",
      "standard-jj-0245-standing-underhook-fight-from-disconnected-start",
      "standard-jj-0841-one-condition-head-leg-hips",
      "standard-jj-0842-one-condition-head-leg-hips-destabilization-knee-hip-touch"
    ],
    "thread": "immobilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Get behind & control from behind",
    "title": "Stay behind & rear hand-connection denial",
    "representative": "custom-ff40f44b-b5b3-4569-8e71-db405a0fa8cb",
    "gameIds": [
      "custom-ff40f44b-b5b3-4569-8e71-db405a0fa8cb",
      "custom-c2871660-20c2-47b4-906b-78b0537c217a",
      "just-stand-up-hand-denial",
      "just-stand-up-reattack"
    ],
    "thread": "immobilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Get behind & control from behind",
    "title": "Get behind from a leg connection or sprawl",
    "representative": "standard-jj-0228-behind-the-hips-from-leg-connection",
    "gameIds": [
      "standard-jj-0228-behind-the-hips-from-leg-connection",
      "scott-back-single-back",
      "standard-jj-0855-cross-leg-back-take-standing-offensive",
      "standard-jj-0370-single-double-leg-get-close-get-vertical-covered-situation"
    ],
    "thread": "immobilization"
  },
  {
    "position": "standing",
    "side": "any",
    "problem": "Get behind & control from behind",
    "title": "Dynamic scrambling starts & takedown-to-back finishes",
    "representative": "custom-09a11a2d-bacb-45ec-930f-791ce17bbfbe",
    "gameIds": [
      "custom-09a11a2d-bacb-45ec-930f-791ce17bbfbe",
      "standard-jj-0369-leg-shot-finishing-defender-hands-behind-back",
      "pj-takedown-to-back-control"
    ],
    "thread": "immobilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Keep connection & inside space",
    "title": "Supine guard: stay connected with hooks & hands",
    "representative": "supine-guard-retention",
    "gameIds": [
      "supine-guard-retention",
      "standard-jj-0423-guard-retention-connection-game",
      "standard-jj-0335-outside-the-legs-continuous-game"
    ],
    "thread": "connection"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Keep connection & inside space",
    "title": "Win inside space with feet & pummeling",
    "representative": "fundamentals-make-inside",
    "gameIds": [
      "fundamentals-make-inside",
      "fundamentals-inside-one-leg",
      "pj-guard-pummeling",
      "standard-jj-0426-advanced-guard-win-condition-game-back-take-double-hooks-ankles"
    ],
    "thread": "connection"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Keep connection & inside space",
    "title": "Stay seated & deny flattening",
    "representative": "corbe-london-stay-seated",
    "gameIds": [
      "corbe-london-stay-seated",
      "seated-denying-supine",
      "standard-jj-0445-butterfly-seated-warm-up-double-inside-hip-control"
    ],
    "thread": "regain-states"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Keep connection & inside space",
    "title": "Recover guard when the passer is past the legs",
    "representative": "standard-jj-0501-belly-up-vs-standing-top-player-surround-and-level-lower-game",
    "gameIds": [
      "standard-jj-0501-belly-up-vs-standing-top-player-surround-and-level-lower-game",
      "standard-jj-0585-guard-recovery-start-with-top-player-past-the-legs"
    ],
    "thread": "regain-states"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Enter an entanglement",
    "title": K_GUARD_ALIGNMENT,
    "representative": "kguard-inside-position",
    "gameIds": kGuardEntries,
    "thread": "isolation-finishing",
    "alignment": K_GUARD_ALIGNMENT
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Keep connection & inside space",
    "title": "Half guard: defend frames, sit up & reclose guard",
    "representative": "okojitsu-finding-closed-connections",
    "gameIds": [
      "okojitsu-finding-closed-connections",
      "halfguard-segmenting-to-pin",
      "standard-jj-0282-half-guard-bottom-underhook-sit-up",
      "standard-jj-0283-half-guard-chest-to-chest-no-hands-locked"
    ],
    "thread": "regain-states"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Keep connection & inside space",
    "title": "Half guard vs. kneeling & standing transitions",
    "representative": "standard-jj-0637-half-guard-vs-double-knees-down-knee-forward-wrist-elbow-head",
    "gameIds": [
      "standard-jj-0637-half-guard-vs-double-knees-down-knee-forward-wrist-elbow-head",
      "standard-jj-0638-half-guard-double-knees-to-standing-transition",
      "standard-jj-0383-half-guard-sit-up-pull-game"
    ],
    "thread": "connection"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Build height & wrestle up",
    "title": "Dogfight & grounded over-under scrambles",
    "representative": "standard-jj-0248-grounded-over-under-to-hips",
    "gameIds": [
      "standard-jj-0248-grounded-over-under-to-hips",
      "standard-jj-0249-grounded-over-under-full-sequence-to-back-or-pin",
      "standard-jj-0284-dogfight-bilateral-pass-to-shoulders-or-re-guard",
      "standard-jj-0285-dogfight-cover-the-hips"
    ],
    "thread": "destabilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Destabilize the passer",
    "title": "Supine guard: score destabilizations (terminal)",
    "representative": "supine-competing-destabilizations",
    "gameIds": [
      "supine-competing-destabilizations",
      "standard-jj-0421-post-and-hook-destabilization-game-guard-retention",
      "standard-jj-0424-guard-destabilization-game",
      "standard-jj-0425-two-leg-guard-connection-game"
    ],
    "thread": "destabilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Destabilize the passer",
    "title": "Supine guard: continuous destabilization & hold-down",
    "representative": "standard-jj-0500-belly-up-vs-standing-continuous-inside-position-and-destabilization",
    "gameIds": [
      "standard-jj-0500-belly-up-vs-standing-continuous-inside-position-and-destabilization",
      "fundamentals-destabilize-knee-line",
      "standard-jj-0504-standing-vs-belly-up-stay-connected-and-hold-down",
      "standard-jj-0384-keep-them-on-hips-or-hands-capacity-builder"
    ],
    "thread": "destabilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Destabilize the passer",
    "title": "Knee-shield half guard: destabilize to inside feet & upper body",
    "representative": "halfguard-knee-shield-destabilize",
    "gameIds": [
      "halfguard-knee-shield-destabilize",
      "halfguard-knee-shield-feet-inside",
      "corbe-london-two-on-one",
      "standard-jj-0581-half-guard-vs-double-knees-down-upper-body-shoulder-connection-focus"
    ],
    "thread": "destabilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Destabilize the passer",
    "title": "Open guard vs. kneeling passer & standing height shifts",
    "representative": "standard-jj-0580-double-knees-down-adding-standing-option-shift-focus-to-legs-when-partner-stands",
    "gameIds": [
      "standard-jj-0580-double-knees-down-adding-standing-option-shift-focus-to-legs-when-partner-stands",
      "standard-jj-0635-open-guard-vs-double-knees-down-hands-on-wrists-elbows-head",
      "standard-jj-0230-double-knees-down-vs-two-feet-inside-shoulder-connected",
      "standard-jj-0231-double-knees-down-vs-two-feet-inside-disconnected-upper-body"
    ],
    "thread": "destabilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Destabilize the passer",
    "title": "Seated & supine guard: earn offense & multi-path attacks",
    "representative": "corbe-london-hands-and-hips",
    "gameIds": [
      "corbe-london-hands-and-hips",
      "scaling-seated-vs-standing",
      "standard-jj-0236-standing-vs-seated-open-guard-connected-start",
      "standard-jj-0237-standing-vs-belly-up-open-guard-sit-up-required"
    ],
    "thread": "destabilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Destabilize the passer",
    "title": "Closed guard: break posture & force posts",
    "representative": "standard-jj-0756-closed-guard-cause-three-postings",
    "gameIds": [
      "standard-jj-0756-closed-guard-cause-three-postings",
      "standard-jj-0639-closed-guard-continuous-connections-put-hands-to-mat"
    ],
    "thread": "destabilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Attach to upper body & attack",
    "title": "Closed guard: shoulder attack or leg entry when guard opens",
    "representative": "kguard-dlr-closed-guard-together",
    "gameIds": [
      "kguard-dlr-closed-guard-together",
      "standard-jj-0366-closed-guard-head-and-arm-strangle-or-inside-leg-position",
      "standard-jj-0367-closed-guard-full-shoulder-and-hip-attachment-game",
      "standard-jj-0241-closed-guard-upper-body-attack-or-leg-connection-on-opening"
    ],
    "thread": "segmentation"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Attach to upper body & attack",
    "title": "Chain consecutive shoulder & hip attachments",
    "representative": "standard-jj-0218-seated-open-guard-shoulder-connection-chain",
    "gameIds": [
      "standard-jj-0218-seated-open-guard-shoulder-connection-chain",
      "standard-jj-0217-knee-shield-half-guard-shoulder-connection-and-switch"
    ],
    "thread": "segmentation"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Build height & wrestle up",
    "title": "Seated guard: destabilize, wrestle up or entangle",
    "representative": "seated-destabilising-wrestling-up",
    "gameIds": [
      "seated-destabilising-wrestling-up",
      "seated-wrestling-up-connection",
      "corbe-london-wrestle-up-or-hips",
      "standard-jj-0707-disconnected-seated-vs-standing-with-connection-search"
    ],
    "thread": "destabilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Build height & wrestle up",
    "title": "Supine guard: wrestle up & cover hips",
    "representative": "supine-guard-to-hip-control",
    "gameIds": [
      "supine-guard-to-hip-control",
      "standard-jj-0519-all-levels-scale-guard-both-feet-inside-most-connected",
      "standard-jj-0506-cross-leg-game-hold-down-cross-the-leg-go-get-the-hips"
    ],
    "thread": "destabilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Build height & wrestle up",
    "title": "Cross-hook & single-leg guard to hips or back",
    "representative": "standard-jj-0513-guarded-single-leg-put-down-and-cover-hips-version-2",
    "gameIds": [
      "standard-jj-0513-guarded-single-leg-put-down-and-cover-hips-version-2",
      "transcript-bottom-offensive-connection",
      "standard-jj-0856-cross-leg-back-take-guard-player-on-bottom",
      "standard-jj-0857-scaling-cross-leg-back-take"
    ],
    "thread": "destabilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Build height & wrestle up",
    "title": "Stand up free & build height from guard",
    "representative": "just-stand-up-guard-standup",
    "gameIds": [
      "just-stand-up-guard-standup",
      "corbe-london-stand-to-neutral",
      "standard-jj-0478-octopus-guard-hip-connection-game"
    ],
    "thread": "destabilization"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Attach to upper body & attack",
    "title": "Seated upper-body clinches, posting & overhook traps",
    "representative": "seated-upper-wrist-control",
    "gameIds": [
      "seated-upper-stay-connected",
      "seated-upper-clinch-back",
      "seated-upper-wrist-control",
      "seated-upper-head-arm-trap",
      "seated-upper-overhook-escape"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Attach to upper body & attack",
    "title": "Closed guard: post to underhook & switch shoulder grips",
    "representative": "standard-jj-0757-closed-guard-post-to-underhook-to-locked-hands",
    "gameIds": [
      "standard-jj-0757-closed-guard-post-to-underhook-to-locked-hands",
      "standard-jj-0758-closed-guard-shoulder-transition-progression",
      "standard-jj-0053-under-elbow-connection-game-closed-guard",
      "standard-jj-0054-guard-attack-with-leg-and-arm-options"
    ],
    "thread": "segmentation"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Attach to upper body & attack",
    "title": "Closed guard: arm drags, overhooks & head-and-arm traps",
    "representative": "standard-jj-0357-closed-guard-overhook-and-bicep-post-head-and-arm-trap",
    "gameIds": [
      "standard-jj-0357-closed-guard-overhook-and-bicep-post-head-and-arm-trap",
      "standard-jj-0358-closed-guard-disconnected-creating-overhook-and-bicep-post-from-scratch",
      "standard-jj-0860-closed-guard-drag-grip-continuous-maintenance",
      "standard-jj-0861-closed-guard-drag-grip-shoulder-capture"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Attach to upper body & attack",
    "title": "Triangle from guard: lock & finish",
    "representative": "triangle-threat-lock",
    "gameIds": [
      "triangle-threat-lock",
      "triangle-full-finish",
      "standard-jj-0351-triangle-setup-game-1-lock-the-bend-guard",
      "standard-jj-0352-triangle-setup-game-2-fight-to-the-finish-guard"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Attach to upper body & attack",
    "title": "Closed guard: shoulder cover to armlock finish",
    "representative": "standard-jj-0832-closed-guard-setup-to-unlock-breaking-position",
    "gameIds": [
      "standard-jj-0831-unlock-breaking-position-direct-finish",
      "standard-jj-0832-closed-guard-setup-to-unlock-breaking-position",
      "standard-jj-0844-cross-elbow-grip-to-shoulder-control-to-submission-threat"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "guarded",
    "side": "bottom",
    "problem": "Attach to upper body & attack",
    "title": "Ankle-grip scramble to submission (pro practice)",
    "representative": "standard-jj-0791-ground-scramble-start-on-partner-s-ankles",
    "gameIds": [
      "standard-jj-0791-ground-scramble-start-on-partner-s-ankles"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Stay on top & keep them down",
    "title": "Stay on top & keep them down",
    "representative": "ttbjj-eirik-1124-stay-on-top-keep-them-down",
    "gameIds": [
      "ttbjj-eirik-1124-stay-on-top-keep-them-down"
    ],
    "thread": "immobilization"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Clear feet & hold the knee line",
    "title": "Clear the feet & deny inside hooks",
    "representative": "beginner-feet-off",
    "gameIds": [
      "beginner-feet-off",
      "custom-484f0138-a988-4636-839f-60bf884e4e9a",
      "standard-jj-0001-feet-off-guard-passing-game",
      "standard-jj-0009-open-guard-connected-passing-game"
    ],
    "thread": "segmentation"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Clear feet & hold the knee line",
    "title": "Hold the inside & outside knee line (camping)",
    "representative": "outside-camping-knee-line",
    "gameIds": [
      "beginner-inside-position",
      "outside-camping-knee-line",
      "outside-camping-outside-knee",
      "outside-camping-line-holding"
    ],
    "thread": "segmentation"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Clear feet & hold the knee line",
    "title": "Passing touches: knee pits & both outsides",
    "representative": "standard-jj-0609-outside-touch-around-both-sides",
    "gameIds": [
      "standard-jj-0608-both-knee-pit-touches",
      "standard-jj-0609-outside-touch-around-both-sides",
      "custom-74dd4889-72fe-42c1-9897-1f47a2788f53",
      "standard-jj-0004-both-sides-passing-combination-game"
    ],
    "thread": "segmentation"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Clear feet & hold the knee line",
    "title": "Open closed guard & stand out of half guard",
    "representative": "standard-jj-0613-closed-guard-opening-hands-on-body",
    "gameIds": [
      "standard-jj-0613-closed-guard-opening-hands-on-body",
      "standard-jj-0614-closed-guard-to-both-outsides",
      "standard-jj-0615-half-guard-get-to-feet-and-reach-outside",
      "standard-jj-0616-half-guard-to-outside-with-chest-contact"
    ],
    "thread": "segmentation"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Advance past legs to hips",
    "title": "Earn the body lock with passing touches",
    "representative": "ttbjj-eirik-1124-touch-both-sides-then-connect",
    "gameIds": [
      "ttbjj-eirik-1124-touch-both-sides-then-connect",
      "standard-jj-0304-guard-passing-left-right-condition-game",
      "bteam-pass-insides",
      "standard-jj-0612-full-condition-set-both-knee-pits-both-outsides-chest-contact",
      "bteam-pass-outsides"
    ],
    "thread": "segmentation"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Advance past legs to hips",
    "title": "Under-the-legs & double-under passing",
    "representative": "double-under-behind-knees",
    "gameIds": [
      "double-under-behind-knees",
      "double-under-connecting-hands",
      "double-under-knees-from-standing",
      "standard-jj-0340-playing-the-whole-space-full-combination-game"
    ],
    "thread": "segmentation"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Advance past legs to hips",
    "title": "Cover & lock around the hips (HQ, kneeling & passed)",
    "representative": "beginner-cover-the-hips",
    "gameIds": [
      "beginner-cover-the-hips",
      "standard-jj-0361-hip-close-game-from-headquarters",
      "standard-jj-0362-hip-close-game-double-knees-down",
      "standard-jj-0363-hip-close-game-past-the-knees-facing-hips",
      "standard-jj-0641-guard-recovery-legs-passed-recover-from-side"
    ],
    "thread": "segmentation"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Advance past legs to hips",
    "title": "Standing & seated guard passing to body lock or pin",
    "representative": "seminar-denying-feet-disconnected",
    "gameIds": [
      "seminar-standing-to-locked-hands",
      "seminar-denying-feet-disconnected",
      "seminar-full-process-seated",
      "standard-jj-0243-open-guard-stack-pass-without-the-middle-defend-any-closed-connection"
    ],
    "thread": "segmentation"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Beat frames & complete the pass",
    "title": "Wrist-pin passing: clear frames, under elbows & knee cut",
    "representative": "wrist-pin-clearing-frames",
    "gameIds": [
      "wrist-pin-clearing-frames",
      "wrist-pin-under-elbows",
      "wrist-pin-clearing-knee",
      "standard-jj-0433-wrist-or-underhook-only-passing-game"
    ],
    "thread": "immobilization"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Beat frames & complete the pass",
    "title": "Half guard: beat arms, get under elbows & free the leg",
    "representative": "standard-jj-0617-side-half-guard-clear-hands-to-get-under-elbow",
    "gameIds": [
      "custom-bd8d997b-d1c0-4e6c-a4d8-0c2ee37a457a",
      "custom-25cc9448-f8c3-478a-adec-9e0aed8e1693",
      "standard-jj-0617-side-half-guard-clear-hands-to-get-under-elbow",
      "standard-jj-0618-side-half-guard-multiple-alignments-free-trapped-leg",
      "just-stand-up-quarter-guard"
    ],
    "thread": "immobilization"
  },
  {
    "position": "guarded",
    "side": "top",
    "problem": "Beat frames & complete the pass",
    "title": "Transfer from hips to shoulders & attack from chest control",
    "representative": "seminar-guard-pass-hips-shoulders",
    "gameIds": [
      "seminar-guard-pass-hips-shoulders",
      "crab-ride-hips-shoulders",
      "standard-jj-0319-hip-to-shoulder-connection-game-three-starting-positions",
      "standard-jj-0359-chest-to-chest-hips-to-shoulders-head-and-arm-attachment",
      "standard-jj-0848-phase-shifted-finish-condition-game"
    ],
    "thread": "immobilization"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Break down base & ride",
    "title": "Turtle & All-Fours: Break Hips Down to Shoulders",
    "representative": "standard-jj-0188-floor-pressure-game-hip-and-hand-connections",
    "gameIds": [
      "standard-jj-0188-floor-pressure-game-hip-and-hand-connections",
      "standard-jj-0761-pinning-front-facing-hip-to-shoulder-transition",
      "standard-jj-0232-turtle-breakdown-to-back-hip-cover",
      "standard-jj-0360-all-fours-hips-to-shoulders-head-and-arm-attachment"
    ],
    "thread": "destabilization",
    "alignment": "Turtle & Front headlock"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Break down base & ride",
    "title": "Turtle Ride, Belly-Down Breakdown & Turn-Over",
    "representative": "standard-jj-0392-rear-body-lock-grounded-turtle-continuous-control",
    "gameIds": [
      "standard-jj-0392-rear-body-lock-grounded-turtle-continuous-control",
      "standard-jj-0798-referee-position-ride-and-break-down",
      "standard-jj-0799-break-down-and-turn-to-back-touch",
      "standard-jj-0224-hip-shoulder-back-flat-pin"
    ],
    "thread": "destabilization",
    "alignment": "Turtle & Front headlock"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Break down base & ride",
    "title": "Dogfight: Grounded Over-Under to Hips & Shoulders",
    "representative": "standard-jj-0238-dogfight-grounded-overhook-underhook",
    "gameIds": [
      "standard-jj-0238-dogfight-grounded-overhook-underhook",
      "standard-jj-0239-dogfight-shoulder-connect-cover-hips"
    ],
    "thread": "destabilization",
    "alignment": "Turtle & Front headlock"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Break down base & ride",
    "title": "Front Headlock: Keep the Head & Put Hands Down",
    "representative": "front-headlock-open-hands",
    "gameIds": [
      "front-headlock-open-hands",
      "corbe-singapore-head-covered",
      "standard-jj-0120-front-headlock-hand-down-game"
    ],
    "thread": "destabilization",
    "alignment": "Turtle & Front headlock"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Break down base & ride",
    "title": "Front Headlock: Go Behind to Legs & Rear Hips",
    "representative": "standard-jj-0391-front-headlock-to-rear-hip-lock-sequential-transition-game",
    "gameIds": [
      "standard-jj-0391-front-headlock-to-rear-hip-lock-sequential-transition-game",
      "standard-jj-0393-grounded-front-headlock-to-rear-hip-control",
      "corbe-singapore-two-hip-touches"
    ],
    "thread": "destabilization",
    "alignment": "Turtle & Front headlock"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Break down base & ride",
    "title": "Front Headlock: Take the Back, Mount or Reverse Guard",
    "representative": "corbe-kaohsiung-headlock-to-reverse-guard",
    "gameIds": [
      "corbe-kaohsiung-headlock-to-reverse-guard",
      "standard-jj-0242-front-headlock-submit-back-take-or-mount",
      "standard-jj-0371-front-headlock-and-hip-attachment-break-connection-and-turn-to-face"
    ],
    "thread": "destabilization",
    "alignment": "Turtle & Front headlock"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Break down base & ride",
    "title": "Turtle & Rear Ride: Stay Behind & Take the Back",
    "representative": "custom-1787602769475",
    "gameIds": [
      "turtle-stay-behind",
      "custom-1787602769475",
      "alllevels-allfours-rear",
      "sjj-all-levels-0921-chest-to-back-before-they-stand"
    ],
    "thread": "destabilization",
    "alignment": "Turtle & Front headlock"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Break down base & ride",
    "title": "Back Takes from Hip/Arm Connections & Even Scrambles",
    "representative": "seminar-back-take-hip",
    "gameIds": [
      "seminar-back-take-hip",
      "corbe-cebu-back-figure-four-back-take",
      "corbe-cebu-back-arm-or-leg-start",
      "corbe-cebu-back-even-scramble"
    ],
    "thread": "destabilization",
    "alignment": "Chest-to-back & Back"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Complete & hold the pin",
    "title": "Hold Chest Contact & Open Pin Mobility",
    "representative": "beginner-stay-on-top-hold-down",
    "gameIds": [
      "beginner-stay-on-top-hold-down",
      "tournament-pinning",
      "tournament-pinning-submission",
      "sjj-all-levels-0921-north-south-to-mount-back-or-submit"
    ],
    "thread": "immobilization",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Complete & hold the pin",
    "title": "Get Under the Elbows",
    "representative": "bteam-get-under-elbow",
    "gameIds": [
      "beginner-get-under-elbows",
      "bteam-get-under-elbow",
      "pinning-getting-elbows-mount",
      "beginner-scalable-pinning"
    ],
    "thread": "immobilization",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Complete & hold the pin",
    "title": "Hold Double Underhooks (Keep Elbows Away)",
    "representative": "pinning-holding-elbows-mount",
    "gameIds": [
      "pinning-holding-elbows-mount",
      "standard-jj-0674-mount-stay-under-both-elbows-continuous",
      "standard-jj-0696-chest-to-chest-under-elbows-maintenance"
    ],
    "thread": "immobilization",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Complete & hold the pin",
    "title": "Complete the Pin from Side-Facing Hip Grip",
    "representative": "10p-hips-to-shoulders",
    "gameIds": [
      "10p-hips-to-shoulders",
      "seminar-segmentation-to-pin",
      "seminar-completing-full-pin-side",
      "scaling-completing-pins"
    ],
    "thread": "immobilization",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Complete & hold the pin",
    "title": "Complete the Pin from Side Control, North-South & Side-by-Side",
    "representative": "standard-jj-0537-pins-chest-to-chest-and-north-south-cover-hips-under-elbow-game-1",
    "gameIds": [
      "standard-jj-0537-pins-chest-to-chest-and-north-south-cover-hips-under-elbow-game-1",
      "standard-jj-0819-hunt-for-hips-and-shoulders-perpendicular-start",
      "standard-jj-0820-hunt-for-hips-and-shoulders-seated-side-by-side-start"
    ],
    "thread": "immobilization",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Complete & hold the pin",
    "title": "Stay Chest-to-Back Without Hooks (Anti-Rotation)",
    "representative": "pinning-stopping-rotation-back",
    "gameIds": [
      "pinning-stopping-rotation-back",
      "standard-jj-0833-chest-to-back-hip-coverage-chase",
      "standard-jj-0821-back-control-elbow-management-no-hooks",
      "standard-jj-0854-back-control-maintenance"
    ],
    "thread": "immobilization",
    "alignment": "Chest-to-back & Back"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Complete & hold the pin",
    "title": "Hold Full Back Control (Hooks & Seatbelt)",
    "representative": "standard-jj-0109-chest-to-back-control-game",
    "gameIds": [
      "standard-jj-0109-chest-to-back-control-game",
      "back-control-no-subs",
      "custom-variation-267cef02-3878-4588-8852-42e00423847d",
      "fundamentals-rear-mount"
    ],
    "thread": "immobilization",
    "alignment": "Chest-to-back & Back"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Isolate & trap limbs",
    "title": "Kimura / Figure-Four: Control, Search & Hand Separation",
    "representative": "kimura-keeping-arm-bent",
    "gameIds": [
      "kimura-keeping-arm-bent",
      "standard-jj-0098-figure-four-grip-to-finish-game",
      "standard-jj-0550-figure-four-grip-under-elbow-search-from-north-south-game-1",
      "standard-jj-0175-kimura-defense-and-escape"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Isolate & trap limbs",
    "title": "Kimura / Figure-Four: Hub to Submissions & Back",
    "representative": "kimura-attack-from-grip",
    "gameIds": [
      "kimura-attack-from-grip",
      "alllevels-arm-figure-four",
      "standard-jj-0660-figure-four-grip-to-submission-threat"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Isolate & trap limbs",
    "title": "Mount & Chest-to-Chest: Head-and-Arm Trap or Back",
    "representative": "standard-jj-0675-mount-under-elbows-to-head-and-arm-or-chest-to-back-terminal",
    "gameIds": [
      "standard-jj-0675-mount-under-elbows-to-head-and-arm-or-chest-to-back-terminal",
      "standard-jj-0454-head-and-arm-strangle-wrist-drive-from-mount",
      "standard-jj-0709-alternating-side-control-and-mount-no-grip-advantage",
      "standard-jj-0697-chest-to-chest-under-elbows-to-head-and-arm-or-back-take"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Isolate & trap limbs",
    "title": "Pin-to-Precursor Menu (Mount, Side & North-South)",
    "representative": "fundamentals-side-control",
    "gameIds": [
      "fundamentals-side-control",
      "standard-jj-0661-under-the-elbow-to-precursor-grip",
      "standard-jj-0727-double-underhooks-choice-arm-lock-head-and-arm-or-back-take",
      "standard-jj-0538-pins-side-control-and-north-south-cover-hips-under-elbow-reach-precursor-game-2"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Isolate & trap limbs",
    "title": "Non-Stereotypical Starts to Submission Precursors",
    "representative": "standard-jj-0834-non-stereotypical-starts-precursor-grip-hunt",
    "gameIds": [
      "standard-jj-0834-non-stereotypical-starts-precursor-grip-hunt",
      "standard-jj-0846-belly-down-non-stereotypical-start-first-lock-threat",
      "standard-jj-0845-side-facing-start-hips-to-shoulders-to-submission-threat"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Isolate & trap limbs",
    "title": "Armbar: Setup & Breaking-Position Hold",
    "representative": "armbar-holding-breaking-position",
    "gameIds": [
      "armbar-mount-elbow-setup",
      "armbar-holding-breaking-position",
      "armbar-retention-holddown",
      "standard-jj-0817-arm-lock-breaking-position-control-only"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Isolate & trap limbs",
    "title": "Armbar: Hand Separation & Above-Shoulder Transitions",
    "representative": "armbar-isolating-breaking",
    "gameIds": [
      "armbar-isolating-breaking",
      "armbar-isolating-above-shoulder",
      "standard-jj-0389-arm-lock-breaking-position-separate-hands-via-elbow-grip"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Isolate & trap limbs",
    "title": "Back Control: Trap an Arm & Attack from Arm Trap",
    "representative": "back-arm-trap-finish",
    "gameIds": [
      "back-arm-trap-survival",
      "back-arm-trap-finish",
      "custom-359df540-2449-4dfa-b691-3e62203a6e8a",
      "corbe-cebu-back-cross-grip-arm-trap"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-back & Back"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Transition & upgrade control",
    "title": "Transition: Back Control to Chest-to-Chest Precursors",
    "representative": "standard-jj-0110-chest-to-back-to-precursor-transitions-game",
    "gameIds": [
      "standard-jj-0110-chest-to-back-to-precursor-transitions-game",
      "standard-jj-0052-back-to-chest-control-transition-game"
    ],
    "thread": "immobilization",
    "alignment": "Chest-to-back & Back"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Finish strangles",
    "title": "Head-and-Arm Strangle & Pin-to-Submission",
    "representative": "mount-under-elbow-submission",
    "gameIds": [
      "mount-under-elbow-submission",
      "mount-no-grips-submission",
      "standard-jj-0353-head-and-arm-submission-game-1-collect-and-finish-from-pins-breaking-position",
      "standard-jj-0354-head-and-arm-submission-game-2-figure-four-grip-collect-and-finish"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Finish strangles",
    "title": "Rear Strangle: Depth Control & Lock Mechanics",
    "representative": "carvalho-rear-palm-back-control",
    "gameIds": [
      "carvalho-rear-palm-back-control",
      "carvalho-rear-touch-back-lock"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-back & Back"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Finish strangles",
    "title": "Submit from Back Control (Hooks, No-Hooks & Connected Entries)",
    "representative": "back-control-with-subs",
    "gameIds": [
      "back-control-with-subs",
      "standard-jj-0792-chest-to-back-submit-from-behind-or-defend",
      "okojitsu-submit-from-behind",
      "okojitsu-part-2-hips-to-shoulders"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-back & Back"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Finish strangles",
    "title": "Front Headlock: Strangle Grips, Leg Capture & Back to Mat",
    "representative": "front-headlock-close-hands-trap",
    "gameIds": [
      "front-headlock-close-hands-trap",
      "sjj-queretaro-day2-front-headlock-strangle-grips",
      "sjj-queretaro-day2-front-headlock-grip-and-legs",
      "corbe-singapore-triangle-or-legs"
    ],
    "thread": "isolation-finishing",
    "alignment": "Turtle & Front headlock"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Finish strangles",
    "title": "Finish the Front Headlock Strangle",
    "representative": "front-headlock-behind-elbow",
    "gameIds": [
      "front-headlock-behind-elbow",
      "front-headlock-finishing-grip",
      "corbe-singapore-strangle-scale"
    ],
    "thread": "isolation-finishing",
    "alignment": "Turtle & Front headlock"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Finish joint breaks",
    "title": "Finish the Armlock",
    "representative": "armbar-lock-finish",
    "gameIds": [
      "armbar-lock-finish",
      "standard-jj-0818-arm-lock-breaking-position-full-submission",
      "scaling-finishing",
      "standard-jj-0529-pins-armlock-breaking-position-finishing-focus"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "top",
    "problem": "Finish joint breaks",
    "title": "Submit While Staying Under an Elbow & Open Pin Finishes",
    "representative": "10p-submitting-under-elbows",
    "gameIds": [
      "10p-submitting-under-elbows",
      "bteam-stay-under-elbows-submit",
      "alllevels-side-control-hip",
      "standard-jj-0662-chest-to-chest-start-full-sequence-to-finish"
    ],
    "thread": "isolation-finishing",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "pinning-finishing",
    "side": "bottom",
    "problem": "Base up & stand up",
    "title": "Grounded Get-Ups & Base Recovery",
    "representative": "just-stand-up-chest-free-grip",
    "gameIds": [
      "just-stand-up-one-hand-knee",
      "just-stand-up-turtle-breakdown",
      "just-stand-up-chest-no-hands",
      "just-stand-up-chest-free-grip"
    ],
    "thread": "regain-states",
    "alignment": "Chest-to-chest"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Control across heights",
    "title": "Play the whole space across heights",
    "representative": "whole-space-main",
    "gameIds": [
      "whole-space-main",
      "whole-space-out-to-ankle",
      "whole-space-even-start",
      "sjj-queretaro-day2-standing-headlock-to-strangle-or-entangle",
      "standard-jj-0490-phase-transition-standing-to-ground-game",
      "corbe-kaohsiung-reverse-guard-to-pin-or-entangle"
    ],
    "thread": "destabilization"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Constrained sparring",
    "title": "Open rounds with specific win conditions",
    "representative": "sjj-all-levels-0921-round-mount-back-or-submit",
    "gameIds": [
      "sjj-all-levels-0921-round-mount-back-or-submit",
      "fundamentals-whole-game",
      "sjj-foundations-pt2-w3-regular-round-upper-sub-or-entangle",
      "standard-jj-0669-regular-round-with-win-conditions-from-training",
      "standard-jj-0372-final-round-regular-sparring-with-two-win-conditions",
      "standard-jj-0793-full-round-no-pull-without-closed-hand-connection",
      "standard-jj-0698-regular-round-with-task-focus"
    ],
    "thread": "immobilization"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Constrained sparring",
    "title": "Score, clock & rotation sparring formats",
    "representative": "sjj-all-levels-0921-score-then-finish",
    "gameIds": [
      "sjj-all-levels-0921-score-then-finish",
      "transcript-competition-score-rounds",
      "pj-down-two-points",
      "standard-jj-0467-two-in-one-out-groups-of-three",
      "standard-jj-0471-design-your-own-game-day"
    ],
    "thread": "immobilization"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Constrained sparring",
    "title": "Continuous passing, chasing & open standing",
    "representative": "standard-jj-0850-continuous-guard-pass-disconnected-start",
    "gameIds": [
      "standard-jj-0850-continuous-guard-pass-disconnected-start",
      "standard-jj-0851-continuous-guard-pass-connected-start-with-constraint-adaptation",
      "standard-jj-0469-fleeing-game-get-out-drill",
      "standard-jj-0262-lockdown-feet-first-game-talia",
      "standard-jj-0630-full-standing-round-all-connections-open",
      "standard-jj-0498-upper-vs-lower-body-division-game-open-hand-connections",
      "standard-jj-0499-three-touch-precursor-win-condition-game"
    ],
    "thread": "immobilization"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Enter an entanglement",
    "title": "Destabilize standing & enter from inside guard",
    "representative": "leglock-beginner-destabilising-entangle",
    "gameIds": [
      "leglock-beginner-destabilising-entangle",
      "supine-inside-vs-entanglement",
      "standard-jj-0594-down-first-destabilization-to-entanglement",
      "leglock-supine-entry-vs-seated",
      "standard-jj-0712-entanglement-disentangle-to-inside-position-to-re-entangle"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Enter an entanglement",
    "title": "Enter from K-guard, DLR, seated & disconnected",
    "representative": "kguard-inside-position",
    "gameIds": [
      "kguard-inside-position",
      "dlr-vs-standing",
      "standard-jj-0528-guard-single-hook-start-entangle-at-any-time-version-2",
      "standard-jj-0240-seated-vs-standing-entangle-destabilize-toe-catch-or-double-x",
      "standard-jj-0147-disconnected-leg-entanglement-game",
      "standard-jj-0486-reverse-x-hip-collection-game"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Enter an entanglement",
    "title": "Win inside position & counter-entangle",
    "representative": "custom-8979da8d-b9cf-4642-b59b-ee45d50bf450",
    "gameIds": [
      "custom-8979da8d-b9cf-4642-b59b-ee45d50bf450",
      "rob-cole-hip-control-battle",
      "rob-cole-double-scoot-entanglement",
      "standard-jj-0255-mutual-inside-position-fight-kevin",
      "standard-jj-0038-standing-grounded-phase-transition-game",
      "standard-jj-0039-grounded-entanglement-counter-game",
      "standard-jj-0040-phase-transition-counter-game"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Enter an entanglement",
    "title": "Lift knees & enter from knee shield or double knees",
    "representative": "sjj-foundations-pt2-w3-double-knees-down-lift-to-entangle",
    "gameIds": [
      "sjj-foundations-pt2-w3-double-knees-down-lift-to-entangle",
      "sjj-foundations-pt2-w3-knee-shield-lift-to-entangle",
      "halfguard-knee-shield-entanglement",
      "standard-jj-0568-knee-shield-half-guard-bottom-player-transitions-to-guard-or-entanglement",
      "standard-jj-0394-knee-shield-half-guard-closed-guard-shoulder-connection-and-entanglement-switching"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Enter an entanglement",
    "title": "Closed guard & shoulder-connection leg entries",
    "representative": "standard-jj-0420-full-closed-guard-combination-game-guard-attacks-and-leg-entanglements",
    "gameIds": [
      "standard-jj-0420-full-closed-guard-combination-game-guard-attacks-and-leg-entanglements",
      "standard-jj-0689-closed-guard-entangle-to-toe-catch-or-double-x-or-upper-body-attack-from-closed-guard",
      "standard-jj-0222-disconnected-start-shoulder-connection-to-entangle-chain",
      "standard-jj-0775-shoulder-connected-lift-knees-to-put-back-down-or-entangle",
      "standard-jj-0395-seated-open-guard-vs-double-knees-mixed-shoulder-and-entanglement-connection-game"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Enter an entanglement",
    "title": "Top-player leg entries & pass-or-entangle dilemmas",
    "representative": "standard-jj-0451-entanglement-chest-contact-game-from-open-guard",
    "gameIds": [
      "standard-jj-0451-entanglement-chest-contact-game-from-open-guard",
      "standard-jj-0452-butt-down-destabilization-with-entanglement-armpit-ankle-game",
      "standard-jj-0444-whole-space-game-leg-entry-or-guard-pass"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Keep & upgrade the entanglement",
    "title": "Hold hip attachment & false grip (grounded)",
    "representative": "custom-47391664-31a1-4b13-9b5e-173098fbbdbd",
    "gameIds": [
      "custom-47391664-31a1-4b13-9b5e-173098fbbdbd",
      "standard-jj-0031-standard-entanglement-connection-game",
      "standard-jj-0732-entanglement-with-false-grip-continuous-maintenance",
      "standard-jj-0042-bent-leg-control-maintenance-game"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Keep & upgrade the entanglement",
    "title": "Keep partner grounded across the whole space",
    "representative": "bteam-day2-keep-them-down",
    "gameIds": [
      "bteam-day2-keep-them-down",
      "standard-jj-0505-inside-entanglement-stay-attached-and-hold-down",
      "standard-jj-0495-continuous-entanglement-maintenance-game",
      "standard-jj-0399-holding-down-while-entangling-inside-position-and-ankle-control"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Keep & upgrade the entanglement",
    "title": "Switch straight, cross & outside entanglements",
    "representative": "leglock-beginner-learning-entanglements",
    "gameIds": [
      "leglock-beginner-learning-entanglements",
      "bteam-day2-entanglement-flow",
      "leglock-beginner-switching-legs",
      "standard-jj-0032-entanglement-foot-switching-game",
      "standard-jj-0033-leg-position-switching-game",
      "standard-jj-0476-entanglement-exploratory-continuous-game"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Keep & upgrade the entanglement",
    "title": "Transform entanglement to finishing-grip setup",
    "representative": "sjj-foundations-pt2-w3-standard-to-outside-false-grip",
    "gameIds": [
      "sjj-foundations-pt2-w3-standard-to-outside-false-grip",
      "standard-jj-0563-standard-entanglement-create-inside-feet-and-cross-leg-with-false-grip",
      "standard-jj-0049-outside-entanglement-transformation-game",
      "standard-jj-0549-outside-entanglement-double-false-grip-straight-to-cross"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Keep & upgrade the entanglement",
    "title": "Control the secondary leg & three-condition battles",
    "representative": "bteam-day2-three-condition",
    "gameIds": [
      "bteam-day2-three-condition",
      "standard-jj-0412-cross-leg-entanglement-three-conditions-to-win",
      "standard-jj-0733-even-position-entanglement-fight-to-cross-leg-inside-feet-and-false-grip",
      "standard-jj-0598-foot-separation-and-space-fill",
      "rob-cole-control-entanglement"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Keep & upgrade the entanglement",
    "title": "Upgrade to dominant ashi (saddle, 90/10, 50/50 & Woj)",
    "representative": "rob-cole-saddle-9010-upgrade",
    "gameIds": [
      "rob-cole-saddle-9010-upgrade",
      "rob-cole-5050-shootout",
      "rob-cole-upgrade-9010",
      "rob-cole-upgrade-race-5050",
      "woj-control-no-submit",
      "woj-one-arm-controlled"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Come up or take the back",
    "title": "Cross leg & hip control to the back",
    "representative": "alllevels-leg-entanglements",
    "gameIds": [
      "alllevels-leg-entanglements",
      "leglock-finish-or-backtake",
      "standard-jj-0485-hip-hub-back-take-game",
      "standard-jj-0492-back-take-from-cross-leg-with-split-defense",
      "standard-jj-0414-body-lock-transition-rear-hip-lock-to-shoulder-or-entanglement",
      "standard-jj-0509-full-integration-standing-round-back-take-or-inside-entanglement",
      "standard-jj-0465-ankle-grab-start"
    ],
    "thread": "immobilization"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Come up or take the back",
    "title": "Cross-leg toggling & double-seated wrestle-ups",
    "representative": "diego-pato-cross-leg-hip",
    "gameIds": [
      "diego-pato-cross-leg-hip",
      "diego-pato-cross-leg-top",
      "diego-pato-inside-vs-standing",
      "rob-cole-three-way",
      "rob-cole-get-up"
    ],
    "thread": "immobilization"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Come up or take the back",
    "title": "Guard vs standing: entangle or wrestle up to hips",
    "representative": "standard-jj-0325-wrestle-up-entanglement-from-seated-guard",
    "gameIds": [
      "standard-jj-0325-wrestle-up-entanglement-from-seated-guard",
      "standard-jj-0577-two-legs-around-one-destabilize-then-entangle-or-wrestle-up",
      "standard-jj-0507-two-win-conditions-cross-leg-to-hips-or-inside-entanglement",
      "standard-jj-0584-close-guard-full-game-with-entanglement-and-wrestle-up"
    ],
    "thread": "immobilization"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Secure a finishing grip",
    "title": "Capture toes & build the false grip",
    "representative": "standard-jj-0738-inside-entanglement-false-grip-capture-game-1",
    "gameIds": [
      "standard-jj-0738-inside-entanglement-false-grip-capture-game-1",
      "standard-jj-0739-inside-entanglement-false-grip-capture-game-2-three-conditions",
      "standard-jj-0034-inside-position-ankle-control-game",
      "standard-jj-0173-outside-ashi-exposure",
      "standard-jj-0484-leg-switch-to-toe-catch",
      "rob-cole-false-grip-hunt"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Secure a finishing grip",
    "title": "Even-start races to false grip or hip lock",
    "representative": "sjj-foundations-pt2-w3-even-hooks-race-to-outside-false-grip",
    "gameIds": [
      "sjj-foundations-pt2-w3-even-hooks-race-to-outside-false-grip",
      "standard-jj-0041-mutual-inside-position-counter-game",
      "standard-jj-0744-inside-foot-position-to-entanglement-and-toe-capture-game-1",
      "standard-jj-0413-cross-leg-entanglement-toes-capture-or-hip-lock-win"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Secure a finishing grip",
    "title": "Connect hands & chain finishing grips",
    "representative": "standard-jj-0548-inside-entanglement-false-grip-to-connected-hands",
    "gameIds": [
      "standard-jj-0548-inside-entanglement-false-grip-to-connected-hands",
      "bteam-day2-toe-capture",
      "standard-jj-0603-mock-class-game-2-feet-outside-to-hand-connection",
      "leglock-inside-heel-no-release"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Finish a leg break",
    "title": "Heel hooks & twisting leg breaks",
    "representative": "leglock-outside-heel-vs-2on1",
    "gameIds": [
      "leglock-outside-heel-vs-2on1",
      "bteam-day2-progressive-finishing",
      "sjj-foundations-pt2-w3-outside-heel-hook-breaking-pressure",
      "standard-jj-0035-inside-entanglement-breaking-pressure-game",
      "standard-jj-0036-outside-entanglement-breaking-pressure-game",
      "standard-jj-0037-double-side-breaking-combination-game",
      "standard-jj-0273-both-feet-inside-before-break-entanglement-unnamed"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "attack",
    "problem": "Finish a leg break",
    "title": "Ankle locks, kneebars & ankle-vs-heel dilemmas",
    "representative": "leglock-ankle-heel-dilemma",
    "gameIds": [
      "leglock-ankle-heel-dilemma",
      "custom-2857763a-9033-4a4e-a181-8feda1c9cf54",
      "session-inside-ankle-lock",
      "standard-jj-0045-straight-ankle-lock-development-game",
      "standard-jj-0046-heel-hook-vs-ankle-lock-dilemma-game",
      "standard-jj-0470-knee-bar-conditions-game"
    ],
    "thread": "isolation-finishing"
  },
  {
    "position": "whole-space",
    "side": "defend",
    "problem": "Escape or defend the leg",
    "title": "Hide the heel & defend straight ankle locks",
    "representative": "carvalho-heel-hip-false-grip",
    "gameIds": [
      "carvalho-heel-hip-false-grip",
      "rob-cole-saddle-heel-hide",
      "standard-jj-0174-straight-ankle-defense",
      "standard-jj-0277-50-50-hide-feet-first-meal-game-2"
    ],
    "thread": "regain-states"
  },
  {
    "position": "whole-space",
    "side": "defend",
    "problem": "Stay on top & deny entries",
    "title": "Clear standing entanglements & get back to top",
    "representative": "sjj-all-levels-0921-legs-to-mount-back-or-submit",
    "gameIds": [
      "sjj-all-levels-0921-legs-to-mount-back-or-submit",
      "standard-jj-0253-weighed-foot-standing-entanglement-kajim-s-kid",
      "standard-jj-0466-standing-in-entanglement-hierarchy",
      "okojitsu-submit-from-chest-to-back"
    ],
    "thread": "immobilization"
  }
]

/** Default Simplified playbook: one prototype per concept + intact & unified progressions + linked club custom games. */
export const SIMPLIFIED_SECTIONS: readonly SimplifiedSectionSpec[] = [
  {
    "id": "standing-handfight",
    "position": "standing",
    "side": "any",
    "label": "Handfight & grips",
    "hint": "Inside space, head position, snapdowns, two-on-ones, and consecutive touches",
    "items": [
      {
        "kind": "game",
        "gameId": "grip-fighting-more-grips",
        "concept": "Grip advantage warm-up"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0621-hand-fight-inside-or-outside-with-head-continuous",
        "concept": "Inside/outside elbow & head fight"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0807-head-position-fighting-game",
        "concept": "Pure head position"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0105-consecutive-touch-hand-fight-game",
        "concept": "Consecutive touches (pure)"
      },
      {
        "kind": "game",
        "gameId": "corbe-singapore-snap-or-lift",
        "concept": "Snapdown or two leg lifts"
      },
      {
        "kind": "series",
        "id": "standard-jj-week9-2v1-hand-fight-to-underhook-57",
        "label": "Two-on-one to underhook & hand lock",
        "stepIds": [
          "standard-jj-0728-2v1-hand-fight-to-underhook",
          "standard-jj-0729-2v1-hand-fight-to-underhook-to-close-hand-connection"
        ]
      }
    ]
  },
  {
    "id": "standing-clinch",
    "position": "standing",
    "side": "any",
    "label": "Lock hands & clinch",
    "hint": "Over-under, overhook/underhook dilemmas, foot sweeps, and touches to locked hands",
    "items": [
      {
        "kind": "game",
        "gameId": "standard-jj-0663-over-under-to-close-hand-connection",
        "concept": "Over-under to locked hands"
      },
      {
        "kind": "game",
        "gameId": "scaling-handfight",
        "concept": "Self-scaled handfight ladder"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0061-foot-sweep-game",
        "preferIds": [
          "custom-3a7aa615-bcf1-440a-8399-dac230d738d8",
          "standard-jj-0061-foot-sweep-game"
        ],
        "concept": "Foot sweeps vs. underhook lock"
      },
      {
        "kind": "series",
        "id": "10p-series",
        "label": "Overhook / underhook clinch",
        "stepIds": [
          "10p-overhook-underhook-sticking",
          "10p-stick-and-pull",
          "10p-upper-vs-lower"
        ]
      },
      {
        "kind": "game",
        "gameId": "greg-bteam-hand-fight-collect",
        "concept": "Collect touches to lock hands"
      }
    ]
  },
  {
    "id": "standing-legs",
    "position": "standing",
    "side": "any",
    "label": "Single leg & takedowns",
    "hint": "One hold-and-move single leg, entries from neutral/clinch, finishes, double leg, and connected takedowns",
    "items": [
      {
        "kind": "game",
        "gameId": "standard-jj-0622-hand-fight-with-win-conditions-underhook-or-leg-pick",
        "concept": "Open standing leg pickup"
      },
      {
        "kind": "series",
        "id": "sjj-queretaro-day2-standing",
        "label": "Single leg foundations",
        "stepIds": [
          "sjj-queretaro-day2-single-leg-hold-and-move",
          "sjj-queretaro-day2-single-leg-ankle-to-hips",
          "sjj-queretaro-day2-over-under-to-single-leg"
        ]
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0671-single-leg-make-partner-fall-to-hands-or-hips-terminal",
        "concept": "Single leg to hands or hips"
      },
      {
        "kind": "game",
        "gameId": "custom-1787506789109",
        "concept": "Head-inside single leg finish"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0677-single-leg-destabilize-and-cover-the-hips-terminal",
        "concept": "Single leg & cover the hips"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0482-double-leg-development-progression-game",
        "concept": "Single leg to double leg"
      },
      {
        "kind": "series",
        "id": "greg-connection-series",
        "label": "Connected takedowns & cycling",
        "stepIds": [
          "greg-bteam-stay-connected",
          "greg-connection-cycling",
          "custom-09a11a2d-bacb-45ec-930f-791ce17bbfbe"
        ]
      }
    ]
  },
  {
    "id": "standing-behind",
    "position": "standing",
    "side": "any",
    "label": "Get behind",
    "hint": "Getting behind from neutral, rear bodylock control, mat returns, and hand denial",
    "items": [
      {
        "kind": "series",
        "id": "club-get-behind",
        "label": "Get behind & stay behind",
        "stepIds": [
          "custom-019899fa-6a7e-4e12-9cf2-31461733faa9",
          "custom-ff40f44b-b5b3-4569-8e71-db405a0fa8cb",
          "custom-c2871660-20c2-47b4-906b-78b0537c217a"
        ]
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0390-rear-body-lock-knee-block-destabilization-continuous",
        "concept": "Rear bodylock mat returns"
      },
      {
        "kind": "series",
        "id": "just-stand-up-connect",
        "label": "Rear hand denial & re-attacks",
        "stepIds": [
          "just-stand-up-hand-denial",
          "just-stand-up-reattack"
        ]
      }
    ]
  },
  {
    "id": "guarded-bottom-connection",
    "position": "guarded",
    "side": "bottom",
    "label": "Keep connection & inside space",
    "hint": "Inside hooks, guard retention, seated handfighting, and knee-shield recovery",
    "items": [
      {
        "kind": "series",
        "id": "fundamentals-guard",
        "label": "Inside-position fundamentals",
        "alignment": "Open / Supine & Seated",
        "stepIds": [
          "fundamentals-make-inside",
          "fundamentals-inside-one-leg",
          "fundamentals-destabilize-knee-line"
        ]
      },
      {
        "kind": "series",
        "id": "supine-guard-series",
        "label": "Supine guard connections",
        "alignment": "Open / Supine & Seated",
        "stepIds": [
          "supine-guard-retention",
          "supine-competing-destabilizations",
          "supine-guard-to-hip-control"
        ],
        "crossLink": {
          "position": "whole-space",
          "label": "Step 4 continues in Whole Space & Legs"
        }
      },
      {
        "kind": "game",
        "gameId": "corbe-london-stay-seated",
        "alignment": "Open / Supine & Seated",
        "concept": "Seated guard retention"
      },
      {
        "kind": "game",
        "gameId": "okojitsu-finding-closed-connections",
        "alignment": "Half & Knee shield",
        "concept": "Knee-shield retention & recovery"
      }
    ]
  },
  {
    "id": "guarded-bottom-destabilize",
    "position": "guarded",
    "side": "bottom",
    "label": "Destabilize & wrestle up",
    "hint": "Seated guard to wrestle-ups, knee-shield off-balances, height cues, and closed-guard posts",
    "items": [
      {
        "kind": "series",
        "id": "corbe-london-guard",
        "label": "Seated guard to wrestle-up",
        "alignment": "Open / Supine & Seated",
        "stepIds": [
          "corbe-london-stay-seated",
          "corbe-london-wrestle-up-or-hips",
          "corbe-london-two-on-one",
          "corbe-london-hands-and-hips",
          "corbe-london-stand-to-neutral"
        ]
      },
      {
        "kind": "series",
        "id": "halfguard-knee-shield",
        "label": "Knee-shield half guard",
        "alignment": "Half & Knee shield",
        "stepIds": [
          "halfguard-knee-shield-destabilize",
          "halfguard-knee-shield-feet-inside"
        ],
        "crossLink": {
          "position": "whole-space",
          "label": "Step 3 continues in Whole Space & Legs"
        }
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0580-double-knees-down-adding-standing-option-shift-focus-to-legs-when-partner-stands",
        "alignment": "Open / Supine & Seated",
        "concept": "Kneeling-to-standing height shift"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0756-closed-guard-cause-three-postings",
        "alignment": "Closed guard",
        "concept": "Closed guard: force three posts"
      }
    ]
  },
  {
    "id": "guarded-bottom-upper",
    "position": "guarded",
    "side": "bottom",
    "label": "Upper-body attacks & closed guard",
    "hint": "Punishing posts with underhooks, shoulder transitions, triangles, and armlocks",
    "items": [
      {
        "kind": "series",
        "id": "standard-jj-week14full-closed-guard-post-to-underhook-to-locked-hands-59",
        "label": "Closed guard: underhook to shoulder",
        "alignment": "Closed guard",
        "stepIds": [
          "standard-jj-0757-closed-guard-post-to-underhook-to-locked-hands",
          "standard-jj-0758-closed-guard-shoulder-transition-progression"
        ]
      },
      {
        "kind": "game",
        "gameId": "kguard-dlr-closed-guard-together",
        "alignment": "Closed guard",
        "concept": "Closed guard integration (shoulders or legs)"
      },
      {
        "kind": "series",
        "id": "triangle-prog",
        "label": "Triangle setup & finish",
        "alignment": "Closed guard",
        "stepIds": [
          "triangle-threat-lock",
          "triangle-full-finish"
        ]
      },
      {
        "kind": "series",
        "id": "standard-jj-week26-unlock-breaking-position-direct-finish-68",
        "label": "Closed guard to armlock finish",
        "alignment": "Closed guard",
        "stepIds": [
          "standard-jj-0831-unlock-breaking-position-direct-finish",
          "standard-jj-0832-closed-guard-setup-to-unlock-breaking-position"
        ]
      }
    ]
  },
  {
    "id": "guarded-bottom-k-guard-dlr",
    "position": "guarded",
    "side": "bottom",
    "label": K_GUARD_ALIGNMENT,
    "hint": "Work inside position and enter leg entanglements from open guard",
    "items": kGuardEntries.map(gameId => ({ kind: 'game', gameId, alignment: K_GUARD_ALIGNMENT }))
  },
  {
    "id": "guarded-top-stay",
    "position": "guarded",
    "side": "top",
    "label": "Stay on top & keep them down",
    "hint": "Keep top balance, deny wrestle-ups and posts across open, half, and closed guard",
    "items": [
      {
        "kind": "game",
        "gameId": "ttbjj-eirik-1124-stay-on-top-keep-them-down",
        "alignment": "Open / Supine & Seated",
        "concept": "Stay on top, keep feet off"
      },
      {
        "kind": "game",
        "gameId": "corbe-london-wrestle-up-or-hips",
        "alignment": "Open / Supine & Seated",
        "mirrored": true,
        "concept": "Deny seated wrestle-up"
      },
      {
        "kind": "game",
        "gameId": "supine-guard-to-hip-control",
        "alignment": "Open / Supine & Seated",
        "mirrored": true,
        "concept": "Clear supine hooks & stop wrestle-ups"
      },
      {
        "kind": "game",
        "gameId": "halfguard-knee-shield-destabilize",
        "alignment": "Half & Knee shield",
        "mirrored": true,
        "concept": "Stay balanced vs. knee shield"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0756-closed-guard-cause-three-postings",
        "alignment": "Closed guard",
        "mirrored": true,
        "concept": "Keep posture in closed guard"
      }
    ]
  },
  {
    "id": "guarded-top-clear",
    "position": "guarded",
    "side": "top",
    "label": "Clear feet & hold the knee line",
    "hint": "Strip feet, hold inside/outside knee lines, passing touches, and open closed guard",
    "items": [
      {
        "kind": "series",
        "id": "beginner-guard-pass",
        "label": "Beginner guard pass (Feet → Inside → Hips)",
        "alignment": "Open / Supine & Seated",
        "stepIds": [
          "beginner-feet-off",
          "beginner-inside-position",
          "beginner-cover-the-hips"
        ]
      },
      {
        "kind": "series",
        "id": "club-clear-feet-touches",
        "label": "Clear the feet & outside touches",
        "alignment": "Open / Supine & Seated",
        "stepIds": [
          "custom-484f0138-a988-4636-839f-60bf884e4e9a",
          "custom-74dd4889-72fe-42c1-9897-1f47a2788f53"
        ]
      },
      {
        "kind": "series",
        "id": "outside-camping",
        "label": "Outside camping & knee line",
        "alignment": "Open / Supine & Seated",
        "stepIds": [
          "outside-camping-knee-line",
          "outside-camping-outside-knee",
          "outside-camping-line-holding"
        ]
      },
      {
        "kind": "series",
        "id": "standard-jj-greg-souders-a-constraints-led-approach-to-guard-passing-both-knee-pit-touches-49",
        "label": "Knee-pit touches to outside passing",
        "alignment": "Open / Supine & Seated",
        "stepIds": [
          "standard-jj-0608-both-knee-pit-touches",
          "standard-jj-0609-outside-touch-around-both-sides"
        ]
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0613-closed-guard-opening-hands-on-body",
        "alignment": "Closed guard",
        "concept": "Open closed guard"
      }
    ]
  },
  {
    "id": "guarded-top-finish",
    "position": "guarded",
    "side": "top",
    "label": "Advance to hips & finish the pass",
    "hint": "Touches to center lock, double-under passing, wrist-pin passing, and half-guard passing",
    "items": [
      {
        "kind": "game",
        "gameId": "ttbjj-eirik-1124-touch-both-sides-then-connect",
        "alignment": "Open / Supine & Seated",
        "concept": "Touch both sides, then connect"
      },
      {
        "kind": "series",
        "id": "double-under",
        "label": "Under the legs (Double-under)",
        "alignment": "Open / Supine & Seated",
        "stepIds": [
          "double-under-behind-knees",
          "double-under-connecting-hands",
          "double-under-knees-from-standing"
        ]
      },
      {
        "kind": "game",
        "gameId": "seminar-guard-pass-hips-shoulders",
        "alignment": "Open / Supine & Seated",
        "concept": "Hips to shoulders (scaled distance)"
      },
      {
        "kind": "series",
        "id": "wrist-pin-passing",
        "label": "Wrist-pin passing",
        "alignment": "Half & Knee shield",
        "stepIds": [
          "wrist-pin-clearing-frames",
          "wrist-pin-under-elbows",
          "wrist-pin-clearing-knee"
        ]
      },
      {
        "kind": "series",
        "id": "club-half-guard-passing",
        "label": "Half-guard passing",
        "alignment": "Half & Knee shield",
        "stepIds": [
          "custom-bd8d997b-d1c0-4e6c-a4d8-0c2ee37a457a",
          "custom-25cc9448-f8c3-478a-adec-9e0aed8e1693"
        ]
      }
    ]
  },
  {
    "id": "pinning-top-ride",
    "position": "pinning-finishing",
    "side": "top",
    "label": "Break down base & ride",
    "hint": "Turtle rides, rear bodylocks, stopping stand-ups, and taking the back from scrambles",
    "items": [
      {
        "kind": "game",
        "gameId": "standard-jj-0392-rear-body-lock-grounded-turtle-continuous-control",
        "alignment": "Turtle & Front headlock",
        "concept": "Turtle rear bodylock ride"
      },
      {
        "kind": "game",
        "gameId": "turtle-stay-behind",
        "alignment": "Turtle & Front headlock",
        "concept": "Turtle stay behind & break base"
      },
      {
        "kind": "series",
        "id": "club-turtle-to-back",
        "label": "Turtle to back take",
        "alignment": "Turtle & Front headlock",
        "stepIds": [
          "custom-1787602769475",
          "custom-variation-267cef02-3878-4588-8852-42e00423847d"
        ]
      },
      {
        "kind": "game",
        "gameId": "seminar-back-take-hip",
        "alignment": "Chest-to-back & Back",
        "concept": "Back take from hip control"
      },
      {
        "kind": "game",
        "gameId": "sjj-all-levels-0921-chest-to-back-before-they-stand",
        "alignment": "Chest-to-back & Back",
        "concept": "Chest-to-back before they stand"
      },
      {
        "kind": "series",
        "id": "corbe-cebu-back-control",
        "label": "Back takes & open scrambles",
        "alignment": "Chest-to-back & Back",
        "stepIds": [
          "corbe-cebu-back-figure-four-back-take",
          "corbe-cebu-back-arm-or-leg-start",
          "corbe-cebu-back-even-scramble"
        ]
      }
    ]
  },
  {
    "id": "pinning-top-hold",
    "position": "pinning-finishing",
    "side": "top",
    "label": "Hold & complete the pin",
    "hint": "Unified chest-to-chest elbow pinning ladder, side pin completion, and chest-to-back control",
    "items": [
      {
        "kind": "series",
        "id": "unified-elbow-pinning",
        "label": "Chest-to-chest elbow pinning",
        "alignment": "Chest-to-chest",
        "stepIds": [
          "beginner-stay-on-top-hold-down",
          "bteam-get-under-elbow",
          "10p-hips-to-shoulders",
          "10p-submitting-under-elbows",
          "beginner-scalable-pinning"
        ]
      },
      {
        "kind": "series",
        "id": "seminar-pinning-prog",
        "label": "Complete the pin from side",
        "alignment": "Chest-to-chest",
        "stepIds": [
          "seminar-segmentation-to-pin",
          "seminar-completing-full-pin-side"
        ]
      },
      {
        "kind": "game",
        "gameId": "pinning-stopping-rotation-back",
        "alignment": "Chest-to-back & Back",
        "concept": "Chest-to-back without hooks"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0109-chest-to-back-control-game",
        "alignment": "Chest-to-back & Back",
        "concept": "Hold full back control"
      }
    ]
  },
  {
    "id": "pinning-top-isolate",
    "position": "pinning-finishing",
    "side": "top",
    "label": "Isolate limbs & arm traps",
    "hint": "Kimura progression, unified mount-to-submission ladder, side-control precursors, and back transitions",
    "items": [
      {
        "kind": "series",
        "id": "kimura-prog",
        "label": "Kimura control & attack",
        "alignment": "Chest-to-chest",
        "stepIds": [
          "kimura-keeping-arm-bent",
          "kimura-attack-from-grip"
        ]
      },
      {
        "kind": "series",
        "id": "unified-mount-submission",
        "label": "Mount elbows to head-and-arm & finish",
        "alignment": "Chest-to-chest",
        "stepIds": [
          "pinning-holding-elbows-mount",
          "standard-jj-0675-mount-under-elbows-to-head-and-arm-or-chest-to-back-terminal",
          "mount-under-elbow-submission",
          "mount-no-grips-submission"
        ]
      },
      {
        "kind": "game",
        "gameId": "fundamentals-side-control",
        "alignment": "Chest-to-chest",
        "concept": "Side control precursor menu"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0110-chest-to-back-to-precursor-transitions-game",
        "alignment": "Chest-to-back & Back",
        "concept": "Back to chest-to-chest precursors"
      },
      {
        "kind": "game",
        "gameId": "custom-359df540-2449-4dfa-b691-3e62203a6e8a",
        "alignment": "Chest-to-back & Back",
        "concept": "Rear triangle arm threat"
      }
    ]
  },
  {
    "id": "pinning-top-finish",
    "position": "pinning-finishing",
    "side": "top",
    "label": "Finish strangles & breaks",
    "hint": "Front headlock progression, back control & arm-trap finishes, and unified mount-to-armbar ladder",
    "items": [
      {
        "kind": "series",
        "id": "front-headlock-prog",
        "label": "Front-headlock control & finish",
        "alignment": "Turtle & Front headlock",
        "stepIds": [
          "front-headlock-open-hands",
          "front-headlock-close-hands-trap",
          "front-headlock-behind-elbow"
        ]
      },
      {
        "kind": "series",
        "id": "back-control-prog",
        "label": "Back control & arm traps",
        "alignment": "Chest-to-back & Back",
        "stepIds": [
          "back-control-no-subs",
          "back-arm-trap-survival",
          "back-arm-trap-finish",
          "back-control-with-subs"
        ]
      },
      {
        "kind": "series",
        "id": "unified-armbar-prog",
        "label": "Mount to armbar finish",
        "alignment": "Chest-to-chest",
        "stepIds": [
          "armbar-mount-elbow-setup",
          "armbar-holding-breaking-position",
          "armbar-isolating-breaking",
          "armbar-lock-finish"
        ]
      }
    ]
  },
  {
    "id": "pinning-bottom-space",
    "position": "pinning-finishing",
    "side": "bottom",
    "label": "Create space & recover guard",
    "hint": "Get elbows back to ribs and bring legs back in front from chest-to-chest pins",
    "items": [
      {
        "kind": "game",
        "gameId": "beginner-stay-on-top-hold-down",
        "alignment": "Chest-to-chest",
        "mirrored": true,
        "concept": "Push off pin & recover guard"
      },
      {
        "kind": "game",
        "gameId": "pinning-holding-elbows-mount",
        "alignment": "Chest-to-chest",
        "mirrored": true,
        "concept": "Clear double underhooks in mount"
      }
    ]
  },
  {
    "id": "pinning-bottom-turn",
    "position": "pinning-finishing",
    "side": "bottom",
    "label": "Turn, rotate & reverse",
    "hint": "Strip chest-to-back connections to turn and face, or clear front headlock",
    "items": [
      {
        "kind": "game",
        "gameId": "pinning-stopping-rotation-back",
        "alignment": "Chest-to-back & Back",
        "mirrored": true,
        "concept": "Turn to face from chest-to-back"
      },
      {
        "kind": "game",
        "gameId": "front-headlock-open-hands",
        "alignment": "Turtle & Front headlock",
        "mirrored": true,
        "concept": "Clear front headlock & rise"
      }
    ]
  },
  {
    "id": "pinning-bottom-base",
    "position": "pinning-finishing",
    "side": "bottom",
    "label": "Base up & stand up",
    "hint": "Unified 4-step grounded get-up series plus standing up from chest-to-back",
    "items": [
      {
        "kind": "series",
        "id": "just-stand-up-getup",
        "label": "Grounded get-ups & breakdowns",
        "alignment": "Chest-to-chest",
        "stepIds": [
          "just-stand-up-one-hand-knee",
          "just-stand-up-turtle-breakdown",
          "just-stand-up-chest-no-hands",
          "just-stand-up-chest-free-grip"
        ]
      },
      {
        "kind": "game",
        "gameId": "sjj-all-levels-0921-chest-to-back-before-they-stand",
        "alignment": "Chest-to-back & Back",
        "mirrored": true,
        "concept": "Stand up from chest-to-back"
      }
    ]
  },
  {
    "id": "pinning-bottom-subs",
    "position": "pinning-finishing",
    "side": "bottom",
    "label": "Defend & escape submissions",
    "hint": "Safe defensive exposure from Kimura, armbar breaking position, and back arm traps",
    "items": [
      {
        "kind": "game",
        "gameId": "kimura-keeping-arm-bent",
        "alignment": "Chest-to-chest",
        "mirrored": true,
        "concept": "Straighten & free from Kimura"
      },
      {
        "kind": "game",
        "gameId": "armbar-holding-breaking-position",
        "alignment": "Chest-to-chest",
        "mirrored": true,
        "concept": "Escape armbar breaking position"
      },
      {
        "kind": "game",
        "gameId": "back-arm-trap-survival",
        "alignment": "Chest-to-back & Back",
        "mirrored": true,
        "concept": "Free trapped arm from back"
      }
    ]
  },
  {
    "id": "ws-open",
    "position": "whole-space",
    "side": "attack",
    "label": "Whole space & open rounds",
    "hint": "Play across standing, guard, pins, and legs plus structured open rounds",
    "items": [
      {
        "kind": "series",
        "id": "whole-space-prog",
        "label": "Playing the whole space",
        "stepIds": [
          "whole-space-main",
          "whole-space-out-to-ankle",
          "whole-space-even-start"
        ]
      },
      {
        "kind": "game",
        "gameId": "fundamentals-whole-game",
        "concept": "Fundamentals full-chain round"
      },
      {
        "kind": "game",
        "gameId": "sjj-all-levels-0921-round-mount-back-or-submit",
        "concept": "Open round: mount, back or sub"
      },
      {
        "kind": "game",
        "gameId": "sjj-all-levels-0921-score-then-finish",
        "concept": "Score, then finish cleanly"
      }
    ]
  },
  {
    "id": "ws-enter",
    "position": "whole-space",
    "side": "attack",
    "label": "Enter an entanglement",
    "hint": "Beginner leg entries, K-guard, DLR, and inside-position entries",
    "items": [
      {
        "kind": "series",
        "id": "leglock-beginner",
        "label": "Beginner leg entanglements",
        "stepIds": [
          "leglock-beginner-learning-entanglements",
          "leglock-beginner-switching-legs",
          "leglock-beginner-destabilising-entangle"
        ]
      },
      {
        "kind": "game",
        "gameId": "kguard-inside-position",
        "concept": "K-Guard inside position"
      },
      {
        "kind": "game",
        "gameId": "dlr-vs-standing",
        "concept": "De La Riva vs. standing"
      },
      {
        "kind": "game",
        "gameId": "supine-inside-vs-entanglement",
        "concept": "Supine inside position vs. entanglement"
      }
    ]
  },
  {
    "id": "ws-control",
    "position": "whole-space",
    "side": "attack",
    "label": "Control, switch & come up / back",
    "hint": "Club SLX-to-ankle ladder, B-Team progressive leg control, Diego Pato cross-leg, and back takes",
    "items": [
      {
        "kind": "series",
        "id": "club-slx-ankle-lock",
        "label": "Inside position → SLX → Ankle lock",
        "stepIds": [
          "custom-8979da8d-b9cf-4642-b59b-ee45d50bf450",
          "custom-47391664-31a1-4b13-9b5e-173098fbbdbd",
          "custom-2857763a-9033-4a4e-a181-8feda1c9cf54"
        ]
      },
      {
        "kind": "series",
        "id": "bteam-day2-progressive",
        "label": "Leg control to progressive finishing",
        "stepIds": [
          "bteam-day2-entanglement-flow",
          "bteam-day2-three-condition",
          "bteam-day2-toe-capture",
          "bteam-day2-progressive-finishing",
          "bteam-day2-keep-them-down"
        ]
      },
      {
        "kind": "series",
        "id": "diego-pato-series",
        "label": "Inside position to cross-leg control",
        "stepIds": [
          "diego-pato-inside-vs-standing",
          "diego-pato-cross-leg-top",
          "diego-pato-cross-leg-hip"
        ]
      },
      {
        "kind": "game",
        "gameId": "alllevels-leg-entanglements",
        "concept": "Breaking or taking the back"
      },
      {
        "kind": "game",
        "gameId": "leglock-finish-or-backtake",
        "concept": "Leg drag: heel hook or back"
      }
    ]
  },
  {
    "id": "ws-finish",
    "position": "whole-space",
    "side": "attack",
    "label": "Finishing grips & leg breaks",
    "hint": "Ankle-vs-heel dilemmas, false grip to connected hands, outside heel hook, and kneebar",
    "items": [
      {
        "kind": "game",
        "gameId": "leglock-ankle-heel-dilemma",
        "concept": "Ankle lock & heel hook dilemma"
      },
      {
        "kind": "game",
        "gameId": "session-inside-ankle-lock",
        "concept": "Inside position to ankle lock"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0548-inside-entanglement-false-grip-to-connected-hands",
        "concept": "False grip to connected hands"
      },
      {
        "kind": "game",
        "gameId": "leglock-outside-heel-vs-2on1",
        "concept": "Outside heel grip vs. 2-on-1"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0470-knee-bar-conditions-game",
        "concept": "Kneebar breaking conditions"
      }
    ]
  },
  {
    "id": "ws-defend-escape",
    "position": "whole-space",
    "side": "defend",
    "label": "Escape & defend legs",
    "hint": "Hide the heel, straight ankle defense, standing clearing, and 2-on-1 heel escapes",
    "items": [
      {
        "kind": "game",
        "gameId": "carvalho-heel-hip-false-grip",
        "concept": "Hide the heel vs. false grip"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0174-straight-ankle-defense",
        "concept": "Straight ankle defense"
      },
      {
        "kind": "game",
        "gameId": "standard-jj-0253-weighed-foot-standing-entanglement-kajim-s-kid",
        "concept": "Clear weighed-foot standing entry"
      },
      {
        "kind": "game",
        "gameId": "leglock-outside-heel-vs-2on1",
        "mirrored": true,
        "concept": "2-on-1 escape from outside heel grip"
      },
      {
        "kind": "game",
        "gameId": "bteam-day2-keep-them-down",
        "mirrored": true,
        "concept": "Stand up & clear entanglement"
      }
    ]
  },
  {
    "id": "ws-defend-top",
    "position": "whole-space",
    "side": "defend",
    "label": "Stay on top & deny entries",
    "hint": "Stay standing, deny double inside hooks, and convert leg starts to mount or back",
    "items": [
      {
        "kind": "game",
        "gameId": "sjj-all-levels-0921-legs-to-mount-back-or-submit",
        "concept": "Legs start: pin or take back before stand-up"
      },
      {
        "kind": "game",
        "gameId": "diego-pato-inside-vs-standing",
        "mirrored": true,
        "concept": "Keep one leg inside vs. seated"
      },
      {
        "kind": "game",
        "gameId": "leglock-beginner-destabilising-entangle",
        "mirrored": true,
        "concept": "Clear feet & deny leg entry"
      }
    ]
  }
]

export interface EcoSavantExtraSpec {
  readonly gameId: string
  /** Concrete constraint, starting position, or win-condition twist separating this game from Advanced. */
  readonly distinctConstraint: string
}

/**
 * Hand-audited distinct-constraint games restored exclusively in the Eco Savant finder depth
 * (66 from RETIRED_SEED_GAMES + 12 from ADVANCED_EXCLUDED_IDS; zero workbook clones or stubs).
 * Simplified, Advanced, Subcategories, and Series remain untouched.
 */
export const ECO_SAVANT_EXTRAS: readonly EcoSavantExtraSpec[] = [
  // ---- Standing (19) ----
  {
    gameId: 'standard-jj-0225-back-to-back-standing-game',
    distinctConstraint: 'Blind back-to-back reaction start; action fires the instant hand contact breaks.',
  },
  {
    gameId: 'standard-jj-0790-scrambling-hand-behind-back-shoot-complete-action',
    distinctConstraint: 'Hand-behind-back shot scramble adding leg-entanglement guard recovery to defender counters.',
  },
  {
    gameId: 'standard-jj-0511-single-leg-sprawl-recovery-get-behind-or-flee',
    distinctConstraint: 'Grounded sprawl start attached to a leg; chase the second leg to hips vs. free and go behind.',
  },
  {
    gameId: 'standard-jj-0481-body-lock-counter-to-grounded-attachment',
    distinctConstraint: 'Rear body-lock counter: defender wins by breaking the lock and dropping into inside position or leg entanglement.',
  },
  {
    gameId: 'standard-jj-0774-inside-outside-elbow-hand-fight-to-closed-hand-connection-to-hip-behind',
    distinctConstraint: 'Strict inside/outside elbow zone lock (no crossing zones) through to behind + double-foot lift or hands to mat.',
  },
  {
    gameId: 'standard-jj-0397-standing-three-consecutive-touch-sets-vs-closed-hand-connection-race',
    distinctConstraint: 'Asymmetric 3-set touch race vs. lock player banned from counting over-under (must be double-unders, chest-to-back, or leg).',
  },
  {
    gameId: 'standard-jj-0748-underhook-required-consecutive-touches',
    distinctConstraint: 'Must earn and hold an underhook first, then score two consecutive touches alternating targets with the same hand.',
  },
  {
    gameId: 'standard-jj-0364-equal-battle-head-and-arm-inside-position-standing-clinch',
    distinctConstraint: 'Asymmetric head/arm inside clinch: disadvantaged player is locked out of leg attacks until regaining head-on-chest + inside arm.',
  },
  {
    gameId: 'standard-jj-0365-disconnected-start-head-and-arm-to-leg-engagement',
    distinctConstraint: 'Disconnected race requiring head glued under chin + inside arm before any leg attack; losing contact resets the gate.',
  },
  {
    gameId: 'standard-jj-0710-underhook-to-head-waist-or-leg-with-hip-centric-win',
    distinctConstraint: 'Waist connection auto-wins, while head or leg connections must still convert to the waist before defender frees them.',
  },
  {
    gameId: 'standard-jj-0629-multi-connection-switching-head-to-leg-to-waist-with-hands-down-requirement',
    distinctConstraint: 'Front-headlock start forcing mandatory grip switches (head → leg/waist) after every hands-to-mat touch.',
  },
  {
    gameId: 'standard-jj-0767-hip-connection-knee-block-and-hand-touch-or-lift',
    distinctConstraint: 'Rear waist lock requiring continuous alternation between front-side knee-block hands-down and lifting both feet.',
  },
  {
    gameId: 'standard-jj-0480-single-leg-counter-game',
    distinctConstraint: 'Standing single-leg counter: defender wins by breaking hands and dropping directly to inside position or leg entanglement.',
  },
  {
    gameId: 'standard-jj-0474-overhook-vs-underhook-counterplay-game',
    distinctConstraint: 'Overhooker counters with foot-to-foot trips or head capture vs. underhooker hunting closed-hand takedowns.',
  },
  {
    gameId: 'standard-jj-0406-standing-open-hand-fight-to-any-grip-position-two-touches-close',
    distinctConstraint: 'Self-tracked 3-stage sequence: earn elbow/underhook grip → 2 touches from that grip → any closed-hand lock.',
  },
  {
    gameId: 'standard-jj-0517-all-levels-scale-standing-ankle-connection-to-hips',
    distinctConstraint: 'Ankle-held start: destabilize and cover hips using any secondary-leg interaction (hands, legs, or combo).',
  },
  {
    gameId: 'standard-jj-0234-standing-overhook-underhook-free-path-to-behind',
    distinctConstraint: 'Overhook/underhook clinch with a live role-reversal trigger whenever the overhooker hunts and steals an underhook.',
  },
  {
    gameId: 'standard-jj-0235-disconnected-start-hand-fight-to-underhook',
    distinctConstraint: 'Anti-overhook constraint: if opponent gets an underhook first, do not settle for an overhook—keep hunting your own.',
  },
  {
    gameId: 'greg-closed-hands-snapdown',
    distinctConstraint: 'Dual-choice dilemma: win by either 3 touches OR any closed-hand lock (no prerequisite touches required).',
  },

  // ---- Guarded (22) ----
  {
    gameId: 'standard-jj-0376-guard-overhook-game',
    distinctConstraint: 'Side-lying overhook guard start; maintain side orientation and overhook against flattening passes.',
  },
  {
    gameId: 'standard-jj-0416-all-levels-scaling-stand-up-and-disconnect-game-beginner-entry',
    distinctConstraint: 'Pure stand-up and full-disconnect scaling game from grounded vs. standing or kneeling.',
  },
  {
    gameId: 'standard-jj-0381-guard-passing-line-holding-game',
    distinctConstraint: 'No line-skipping: passer must establish feet → knees sequentially before closing hands around hips.',
  },
  {
    gameId: 'standard-jj-0496-knee-pressure-and-wrist-control-game',
    distinctConstraint: 'Top must keep one knee inside partner’s knees continuously while driving wrists to hips; bottom wins only by double inside hooks.',
  },
  {
    gameId: 'standard-jj-0497-half-guard-hip-lock-and-elbow-advancement-game',
    distinctConstraint: 'Half guard with top’s hands already locked on hips and bottom framing hand-to-head; played butterfly-hook in and out.',
  },
  {
    gameId: 'standard-jj-0415-guard-passing-move-in-and-out-of-legs-three-touches',
    distinctConstraint: 'Passer must alternate stepping inside and outside the legs left-and-right for 3 knee-pit or body touches.',
  },
  {
    gameId: 'standard-jj-0321-george-s-open-guard-assessment-game-phase-1-free-connection',
    distinctConstraint: 'Diagnostic 3-checkpoint passing assessment (knee pit + both outside shins in any order) vs. free guard connection.',
  },
  {
    gameId: 'standard-jj-0322-george-s-open-guard-assessment-game-phase-2-connected-start',
    distinctConstraint: 'One-ankle guard restriction (second hand cannot grab the other ankle) against the 3-checkpoint passing test.',
  },
  {
    gameId: 'standard-jj-0324-george-s-open-guard-game-phase-4-single-leg-to-double-leg-transition',
    distinctConstraint: 'Cross-hook + outside-hook single-leg start upgrading to second inside foot and both ankles against 3-checkpoint passing.',
  },
  {
    gameId: 'standard-jj-0770-guarded-continuity-from-any-half-guard-to-multiple-attachment-switches',
    distinctConstraint: 'Must chain shoulder→shoulder, entanglement→entanglement, or shoulder→entanglement when passer stands.',
  },
  {
    gameId: 'standard-jj-0852-hip-to-shoulder-connection-to-submission-waist-grip-start',
    distinctConstraint: 'Alternating front/rear waist lock starts with bottom’s arms fully extended framing; top must release hips to hunt shoulders.',
  },
  {
    gameId: 'standard-jj-0432-leg-entanglement-wrist-control-passing-game',
    distinctConstraint: 'Both-hands wrist pin pass using legs only (cannot release wrist; free arm allowed for underhook only, no locked hands).',
  },
  {
    gameId: 'standard-jj-0146-half-guard-standing-pass-game',
    distinctConstraint: 'Reverse De La Riva / standing half-guard start with cross-ankle grip; outside/drop pass vs. double-inside or stand-up.',
  },
  {
    gameId: 'standard-jj-0578-double-knees-down-start-shoulder-connected-switch-connection-with-posting',
    distinctConstraint: 'Double-knees-down start from single underhook; force posting to cycle single arm → head-and-arm → double unders.',
  },
  {
    gameId: 'standard-jj-0199-half-guard-with-cross-hook',
    distinctConstraint: 'Cross-hook vs. standing with explicit rear-facing inside-hooks + hands-to-mat alternate win condition.',
  },
  {
    gameId: 'standard-jj-0450-open-guard-sweep-get-up-get-behind-game-single-hook-start',
    distinctConstraint: 'Single-hook start offering three explicit guard exits: stand & back-to-mat, behind w/ double hooks + ankles, or wrestle-up.',
  },
  {
    gameId: 'standard-jj-0246-seated-shin-to-shin-guard-vs-drop-pass',
    distinctConstraint: 'Seated shin-to-shin + knee grip vs. drop-to-knees pass (closed guard excluded) or outside shin pass.',
  },
  {
    gameId: 'standard-jj-0247-supine-shin-to-shin-must-sit-up-first',
    distinctConstraint: 'Supine shin-to-shin start where bottom is gated by sitting up first before any sweep, entry, or shoulder win unlocks.',
  },
  {
    gameId: 'standard-jj-0521-all-levels-scale-guard-seated-and-disconnected-start',
    distinctConstraint: 'Double-seated disconnected start: make initial grip → drop belly-up to destabilize → wrestle up to hips.',
  },
  {
    gameId: 'standard-jj-0443-standing-behind-ankles-to-hip-shoulder-connection',
    distinctConstraint: 'Passer starts standing behind supine partner’s ankles and must thread behind knee pits first; bottom cannot stand.',
  },
  {
    gameId: 'standard-jj-0417-wrist-and-elbow-control-to-shoulder-underhook-connection-closed-guard',
    distinctConstraint: 'Bottom opens closed guard voluntarily while top stays seated upright with hands on body; strip hands to mat to connect.',
  },
  {
    gameId: 'standard-jj-0058-half-guard-frame-control-with-alternation',
    distinctConstraint: 'Half-guard wrist-pin pass forcing left/right pinned-wrist alternation every turn while hunting under an elbow.',
  },

  // ---- Pinning & Finishing (22) ----
  {
    gameId: 'standard-jj-0853-first-to-chest-to-back-find-maintain-and-submit',
    distinctConstraint: 'Neutral seated elbow-to-elbow start; first to chest-to-back becomes attacker, and live sub threats override losing contact.',
  },
  {
    gameId: 'standard-jj-0226-front-headlock-hands-to-floor',
    distinctConstraint: 'Pure posture battle: front headlock drives palms to mat vs. defender keeping elbows inside and hips loaded upright.',
  },
  {
    gameId: 'standard-jj-0573-front-headlock-to-hip-access-cover-head-and-keep-hands-down',
    distinctConstraint: 'Front headlock keeping hands down → behind elbows to hips → shoulders, vs. 4 explicit bottom guard-recovery wins.',
  },
  {
    gameId: 'standard-jj-0772-pinning-front-headlock-to-hip-connection-on-the-ground',
    distinctConstraint: 'Front headlock to waist/knee-block breakdown vs. bottom winning by hitting quad-pod and lifting both hands off the mat.',
  },
  {
    gameId: 'standard-jj-0768-front-headlock-to-hip-connection-continuous-chain',
    distinctConstraint: 'Sequential chain: front headlock → hand to mat → hips → score both a hands-down touch and a double-foot lift.',
  },
  {
    gameId: 'standard-jj-0280-alternating-ankle-front-headlock-to-hips',
    distinctConstraint: 'Alternates ankle foot-to-foot and front-headlock rounds, leaving the initial grip for hips once partner hits the mat.',
  },
  {
    gameId: 'standard-jj-0215-rear-hip-connection-keep-belly-down-turtle',
    distinctConstraint: 'Turtle rear-waist ride keeping partner belly-down with knee/foot blocks vs. bottom rising to quad-pod (knees & elbows off mat).',
  },
  {
    gameId: 'standard-jj-0822-hip-facing-elbow-capture-and-finish',
    distinctConstraint: 'Hip-facing single-arm Kimura capture with legs over head; defender must both free the elbow AND turn to face.',
  },
  {
    gameId: 'standard-jj-0328-armlock-breaking-position-hold-down-and-hand-separation-game',
    distinctConstraint: 'No submissions allowed: pure armbar-position hold-down keeping hands separated while simultaneously covering hips.',
  },
  {
    gameId: 'standard-jj-0404-back-control-arm-trapping-with-hooks-in-rear-strangle-race',
    distinctConstraint: 'Cross-grip back race (arm trap vs. RNC setup) where attacker stays live as long as under at least one elbow.',
  },
  {
    gameId: 'standard-jj-0405-back-control-rear-strangle-with-hooks-no-starting-hooks',
    distinctConstraint: 'Chest-to-back with no starting hooks (knees on either side): race to either lock RNC or insert both hooks.',
  },
  {
    gameId: 'standard-jj-0753-back-control-arm-trap-to-rear-strangle-or-chest-to-chest-precursors',
    distinctConstraint: 'Back arm-trap to RNC with live pivot to top chest-to-chest armbar, figure-four, or head-and-arm if defender hits their back.',
  },
  {
    gameId: 'standard-jj-0646-chest-to-back-retention-game',
    distinctConstraint: 'Pure back retention (no chasing submissions); even escaping into a submission threat wins for the defender.',
  },
  {
    gameId: 'standard-jj-0734-figure-four-grip-maintenance-from-north-south',
    distinctConstraint: 'Pure continuous north-south figure-four maintenance (no attacker win) vs. bottom getting both elbows back to ribs.',
  },
  {
    gameId: 'standard-jj-0553-figure-four-and-precursors-full-search-from-hip-position',
    distinctConstraint: 'Facing hips under one elbow with defender’s hand hidden on top’s back; hunt any of 4 submission precursors.',
  },
  {
    gameId: 'standard-jj-0741-figure-four-as-hub-transitions-to-precursor-positions',
    distinctConstraint: 'Explicit 5-way Kimura hub: palm to mat, knuckles behind back, armbar, head-and-arm, or chest-to-back.',
  },
  {
    gameId: 'standard-jj-0726-arm-lock-and-head-and-arm-alternating-choice',
    distinctConstraint: 'Alternates armbar breaking position and mounted cross-face/underhooks each round; players choose starting order.',
  },
  {
    gameId: 'standard-jj-0530-pins-head-and-arm-strangle-position-finishing-focus',
    distinctConstraint: 'Side start under one elbow (arm not yet trapped); connect arm to head, trap between head and hands, and finish from anywhere.',
  },
  {
    gameId: 'standard-jj-0515-mount-wrist-pin-to-head-arm-trap',
    distinctConstraint: 'Mount wrist-pin cue: pin wrist to mat, collect the pinned wrist with your head, then convert to head-and-arm or chest-to-back.',
  },
  {
    gameId: 'standard-jj-0502-pinning-scenario-shoulder-access-and-hip-cover-game',
    distinctConstraint: 'Double-knees-down with one arm on hips vs. side-lying hand-to-head frames; win only by simultaneous shoulder lock + hip cover.',
  },
  {
    gameId: 'standard-jj-0863-front-headlock-connection-points-for-strangles',
    distinctConstraint: 'Pre-condition keeps defender on hands and elbows first, then front- or behind-shoulder strangle grip + leg/waist wrap (no finish).',
  },
  {
    gameId: 'standard-jj-0295-double-underhook-elbow-control-hold',
    distinctConstraint: 'Pure continuous 4-condition pin: hips covered + shoulders covered + chest-to-chest + both arms under elbows simultaneously.',
  },

  // ---- Whole Space & Legs (15) ----
  {
    gameId: 'sjj-queretaro-day2-inside-entangle-both-legs',
    distinctConstraint: 'Beginner leg-switching game: entangle one leg, stay attached, and switch to entangle the other leg vs. stealing inside position.',
  },
  {
    gameId: 'sjj-queretaro-day2-entanglement-outside-and-inside',
    distinctConstraint: 'Beginner foot-position toggle: from standard entanglement, hold both outside-hip and cross-leg-inside in either order.',
  },
  {
    gameId: 'standard-jj-0438-entanglement-leg-switch-with-false-grip',
    distinctConstraint: 'Open-hands-only side-to-side leg switching, recapturing a one-hand false grip each side (no standing, rotating, or locking hands).',
  },
  {
    gameId: 'standard-jj-0588-cross-leg-orientation-with-foot-precursor',
    distinctConstraint: 'Must move both feet outside or inside as a precursor, cross leg for false grip, then reverse all the way back to start.',
  },
  {
    gameId: 'standard-jj-0535-entanglement-series-mixed-outside-inside-progression',
    distinctConstraint: 'Strict ordered progression (mixed → outside → inside) crossing leg at each stage; defender wins by retaking inside position, not fleeing.',
  },
  {
    gameId: 'standard-jj-0434-heel-hook-breaking-pressure-game-combined-entanglements',
    distinctConstraint: 'Alternates standard and inside entanglement rounds; defender starts holding attacker’s far wrist to cap breaking pressure.',
  },
  {
    gameId: 'standard-jj-0387-entanglement-introduction-extract-vs-re-entangle',
    distinctConstraint: 'Starts entangled: attacker deliberately disentangles → regains double inside feet → re-entangles vs. shin-contact pass.',
  },
  {
    gameId: 'standard-jj-0388-entanglement-with-destabilization-disentangle-put-down-re-entangle',
    distinctConstraint: 'Adds mandatory put-down between disentangle and re-entangle; if knocked down, defender must pass AND stand back up.',
  },
  {
    gameId: 'standard-jj-0508-back-position-hips-to-shoulders-hold-down-with-entanglement-option',
    distinctConstraint: 'Rear hip lock on partner’s side: cover hips with legs in any shape OR toggle directly into double-leg inside entanglement.',
  },
  {
    gameId: 'standard-jj-0382-leg-entanglement-positional-navigation-game',
    distinctConstraint: 'Submission-free leg-entanglement wrestling: win only by coming up on top to hips or getting behind to hips.',
  },
  {
    gameId: 'standard-jj-0589-inside-position-with-both-ankles-steal-inside',
    distinctConstraint: 'From double inside feet + both ankles, must score false grip on the straight side AND then on the cross side.',
  },
  {
    gameId: 'standard-jj-0606-mock-class-game-5-destabilization-to-entanglement-with-standing',
    distinctConstraint: 'Standing defender is barred from dropping knees or going chest-to-chest vs. bottom knocking down → entangling → false grip.',
  },
  {
    gameId: 'standard-jj-0206-false-grip-heel-hook-maintenance',
    distinctConstraint: 'Continuous open-hand false-grip maintenance (cannot lock hands) with defender limited to straight extraction (no standing/rolling).',
  },
  {
    gameId: 'standard-jj-0290-whole-game-round-open-guard-starting-position',
    distinctConstraint: 'Whole-game open-guard round explicitly following the sequential task chain: feet line → knee line → chest-to-chest → chest-to-back → sub.',
  },
  {
    gameId: 'standard-jj-0207-cross-leg-to-inside-entanglement-battle',
    distinctConstraint: 'Even 1-hook start where bottom must hit double inside + both ankles + cross-leg + false grip without ever connecting hands.',
  },
]

export const ECO_SAVANT_EXTRA_BY_ID: ReadonlyMap<string, EcoSavantExtraSpec> = new Map(
  ECO_SAVANT_EXTRAS.map(entry => [entry.gameId, entry]),
)

export const ECO_SAVANT_EXTRA_IDS: ReadonlySet<string> = new Set(ECO_SAVANT_EXTRA_BY_ID.keys())
