// Each game is grouped by the guard player’s main task. The values list the reviewed starts.
export const GUARD_GROUPS = {
  "Keep guard under pressure": {
    "Stay seated and deny flattening": {
      'seated-handfight': ['seatedFree'],
      'corbe-london-stay-seated': ['seatedFree'],
      'standard-jj-0445-butterfly-seated-warm-up-double-inside-hip-control': ['butterfly'],
    },
    "Stay upright or stand free": {
      'seated-denying-supine': ['seatedFree'],
    },
    "Keep hooks and hands connected": {
      'supine-guard-retention': ['supineInside'],
      'corbe-cebu-youth-guard-stay-connected': ['singleLeg'],
      'seated-upper-stay-connected': ['supineFree', 'seatedFree', 'mixed'],
      'standard-jj-0066-open-guard-ankle-connection-game': ['supineInside'],
      'standard-jj-0155-belly-up-open-guard-connection-game': ['supineInside'],
      'standard-jj-0321-george-s-open-guard-assessment-game-phase-1-free-connection': ['supineFree'],
      'standard-jj-0322-george-s-open-guard-assessment-game-phase-2-connected-start': ['supineInside'],
      'standard-jj-0423-guard-retention-connection-game': ['supineInside'],
      'standard-jj-0449-open-guard-connectivity-feet-connected-ankles-and-knees': ['supineInside'],
      'standard-jj-0672-belly-up-open-guard-stay-connected-with-hooks-and-hands-continuous': ['supineInside'],
      'standard-jj-0804-introductory-guard-connection-game': ['supineFree'],
    },
    "Keep frames or stay on your side": {
      'standard-jj-0057-frame-control-game-half-guard': ['half'],
      'standard-jj-0376-guard-overhook-game': ['armGrip'],
      'standard-jj-0427-frame-survival-game-half-guard': ['half'],
    },
    "Keep the feet in the way": {
      'standard-jj-0335-outside-the-legs-continuous-game': ['supineFree', 'seatedFree'],
      'standard-jj-0493-kids-dirty-feet-dragon-tag-game': ['supineFree'],
    },
  },
  "Recover or switch guard": {
    "Get the legs back in front": {
      'standard-jj-0134-leg-outside-position-game': ['supineFree'],
      'standard-jj-0285-dogfight-cover-the-hips': ['groundClinch'],
      'standard-jj-0501-belly-up-vs-standing-top-player-surround-and-level-lower-game': ['supineFree', 'pastLegs'],
      'standard-jj-0585-guard-recovery-start-with-top-player-past-the-legs': ['pastLegs'],
    },
    "Get feet inside or sit up": {
      'standard-jj-0014-half-guard-hand-fighting-game': ['half'],
      'standard-jj-0058-half-guard-frame-control-with-alternation': ['half'],
      'standard-jj-0261-half-guard-destabilization-recovery-taylor': ['half'],
      'standard-jj-0282-half-guard-bottom-underhook-sit-up': ['half', 'pastLegs'],
      'standard-jj-0383-half-guard-sit-up-pull-game': ['kneeShield'],
      'standard-jj-0637-half-guard-vs-double-knees-down-knee-forward-wrist-elbow-head': ['half'],
    },
    "Reclose guard or find another guard": {
      'halfguard-segmenting-to-pin': ['half', 'pastLegs'],
      'okojitsu-finding-closed-connections': ['kneeShield'],
      'standard-jj-0006-half-guard-opening-game': ['kneeShield'],
      'standard-jj-0007-half-guard-side-position-game': ['half'],
      'standard-jj-0145-knee-shield-half-guard-game': ['kneeShield'],
      'standard-jj-0271-butterfly-half-to-under-elbow-mateus-game-2': ['half', 'pastLegs'],
      'standard-jj-0497-half-guard-hip-lock-and-elbow-advancement-game': ['half', 'pastLegs'],
    },
    "Recover seated guard or come on top": {
      'standard-jj-0283-half-guard-chest-to-chest-no-hands-locked': ['half', 'pastLegs'],
    },
    "Change the goal when the passer stands": {
      'standard-jj-0015-half-guard-with-standing-transition-game': ['half'],
      'standard-jj-0638-half-guard-double-knees-to-standing-transition': ['half'],
    },
  },
  "Build inside position and grips": {
    "Pummel feet inside the arms or knees": {
      'pj-guard-pummeling': ['supineFree'],
      'standard-jj-0286-inside-position-connection-game-belly-up-open-guard': ['supineFree'],
    },
    "Get both feet inside with hand grips": {
      'halfguard-knee-shield-feet-inside': ['kneeShield'],
      'fundamentals-make-inside': ['supineFree'],
      'standard-jj-0056-complex-guard-takedown-game': ['supineInside'],
      'standard-jj-0324-george-s-open-guard-game-phase-4-single-leg-to-double-leg-transition': ['singleLeg'],
      'standard-jj-0426-advanced-guard-win-condition-game-back-take-double-hooks-ankles': ['supineInside'],
    },
    "Get inside one leg at a time": {
      'fundamentals-inside-one-leg': ['supineFree'],
    },
  },
  "Force posts or put the passer down": {
    "Score hand-to-mat posts": {
      'standard-jj-0005-closed-guard-opening-game': ['closed'],
      'standard-jj-0016-closed-guard-hand-fighting-game': ['closed'],
      'standard-jj-0114-closed-guard-hand-posting-game': ['closed'],
      'standard-jj-0191-closed-guard-posting-game': ['closed'],
      'standard-jj-0750-closed-guard-partner-hand-to-mat-touches': ['closed'],
      'standard-jj-0756-closed-guard-cause-three-postings': ['closed'],
    },
    "Put the hips on the mat": {
      'standard-jj-0421-post-and-hook-destabilization-game-guard-retention': ['supineFree'],
      'standard-jj-0812-top-player-foot-management-and-line-stepping': ['supineFree', 'seatedFree'],
      'butterfly-inside-outside': ['butterfly'],
    },
    "Score both hands and hips to the mat": {
      'standard-jj-0424-guard-destabilization-game': ['supineInside'],
      'standard-jj-0425-two-leg-guard-connection-game': ['singleLeg'],
    },
    "Combine inside hooks with a put-down": {
      'standard-jj-0199-half-guard-with-cross-hook': ['singleLeg'],
      'standard-jj-0634-half-guard-cross-hook-and-outside-hook-win-condition': ['singleLeg'],
      'standard-jj-0640-closed-guard-standing-transition-belly-up-win-condition': ['closed'],
    },
    "Repeat posts using wrist, elbow or head grips": {
      'standard-jj-0012-double-knees-down-hand-fighting-game': ['supineInside'],
      'standard-jj-0200-double-knees-down-hands-vs-hands-focus': ['supineInside'],
      'standard-jj-0278-wrestle-up-simulation-continuous-liam-michael': ['seatedFree'],
      'standard-jj-0635-open-guard-vs-double-knees-down-hands-on-wrists-elbows-head': ['supineFree'],
      'standard-jj-0639-closed-guard-continuous-connections-put-hands-to-mat': ['closed'],
    },
    "Put the passer on hands or hips with hooks and grips": {
      'supine-competing-destabilizations': ['supineInside'],
      'halfguard-knee-shield-destabilize': ['kneeShield'],
      'standard-jj-0133-belly-up-continuous-destabilization-game': ['supineInside'],
      'standard-jj-0268-continuous-post-hook-destabilization-captain-game-1': ['supineFree'],
      'standard-jj-0287-inside-position-with-destabilization-belly-up-open-guard': ['supineFree'],
      'standard-jj-0323-george-s-open-guard-game-phase-3-both-ankles-and-destabilize': ['supineInside'],
      'standard-jj-0494-post-and-hook-continuous-connection-game': ['supineFree'],
      'standard-jj-0500-belly-up-vs-standing-continuous-inside-position-and-destabilization': ['supineInside'],
      'standard-jj-0694-belly-up-open-guard-connection-and-destabilization': ['supineInside'],
    },
    "Change grips as the passer stands": {
      'standard-jj-0013-double-knees-down-to-standing-transition-game': ['supineInside'],
      'standard-jj-0636-open-guard-vs-double-knees-down-to-standing-transition-focus': ['supineInside'],
    },
    "Keep the passer on their hands after a post": {
      'fundamentals-destabilize-knee-line': ['supineFree'],
    },
    "Attach seated, then off-balance from supine": {
      'standard-jj-0010-seated-to-belly-up-transition-game': ['seatedFree'],
      'standard-jj-0198-seated-to-belly-up-open-guard-transition': ['seatedFree'],
      'standard-jj-0633-seated-open-guard-to-belly-up-post-and-hook': ['seatedFree'],
    },
    "Keep the passer grounded as they try to rise": {
      'standard-jj-0272-destabilized-top-continuous-game-unnamed-urgency': ['singleLeg'],
      'standard-jj-0275-destabilization-from-seated-continuous-taylor-2': ['seatedConnected'],
      'standard-jj-0384-keep-them-on-hips-or-hands-capacity-builder': ['singleLeg', 'armGrip', 'mixed'],
      'standard-jj-0503-grounded-destabilization-stay-connected-and-hold-down': ['butterfly'],
      'standard-jj-0504-standing-vs-belly-up-stay-connected-and-hold-down': ['supineInside'],
    },
  },
  "Wrestle up or come on top": {
    "Rise to a connection or make the back touch": {
      'seated-destabilising-wrestling-up': ['seatedFree'],
      'supine-guard-to-hip-control': ['supineInside'],
      'corbe-london-wrestle-up-or-hips': ['seatedFree'],
      'standard-jj-0067-open-guard-takedown-and-escape-game': ['supineInside'],
      'standard-jj-0071-open-guard-multiple-connection-game': ['supineInside'],
      'standard-jj-0673-belly-up-open-guard-stay-connected-destabilize-wrestle-up-terminal': ['supineInside'],
      'standard-jj-0678-belly-up-open-guard-connected-start-maintain-destabilize-any-wrestle-up-connection-te': ['supineInside'],
      'standard-jj-0695-belly-up-open-guard-with-bottom-player-win-conditions': ['supineInside'],
    },
    "Turn the partner over or get on top": {
      'seated-upper-clinch-back': ['supineFree', 'seatedFree', 'armGrip'],
      'seated-upper-wrist-control': ['supineFree'],
    },
    "Put the passer down and cover or connect to the hips": {
      'standard-jj-0072-guard-to-hips-coverage-game': ['mixed'],
      'standard-jj-0078-seated-open-guard-game': ['seatedConnected'],
      'standard-jj-0079-seated-open-guard-disconnected-game': ['seatedFree'],
      'standard-jj-0156-guard-destabilization-and-pin-game': ['supineInside'],
      'standard-jj-0158-guard-with-attachment-and-hip-control-game': ['supineInside'],
      'standard-jj-0159-guard-with-reduced-connections-game': ['singleLeg'],
      'standard-jj-0506-cross-leg-game-hold-down-cross-the-leg-go-get-the-hips': ['supineInside', 'mixed'],
      'standard-jj-0512-guarded-single-leg-put-down-and-wrestle-up-to-hips-version-1': ['singleLeg'],
      'standard-jj-0513-guarded-single-leg-put-down-and-cover-hips-version-2': ['singleLeg'],
      'standard-jj-0519-all-levels-scale-guard-both-feet-inside-most-connected': ['supineInside'],
      'standard-jj-0520-all-levels-scale-guard-cross-hook-outside-hook-ankle-grip': ['singleLeg'],
      'standard-jj-0521-all-levels-scale-guard-seated-and-disconnected-start': ['butterfly'],
      'standard-jj-0679-belly-up-open-guard-connected-destabilize-wrestle-up-to-hips-terminal': ['supineInside'],
      'standard-jj-0684-belly-up-open-guard-cross-hook-and-same-side-hook-start-fight-to-inside-wrestle-up-to': ['singleLeg'],
      'standard-jj-0685-belly-up-open-guard-cross-hook-start-go-between-or-around-legs-reach-both-legs-cover': ['singleLeg'],
      'standard-jj-0700-belly-up-open-guard-with-wrestle-up-to-hips-win-condition': ['supineInside'],
      'standard-jj-0706-seated-open-guard-with-inside-hook-to-belly-up-and-win-conditions': ['seatedConnected'],
      'standard-jj-0707-disconnected-seated-vs-standing-with-connection-search': ['seatedFree'],
    },
    "Choose between wrestling up and a leg entanglement": {
      'seated-wrestling-up-connection': ['seatedFree'],
      'standard-jj-0265-closest-thing-attach-wrestle-up-sud-ahmed': ['seatedFree'],
    },
    "Use the hip grip to turn the corner or come up": {
      'standard-jj-0478-octopus-guard-hip-connection-game': ['octopus'],
    },
  },
  "Connect to the shoulders": {
    "Force a post, then lock hands under an elbow": {
      'standard-jj-0115-closed-guard-post-punish-game': ['closed'],
      'standard-jj-0192-closed-guard-posting-and-underhook': ['closed'],
      'standard-jj-0417-wrist-and-elbow-control-to-shoulder-underhook-connection-closed-guard': ['closed'],
      'standard-jj-0579-double-knees-down-build-to-shoulder-connection-from-scratch': ['seatedConnected'],
      'standard-jj-0583-close-guard-shoulder-connection-first-focus': ['closed'],
      'standard-jj-0751-closed-guard-post-to-underhook-to-closed-hand-connection': ['closed'],
      'standard-jj-0757-closed-guard-post-to-underhook-to-locked-hands': ['closed'],
    },
    "Keep an underhook and switch shoulder grips": {
      'standard-jj-0053-under-elbow-connection-game-closed-guard': ['closed', 'armGrip'],
      'standard-jj-0116-shoulder-connection-switch-game': ['closed', 'armGrip'],
      'standard-jj-0182-closed-guard-underhook-connection': ['closed', 'armGrip'],
      'standard-jj-0403-closed-guard-continuous-shoulder-connection-switching-under-pressure': ['closed', 'armGrip'],
      'standard-jj-0578-double-knees-down-start-shoulder-connected-switch-connection-with-posting': ['supineInside', 'armGrip'],
      'standard-jj-0758-closed-guard-shoulder-transition-progression': ['closed', 'armGrip'],
      'standard-jj-0763-closed-guard-single-shoulder-to-shoulder-transition-sequence': ['closed', 'armGrip'],
    },
    "Use arms or legs to attach to a shoulder": {
      'standard-jj-0054-guard-attack-with-leg-and-arm-options': ['armGrip'],
      'standard-jj-0231-double-knees-down-vs-two-feet-inside-disconnected-upper-body': ['supineInside'],
      'standard-jj-0422-arm-and-leg-connection-with-top-player-standing-win-condition-closed-guard': ['closed', 'armGrip'],
      'standard-jj-0861-closed-guard-drag-grip-shoulder-capture': ['closed', 'armGrip'],
    },
    "Transfer from the hips to the shoulders": {
      'crab-ride-hips-shoulders': ['groundClinch'],
    },
  },
  "Enter or switch leg entanglements": {
    "Win inside position before entangling": {
      'halfguard-knee-shield-entanglement': ['kneeShield'],
      'sjj-foundations-pt2-w3-knee-shield-lift-to-entangle': ['kneeShield'],
      'kguard-inside-position': ['kGuard'],
      'dlr-vs-standing': ['kGuard'],
      'standard-jj-0090-cross-hook-inside-position-game': ['singleLeg'],
      'standard-jj-0091-inside-position-with-both-feet-game': ['butterfly'],
    },
    "Hold inside position and switch straight or cross-leg": {
      'standard-jj-0251-continuous-inside-and-cross-leg-toggle-bottom-player': ['butterfly'],
      'standard-jj-0309-cross-leg-and-inside-position-toggle-game': ['butterfly'],
      'standard-jj-0813-inside-position-and-cross-leg-toggling': ['seatedConnected'],
    },
    "Entangle one leg, then the other": {
      'supine-inside-vs-entanglement': ['supineInside'],
    },
    "Collect both legs or stand to the hips": {
      'standard-jj-0486-reverse-x-hip-collection-game': ['kGuard'],
    },
  },
  "Choose or switch attack targets": {
    "Choose a shoulder or hip attachment": {
      'kguard-dlr-closed-guard-together': ['closed'],
      'corbe-london-two-on-one': ['groundClinch'],
      'standard-jj-0117-shoulder-or-hips-connection-game': ['closed'],
      'standard-jj-0183-closed-guard-shoulder-and-hip-attachment': ['closed'],
      'standard-jj-0279-push-pull-terminal-shoulder-or-hip-liam-michael': ['mixed'],
      'standard-jj-0336-closed-guard-multi-outcome-game': ['closed'],
      'standard-jj-0367-closed-guard-full-shoulder-and-hip-attachment-game': ['closed'],
      'standard-jj-0408-closed-guard-first-to-shoulders-first-to-hips': ['closed'],
      'standard-jj-0581-half-guard-vs-double-knees-down-upper-body-shoulder-connection-focus': ['kneeShield'],
      'standard-jj-0759-closed-guard-shoulder-and-hip-attachment-integration': ['closed'],
      'standard-jj-0764-closed-guard-shoulder-and-hip-integration-full-version': ['closed'],
    },
    "Scale from first contact to a hip attachment": {
      'scaling-seated-vs-standing': ['seatedFree'],
    },
    "Switch to the legs when the passer stands": {
      'standard-jj-0017-closed-guard-upper-and-lower-body-connection-game': ['closed'],
      'standard-jj-0230-double-knees-down-vs-two-feet-inside-shoulder-connected': ['supineInside', 'armGrip'],
      'standard-jj-0241-closed-guard-upper-body-attack-or-leg-connection-on-opening': ['closed'],
      'standard-jj-0366-closed-guard-head-and-arm-strangle-or-inside-leg-position': ['closed'],
      'standard-jj-0572-reverse-half-guard-standing-same-rules-different-starting-position': ['singleLeg'],
      'standard-jj-0580-double-knees-down-adding-standing-option-shift-focus-to-legs-when-partner-stands': ['seatedConnected'],
    },
    "Sit up or force posts before choosing an attack": {
      'corbe-london-hands-and-hips': ['seatedFree'],
      'standard-jj-0237-standing-vs-belly-up-open-guard-sit-up-required': ['singleLeg'],
      'standard-jj-0247-supine-shin-to-shin-must-sit-up-first': ['singleLeg'],
    },
    "Chain shoulder grips or entanglements": {
      'standard-jj-0217-knee-shield-half-guard-shoulder-connection-and-switch': ['kneeShield'],
      'standard-jj-0218-seated-open-guard-shoulder-connection-chain': ['seatedConnected'],
      'standard-jj-0769-guarded-continuity-switch-between-hip-and-shoulder-attachments': ['closed', 'half', 'mixed'],
      'standard-jj-0770-guarded-continuity-from-any-half-guard-to-multiple-attachment-switches': ['half', 'mixed'],
    },
    "Choose a wrestle-up, leg entry or shoulder grip": {
      'standard-jj-0236-standing-vs-seated-open-guard-connected-start': ['seatedConnected'],
      'standard-jj-0410-playing-the-whole-space-ground-entry-with-three-win-conditions': ['seatedConnected'],
    },
  },
  "Get behind or lock around the hips": {
    "Cross the arm or leg before connecting": {
      'transcript-bottom-offensive-connection': ['supineFree'],
    },
    "Get rear-facing or collect the cross-leg entanglement": {
      'standard-jj-0856-cross-leg-back-take-guard-player-on-bottom': ['supineFree', 'seatedFree', 'half', 'mixed'],
      'standard-jj-0857-scaling-cross-leg-back-take': ['scramble'],
    },
    "Progress from a grounded clinch to the hips or back": {
      'standard-jj-0248-grounded-over-under-to-hips': ['groundClinch'],
      'standard-jj-0249-grounded-over-under-full-sequence-to-back-or-pin': ['groundClinch'],
    },
  },
  "Trap an arm or attack a submission": {
    "Build or retain the head-and-arm trap": {
      'seated-upper-head-arm-trap': ['armGrip'],
      'seated-upper-overhook-escape': ['armGrip'],
      'standard-jj-0357-closed-guard-overhook-and-bicep-post-head-and-arm-trap': ['closed', 'armGrip'],
      'standard-jj-0358-closed-guard-disconnected-creating-overhook-and-bicep-post-from-scratch': ['closed'],
    },
    "Keep the arm dragged across": {
      'standard-jj-0860-closed-guard-drag-grip-continuous-maintenance': ['closed', 'armGrip'],
    },
    "Cover the head after trapping the shoulder": {
      'standard-jj-0826-closed-guard-shoulder-control-to-head-coverage': ['closed', 'armGrip'],
      'standard-jj-0832-closed-guard-setup-to-unlock-breaking-position': ['closed', 'armGrip'],
      'standard-jj-0838-closed-guard-head-cover-from-shoulder-control': ['closed', 'armGrip'],
      'standard-jj-0844-cross-elbow-grip-to-shoulder-control-to-submission-threat': ['closed', 'armGrip'],
    },
    "Finish the isolated arm": {
      'standard-jj-0831-unlock-breaking-position-direct-finish': ['closed', 'armGrip'],
      'standard-jj-0837-unlock-breaking-position-arm-isolation-finish': ['closed', 'armGrip'],
    },
    "Find a submission from the ankle-grip scramble": {
      'standard-jj-0130-belly-up-position-game': ['scramble'],
      'standard-jj-0791-ground-scramble-start-on-partner-s-ankles': ['scramble'],
    },
  },
  "Play open or transitional rounds": {
    "Solve a score or time constraint": {
      'pj-down-two-points': ['supineInside'],
    },
    "Play on to a submission from guard": {
      'standard-jj-0290-whole-game-round-open-guard-starting-position': ['mixed'],
    },
    "Chase a partner who disengages": {
      'standard-jj-0469-fleeing-game-get-out-drill': ['supineFree', 'seatedFree', 'mixed'],
    },
    "Attack the pass or reverse from half guard": {
      'standard-jj-0262-lockdown-feet-first-game-talia': ['half', 'pastLegs'],
    },
    "Race from an even start": {
      'standard-jj-0650-playing-the-whole-space-even-start': ['butterfly'],
    },
    "Carry the exchange from standing to ground": {
      'standard-jj-0490-phase-transition-standing-to-ground-game': ['standing'],
    },
    "Play standing grip and touch games": {
      'standard-jj-0498-upper-vs-lower-body-division-game-open-hand-connections': ['standing'],
      'standard-jj-0499-three-touch-precursor-win-condition-game': ['standing'],
    },
  },
} as const
