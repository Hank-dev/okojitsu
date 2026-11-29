// Seed games taken out of the library because another game already plays the same rules.
// They stay in data/games.json, so restoring one means deleting its line here.
// Each entry names the game that is kept in its place.
export const RETIRED_SEED_GAMES: Readonly<Record<string, string>> = {
  // Collect consecutive touches, open hand fight
  'standard-jj-0560-consecutive-touches-hand-fight-score-collector-no-win': 'standard-jj-0047-consecutive-touches-game',
  'standard-jj-0642-consecutive-touches-standing': 'standard-jj-0047-consecutive-touches-game',
  'standard-jj-0567-consecutive-touches-explanation-faking-and-feinting-primer': 'standard-jj-0047-consecutive-touches-game',
  'standard-jj-0396-faking-and-fainting-two-consecutive-touches-with-grip-connection': 'standard-jj-0742-consecutive-touches-with-meaningful-hand-position',
  // Touches against a closed-hand connection, assigned roles
  'standard-jj-0106-role-based-consecutive-touch-vs-close-hand-game': 'standard-jj-0561-consecutive-touches-vs-close-hand-connection-asymmetric-roles',
  'standard-jj-0397-standing-three-consecutive-touch-sets-vs-closed-hand-connection-race': 'standard-jj-0048-consecutive-touches-with-clinch-counter',
  'standard-jj-0643-consecutive-touches-vs-closed-hand-connection': 'standard-jj-0048-consecutive-touches-with-clinch-counter',
  // Consecutive touches only while holding an underhook
  'standard-jj-0189-underhook-consecutive-touches': 'standard-jj-0748-underhook-required-consecutive-touches',
  'standard-jj-0099-hand-fight-with-underhook-touch-game': 'standard-jj-0748-underhook-required-consecutive-touches',
  'standard-jj-0736-hand-fight-with-underhook-and-knee-hand-touches': 'standard-jj-0748-underhook-required-consecutive-touches',
  'standard-jj-0754-standing-underhook-to-consecutive-touches-live-class-version': 'standard-jj-0748-underhook-required-consecutive-touches',
  'standard-jj-0112-underhook-build-game': 'standard-jj-0748-underhook-required-consecutive-touches',
  // Underhook, two touches, then lock hands
  'standard-jj-0113-underhook-to-consecutive-touches-to-close-hands-game': 'standard-jj-0749-underhook-to-consecutive-touches-to-closed-hand-connection',
  'standard-jj-0755-underhook-to-consecutive-touches-to-body-lock-connection': 'standard-jj-0749-underhook-to-consecutive-touches-to-closed-hand-connection',
  // Inside/outside elbow tie
  'standard-jj-0762-inside-outside-elbow-hand-fight-touches-and-closed-hand-connection': 'standard-jj-0402-inside-outside-elbow-tie-touches-to-closed-hand-connection',
  'standard-jj-0808-consecutive-touches-game': 'standard-jj-0111-inside-elbow-tie-vs-outside-elbow-tie-game',
  // Earn a grip, two touches, then lock hands
  'standard-jj-0406-standing-open-hand-fight-to-any-grip-position-two-touches-close': 'standard-jj-0407-standing-open-grip-fight-to-two-touches-closed-hand-connection-set-win',
  'standard-jj-0743-consecutive-touch-to-closed-hand-connection': 'standard-jj-0407-standing-open-grip-fight-to-two-touches-closed-hand-connection-set-win',
  // Three touches or locked hands
  'standard-jj-0168-hand-fight-standing-touch-collection': 'standard-jj-0447-hand-touch-knee-touch-with-close-hand-connection',
  'standard-jj-0554-hand-fight-three-touches-or-locked-hands-live-class-game-1': 'standard-jj-0447-hand-touch-knee-touch-with-close-hand-connection',
  // First to three touches
  'standard-jj-0341-snapdown-exposure-game-hands-and-knees-touch': 'standard-jj-0446-hand-touch-knee-touch-collection-game',
  // Neutral to a closed-hand connection, then destabilize (same class, written up twice)
  'standard-jj-0138-neutral-to-connection-to-destabilization-game': 'standard-jj-0656-neutral-to-connection-to-destabilization',
}
