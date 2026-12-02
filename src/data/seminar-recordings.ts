interface SeminarRecording {
  title: string
  url: string
  variant?: string
}

function videoAt(videoId: string, seconds: number) {
  return `https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`
}

function recordings(title: string, videoId: string, chapters: Record<string, number>) {
  return Object.entries(chapters).map(([id, seconds]): [string, SeminarRecording] => [
    id, { title, url: videoAt(videoId, seconds) },
  ])
}

// These recordings show games already in the library. Keep their original
// records and source attribution, including any taxonomy edits made in the app.
export const SEMINAR_RECORDINGS = new Map<string, SeminarRecording>([
  ...recordings('Greg Souders — Querétaro Seminar Day 1', '68v_M1Wa-es', {
    'whole-space-main': 260,
    'whole-space-out-to-ankle': 504,
    'whole-space-even-start': 1113,
    'standard-jj-0412-cross-leg-entanglement-three-conditions-to-win': 1382,
    'standard-jj-0413-cross-leg-entanglement-toes-capture-or-hip-lock-win': 1790,
    'standard-jj-0414-body-lock-transition-rear-hip-lock-to-shoulder-or-entanglement': 2066,
  }),
  ...recordings('Greg Souders — Querétaro Seminar Day 2 (Foundations)', 'Y6sRkU28PDw', {
    'sjj-queretaro-day2-single-leg-hold-and-move': 32,
    'sjj-queretaro-day2-single-leg-ankle-to-hips': 253,
    'sjj-queretaro-day2-over-under-to-single-leg': 532,
    'sjj-queretaro-day2-entanglement-outside-and-inside': 832,
    'sjj-queretaro-day2-inside-entangle-both-legs': 1381,
    'sjj-queretaro-day2-standing-destabilize-then-entangle': 1886,
    'sjj-queretaro-day2-front-headlock-strangle-grips': 2426,
    'sjj-queretaro-day2-front-headlock-grip-and-legs': 2815,
    'sjj-queretaro-day2-standing-headlock-to-strangle-or-entangle': 3307,
  }),
  ...recordings('Greg Souders — Laurien & Alex Seminar, Munich', 'i0kxY9DTVFM', {
    'standard-jj-0053-under-elbow-connection-game-closed-guard': 117,
    'standard-jj-0054-guard-attack-with-leg-and-arm-options': 622,
    'standard-jj-0417-wrist-and-elbow-control-to-shoulder-underhook-connection-closed-guard': 1330,
    'standard-jj-0418-inside-position-and-leg-entanglement-game-standing-vs-ground': 2058,
    'standard-jj-0419-cross-hook-and-same-side-grip-entanglement-game-standing-vs-ground': 2718,
    'standard-jj-0420-full-closed-guard-combination-game-guard-attacks-and-leg-entanglements': 3261,
    'standard-jj-0421-post-and-hook-destabilization-game-guard-retention': 5394,
  }),
  ['pinning-stopping-rotation-back', {
    title: 'Deandre Corbe — Cebu Seminar Day 2',
    url: videoAt('t2ToselZDy0', 30),
    variant: 'Cebu variation: alternate seated and turtle starts. The defender scores as soon as they hide their back, even if the attacker ends in mount. Switch roles after each escape.',
  }],
  ['beginner-feet-off', {
    title: 'Deandre Corbe — Kaohsiung Seminar',
    url: videoAt('O2PePMp99DQ', 149),
    variant: 'In this variation, the standing player keeps the guard player’s feet off both their body and the mat. The top player may use one knee down and may follow an exposed back chest-to-back without hooks. Chest-to-chest contact and putting both knees down are out. The guard player wins by making the top player’s hips touch the mat or by standing up. Switch roles after either outcome.',
  }],
  ['standard-jj-0304-guard-passing-left-right-condition-game', {
    title: 'Deandre Corbe — Kaohsiung Seminar',
    url: videoAt('O2PePMp99DQ', 463),
    variant: 'In this variation, the passer starts in front of a supine guard player and works to keep their feet off the mat and off the passer’s body. Touch each side of the guard player’s body with a shin from the outside, then win by connecting to the hips or shoulders past at least one leg. The guard player wins by putting the passer’s hips on the mat, standing up, or closing guard.',
  }],
  ...recordings('Team Carvalho — Full Seminar', 'at8FzVjHI5s', {
    'standard-jj-0344-front-headlock-back-to-mat-game': 2321,
    'standard-jj-0345-front-headlock-strangle-finishing-game': 2515,
  }),
])
