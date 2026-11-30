// Reviewed finder placements for categories that have no objective taxonomy of their own
// (turtle, back control, submissions, whole space, stand-up). Each family holds one game
// played under small constraint changes. Reviewed from start position and win conditions.
// Layout: position › side › problem › family › game ids.
export const FINDER_GROUPS = {
  standing: {
    any: {
      'Get behind or control from behind': {
        'Take them down and land behind': ['pj-takedown-to-back-control'],
      },
      'Keep or break a connection': {
        'Deny the lock from behind, re-attack on the break': ['just-stand-up-hand-denial', 'just-stand-up-reattack'],
        'Stay connected from any standing grip': ['standard-jj-0800-continuous-connected-game-front-headlock-example'],
      },
    },
  },
  'open-guard': {
    bottom: {
      'Wrestle up or come on top': {
        'Stand up from open guard': [
          'standard-jj-0416-all-levels-scaling-stand-up-and-disconnect-game-beginner-entry',
          'corbe-london-stand-to-neutral',
          'just-stand-up-guard-standup',
          'standard-jj-0450-open-guard-sweep-get-up-get-behind-game-single-hook-start',
        ],
      },
    },
  },
  'closed-guard': {
    bottom: {
      'Trap an arm or attack a submission': {
        'Triangle from arm-in, arm-out': [
          'standard-jj-0435-triangle-choke-emergence-game',
          'triangle-threat-lock',
          'triangle-full-finish',
          'standard-jj-0351-triangle-setup-game-1-lock-the-bend-guard',
          'standard-jj-0352-triangle-setup-game-2-fight-to-the-finish-guard',
        ],
      },
    },
  },
  'half-guard': {
    top: {
      'Open guard or free a trapped leg': {
        'Free the knee from quarter guard and pin': ['just-stand-up-quarter-guard'],
      },
    },
  },
  pins: {
    top: {
      'Build or hold a submission setup': {
        'Hold the armlock breaking position': [
          'armbar-holding-breaking-position',
          'armbar-isolating-breaking',
          'armbar-retention-holddown',
          'standard-jj-0086-arm-lock-breaking-position-game',
          'standard-jj-0208-arm-lock-breaking-position-hold',
          'standard-jj-0389-arm-lock-breaking-position-separate-hands-via-elbow-grip',
          'standard-jj-0817-arm-lock-breaking-position-control-only',
          'standard-jj-0720-arm-lock-breaking-position-starting-setup-hold-down-and-head-cover',
          'standard-jj-0328-armlock-breaking-position-hold-down-and-hand-separation-game',
          'armbar-holding-above-shoulder',
          'armbar-isolating-above-shoulder',
        ],
        'From mount: armlock, head-and-arm or back': [
          'armbar-holding-from-mount',
          'armbar-mount-elbow-setup',
          'standard-jj-0715-mounted-position-double-underhooks-to-arm-lock-breaking-position',
          'standard-jj-0721-mounted-double-underhooks-to-arm-lock-breaking-or-back-take',
          'standard-jj-0727-double-underhooks-choice-arm-lock-head-and-arm-or-back-take',
          'standard-jj-0726-arm-lock-and-head-and-arm-alternating-choice',
        ],
        'Figure-four grip': [
          'kimura-keeping-arm-bent',
          'kimura-attack-from-grip',
          'alllevels-arm-figure-four',
          'standard-jj-0292-arm-breaking-and-back-taking-from-figure-four-grip-all-levels',
          'standard-jj-0175-kimura-defense-and-escape',
        ],
      },
      'Finish a submission': {
        'Finish the armlock': [
          'armbar-lock-finish',
          'armbar-full-process-mount',
          'scaling-finishing',
          'standard-jj-0818-arm-lock-breaking-position-full-submission',
          'standard-jj-0825-arm-lock-breaking-position-full-submission-week-26-revisit',
          'standard-jj-0529-pins-armlock-breaking-position-finishing-focus',
          'standard-jj-0714-s-mount-arm-lock-breaking-position-to-separation',
          'standard-jj-0785-pinning-arm-lock-breaking-position-or-head-and-arm-strangle-start-under-elbow',
          'standard-jj-0843-merged-arm-lock-head-arm-strangle-from-shoulder-trap',
        ],
      },
    },
    bottom: {
      'Get up from under a pin': {
        'Stand up from chest-to-chest': ['just-stand-up-chest-no-hands', 'just-stand-up-chest-free-grip'],
      },
    },
  },
  turtle: {
    top: {
      'Break down the turtle': {
        'Ride and stop the stand-up': [
          'just-stand-up-turtle-breakdown',
          'standard-jj-0798-referee-position-ride-and-break-down',
          'standard-jj-0215-rear-hip-connection-keep-belly-down-turtle',
          'standard-jj-0392-rear-body-lock-grounded-turtle-continuous-control',
          'standard-jj-0771-pinning-continuous-hip-and-shoulder-connection-from-all-fours',
        ],
        'Bring hips down and connect to shoulders': [
          'standard-jj-0765-pinning-all-fours-hip-and-shoulder-breakdown',
          'standard-jj-0760-pinning-break-down-from-all-fours-to-hip-and-shoulder-connection',
          'standard-jj-0409-hip-control-all-fours-breakdown-to-shoulder-connection',
          'standard-jj-0223-hip-shoulder-connection-hip-cover-pin',
          'standard-jj-0232-turtle-breakdown-to-back-hip-cover',
          'standard-jj-0294-rear-hip-control-and-base-removal-all-fours-game-all-levels',
          'standard-jj-0360-all-fours-hips-to-shoulders-head-and-arm-attachment',
          'standard-jj-0239-dogfight-shoulder-connect-cover-hips',
        ],
        'Turn their back to the mat': [
          'standard-jj-0126-back-control-turn-over-game',
          'standard-jj-0224-hip-shoulder-back-flat-pin',
        ],
      },
      'Take the back from turtle': {
        'Stay behind and take the back': [
          'turtle-stay-behind',
          'custom-1787602769475',
          'alllevels-allfours-rear',
          'corbe-cebu-back-figure-four-back-take',
        ],
      },
      'Control the head (front headlock)': {
        'Keep the head and put the hands down': [
          'front-headlock-open-hands',
          'standard-jj-0120-front-headlock-hand-down-game',
          'standard-jj-0226-front-headlock-hands-to-floor',
          'standard-jj-0626-front-headlock-keep-head-captured-and-hands-down',
          'standard-jj-0862-front-headlock-open-hand-continuous',
          'standard-jj-0025-front-headlock-control-game',
          'standard-jj-0149-front-headlock-position-game',
          'standard-jj-0806-front-headlock-destabilization-game',
          'corbe-singapore-head-covered',
        ],
      },
      'Go behind from the front headlock': {
        'Go behind to the hips': [
          'standard-jj-0187-front-headlock-to-hip-control',
          'standard-jj-0463-front-headlock-grip-and-hip-control-game',
          'standard-jj-0393-grounded-front-headlock-to-rear-hip-control',
          'standard-jj-0391-front-headlock-to-rear-hip-lock-sequential-transition-game',
          'standard-jj-0570-front-headlock-hands-down-then-go-to-legs-or-hips',
          'standard-jj-0573-front-headlock-to-hip-access-cover-head-and-keep-hands-down',
          'standard-jj-0768-front-headlock-to-hip-connection-continuous-chain',
          'standard-jj-0772-pinning-front-headlock-to-hip-connection-on-the-ground',
          'standard-jj-0781-front-headlock-path-to-leg-and-hip-connection',
          'standard-jj-0121-front-headlock-to-leg-or-hip-switch-game',
          'standard-jj-0280-alternating-ankle-front-headlock-to-hips',
          'standard-jj-0371-front-headlock-and-hip-attachment-break-connection-and-turn-to-face',
          'corbe-singapore-two-hip-touches',
        ],
        'Go behind and take the back or mount': [
          'standard-jj-0214-front-headlock-to-rear-standing',
          'standard-jj-0216-grounded-front-headlock-to-rear-keep-flat',
          'standard-jj-0462-front-headlock-back-control-game',
          'standard-jj-0574-front-headlock-to-hip-access-with-leg-coverage-rear-mount-or-mount',
          'corbe-kaohsiung-headlock-to-reverse-guard',
        ],
      },
      'Finish from the front headlock': {
        'Put their back on the mat': [
          'front-headlock-back-to-mat',
          'front-headlock-close-hands-trap',
          'standard-jj-0344-front-headlock-back-to-mat-game',
          'standard-jj-0242-front-headlock-submit-back-take-or-mount',
          'standard-jj-0690-front-headlock-submit-take-the-back-or-mount-maximize-leg-involvement',
        ],
        'Finish the front headlock strangle': [
          'front-headlock-finishing-grip',
          'front-headlock-behind-elbow',
          'standard-jj-0345-front-headlock-strangle-finishing-game',
          'standard-jj-0863-front-headlock-connection-points-for-strangles',
          'corbe-singapore-strangle-scale',
          'corbe-singapore-triangle-or-legs',
        ],
      },
    },
    bottom: {
      'Stand up from the turtle': {
        'Get up from hands and knees': ['just-stand-up-one-hand-knee'],
      },
    },
  },
  back: {
    attack: {
      'Take the back': {
        'Take the back from a hip or arm connection': [
          'seminar-back-take-hip',
          'corbe-cebu-back-arm-or-leg-start',
          'standard-jj-0822-hip-facing-elbow-capture-and-finish',
        ],
        'Race to chest-to-back': [
          'standard-jj-0849-chest-to-back-find-and-maintain-to-finish',
          'standard-jj-0853-first-to-chest-to-back-find-maintain-and-submit',
          'corbe-cebu-back-even-scramble',
        ],
        'Keep them down, then take the back or submit': [
          'sjj-all-levels-0921-chest-to-back-before-they-stand',
        ],
        'Finish the back take from a seatbelt': [
          'custom-variation-267cef02-3878-4588-8852-42e00423847d',
          'standard-jj-0475-cops-and-robbers-back-position-kids-game',
        ],
      },
      'Keep the back': {
        'Stay chest-to-back with hooks in': [
          'standard-jj-0051-chest-to-back-connection-maintenance',
          'standard-jj-0109-chest-to-back-control-game',
          'standard-jj-0564-back-take-maintain-chest-to-back-contact',
          'standard-jj-0646-chest-to-back-retention-game',
          'back-control-no-subs',
          'fundamentals-rear-mount',
          'standard-jj-0854-back-control-maintenance',
        ],
        'Stay behind without hooks': [
          'pinning-stopping-rotation-back',
          'standard-jj-0297-chest-to-back-anti-rotation-game',
          'standard-jj-0326-back-control-stability-game-no-both-hooks',
          'standard-jj-0821-back-control-elbow-management-no-hooks',
          'standard-jj-0827-chest-to-back-position-maintenance',
          'standard-jj-0833-chest-to-back-hip-coverage-chase',
          'standard-jj-0839-chest-to-back-chase-hip-coverage',
        ],
      },
      'Trap an arm': {
        'Trap an arm with the legs': [
          'standard-jj-0193-back-control-arm-trapping-setup',
          'standard-jj-0184-back-control-with-multiple-arm-escape-options',
          'standard-jj-0194-back-control-trap-and-transition',
          'standard-jj-0404-back-control-arm-trapping-with-hooks-in-rear-strangle-race',
          'corbe-cebu-back-cross-grip-arm-trap',
          'standard-jj-0753-back-control-arm-trap-to-rear-strangle-or-chest-to-chest-precursors',
        ],
        'Finish from a trapped arm': [
          'back-arm-trap-survival',
          'back-arm-trap-finish',
          'corbe-cebu-back-arm-trap-to-shoulders',
          'standard-jj-0179-rear-naked-choke-from-back-control',
          'custom-359df540-2449-4dfa-b691-3e62203a6e8a',
        ],
      },
      'Finish the rear strangle': {
        'Keep the strangle arm on the back': [
          'standard-jj-0459-rear-strangle-depth-control-game',
          'carvalho-rear-palm-back-control',
          'standard-jj-0436-strangle-arm-maintenance-game',
          'standard-jj-0746-rear-strangle-entry-from-chest-to-back-game-1',
          'carvalho-rear-touch-back-lock',
          'standard-jj-0400-chest-to-back-maintenance-rear-strangle-setup',
        ],
        'Lock and finish the strangle': [
          'standard-jj-0461-rear-strangle-full-mechanics-game',
          'standard-jj-0405-back-control-rear-strangle-with-hooks-no-starting-hooks',
          'back-control-with-subs',
          'standard-jj-0131-chest-to-back-no-hooks-game',
          'standard-jj-0792-chest-to-back-submit-from-behind-or-defend',
          'okojitsu-submit-from-behind',
          'okojitsu-part-2-hips-to-shoulders',
        ],
      },
      'Move from the back to a pin or armlock': {
        'Back to chest-to-chest precursors': [
          'standard-jj-0052-back-to-chest-control-transition-game',
          'standard-jj-0110-chest-to-back-to-precursor-transitions-game',
          'standard-jj-0401-chest-to-back-with-multiple-precursor-win-conditions',
          'standard-jj-0747-chest-to-back-with-full-precursor-menu-game-2',
          'standard-jj-0647-back-to-top-submission-transition-game',
        ],
      },
    },
  },
  open: {
    any: {
      'Navigate the whole space': {
        'Play the whole space': [
          'whole-space-main',
          'whole-space-out-to-ankle',
          'whole-space-even-start',
          'corbe-kaohsiung-reverse-guard-to-pin-or-entangle',
        ],
      },
      'Reach mount, back mount or a submission': {
        'Cover the hips to mount or take the back': [
          'sjj-all-levels-0921-round-mount-back-or-submit',
        ],
      },
      'Spar with a task focus': {
        'Full rounds with win conditions from class': [
          'fundamentals-whole-game',
          'standard-jj-0372-final-round-regular-sparring-with-two-win-conditions',
          'standard-jj-0669-regular-round-with-win-conditions-from-training',
          'standard-jj-0698-regular-round-with-task-focus',
          'standard-jj-0703-regular-round-with-task-focus-integration',
          'standard-jj-0793-full-round-no-pull-without-closed-hand-connection',
          'transcript-competition-score-rounds',
          'sjj-all-levels-0921-score-then-finish',
          'sjj-foundations-pt2-w3-regular-round-upper-sub-or-entangle',
        ],
        'Rotation and student-designed rounds': [
          'standard-jj-0467-two-in-one-out-groups-of-three',
          'standard-jj-0471-design-your-own-game-day',
        ],
      },
    },
  },
} as const satisfies Record<string, Record<string, Record<string, Record<string, readonly string[]>>>>
