# Game finder: position → problem → family

The library opens on **Position & problem**. A coach picks where the round starts,
then what a player cannot solve yet, and gets a short list of game *families*. A
family is one game played under small constraint changes; its versions are listed
as a ladder from beginner to advanced. The previous **Subcategories** and
**Series** views are unchanged and one click away.

## Why this shape (theory → design)

| Source | Claim used | Design consequence |
|---|---|---|
| Souders, *CLA for BJJ* and *Invariant Framework* (Theory pages); Souders on Sonny Brown and B-Team podcasts | Start from the invariant job of a position and the problem the student meets there; techniques are local solutions. | Navigation is by starting position and problem, not by technique name, seminar or week. Sources stay on the game itself. |
| *How to Design CLA Games*, *Scaling CLA Practice*, *Iterative Practice* (Coaching pages) | Progress a game by adding a condition or removing a starting advantage. "Same game, one changed constraint." No game is final; adjust from what you see. | Near-variants are grouped as one family. Versions are ordered beginner first, and the game dialog has Previous/Next to step through the family mid-class. |
| Krabben, Orth & van der Kamp (2019), *Combat as an interpersonal synergy*, Sports Medicine | Both fighters' actions are coupled; skill lives at the action boundaries of both. | Problems are listed per side (guard player/passer, attacker/defender). Pins, turtle and back also list every game under an *Escape …* problem with the escaping player's task first. |
| Woods et al. (2020), *Sport practitioners as sport ecology designers*, Frontiers in Psychology | The coach designs a landscape fitted to the learner; tasks guide search. | The finder offers a starting game and its neighbours, not a prescription. The coach still adjusts. |
| Faceted-search guidance (Hearst's Flamenco work, via secondary summaries) | Few facets, previews of the next step, no dead ends. | Two required choices. Counts and family-name previews on every problem; start position is an optional filter. |

## How games are placed (`src/finderIndex.ts`)

- **Guard / passing**: reviewed objectives and variations (`guardGroups.ts`,
  `passingGroups.ts`). The start label decides open, closed or half guard; guard
  games are the guard player's side, passing games the passer's.
- **Pins**: reviewed pinning objectives. *Break down a base* goes to Turtle.
- **Leg locks**: the saved leg-lock group (objective › subcategory); unsaved
  custom games use `suggestLegLockGroup`.
- **Standing**: the curated wrestling families first, otherwise the furthest goal
  in the chain (grips → lock → connection → touches → off-balance → leg → finish →
  sweep → behind) and its wrestling variation.
- **Turtle, back, submissions, whole space, stand-up**: reviewed lists in
  `src/finderGroups.ts`. New games in these categories fall back by category and
  start text.
- A game without a reviewed family is a family of its own. Families over 10
  versions are split by start when the starts allow it.
- Rule similarity (TF-IDF cosine over start, tasks, win conditions and constraints)
  orders versions within a level and measures how alike a family's games are.
  Near-duplicates are removed with `src/retiredGames.ts`, not merged on screen.
- A family of close variants shows one default game ("Run this one") and folds the
  other versions away. The default is the curated first game for the hand-picked
  wrestling families, otherwise the most typical version (closest to the family's rule
  centroid) at the family's most common level; text similarity alone favours the
  hardest variant, which combines every condition.
- A family whose games really differ lists them side by side instead ("Pick one").
  The split is mean rule similarity ≥ 0.10 plus a hand-checked list of exceptions in
  `finderIndex.ts`; rule text alone under-rates reworded copies of one game.
- Duplicates removed from the library are listed in `src/retiredGames.ts` with the game
  kept in their place. They stay in `data/games.json`; delete a line to restore one.
  2026-11-29: 21 consecutive-touch duplicates retired (45 touch games → 24).

On the live catalogue (2026-11-29, 1,057 games before 21 duplicates were retired):
9 positions, 82 problems, about 310 families. Every game is placed.

## Known limits

- Problem labels come from the existing per-category taxonomies, so wording
  differs slightly between positions.
- Version order is the source difficulty label, then how typical a version is.
  It is not a measured difficulty.
- Both the Game Library and the Class Builder's Add Games panel open on
  Position & problem; in the Class Builder every game also offers a direct
  `+ Add` action (and `Added` state) plus version-ladder stepping in its detail
  dialog.
