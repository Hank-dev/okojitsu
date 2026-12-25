# Ecological game finder: Simplified playbook & Econaut library

The library and Class Builder open directly on the ecological finder, with a single top-level **Simplified | Econaut** switcher alongside **By engagement | By common thread**.

## Two depths over the same catalogue

1. **Simplified (default)** — a flat, 1-click-to-games core playbook (~140 games across the 5 engagements) designed for fast class planning:
   - **One prototype per concept** (e.g. one single-leg hold/move game, two consecutive-touch games) plus **intact & unified progressions** (steps linked `1 → 2 → 3` with video/seminar-backed series preferred and club custom games linked together).
   - **Session-proven coverage**: real club session games are either curated directly into Simplified or canonicalized via `SIMPLIFIED_GAME_ALIASES` (rolling up `used ×` counts onto the canonical game so zero duplicates appear). Any game added to a future club session automatically surfaces in Simplified at runtime.
   - **Games under review**: a game from Eirik's collection that is not decided yet is a promoted game with `review = 'E'` in `simplified_games`. Its card shows an “E” tag. In the opened game an admin picks **Keep** (clears the mark) or **Remove** (back to Econaut only).
   - **Flat UX adopted to fewer games**: a single underline tab row (`Overview | Standing | Guarded | Pinning & Finishing | Legs | Whole Space` + `Simplified | Econaut` + `By common thread`) and a quiet context row (Side switch and borderless focus section links). Connected progressions sit side-by-side as compact numbered cards (`1 → 2 → 3`), keeping Simplified clean with no `+ N variants` clutter; search in Simplified offers a single 1-click spillover bar into Econaut.
2. **Econaut** — the full ecological library (`Engagement → Problem → Family`) combining all curated families with the 78 hand-audited distinct-constraint variants tucked cleanly inside their parent bundles (zero standalone singleton clutter):
   - Each game has one home, and **the source decides it**: the position and framing the coach gives the game (for Standard JJ, the workbook's Position column, kept in `docs/standard-jj-import.json`). What the lead player must do to win only settles games the source leaves open or labels two ways. `tests/sourcePlacement.test.ts` checks this and lists the reviewed exceptions. Greg Souders thinks in progression rather than offence and defence, so defence has no section of its own; "Base up & stand up" stays because those games come from Rob Cole's "Just Stand Up" seminar. Two sets are listed twice: K-guard / De La Riva / Reverse X (Guarded and Legs), and the leg games their coaches play across the whole space (the Diego Pato series, "Finish or Backtake" and "Breaking & Back Taking — Leg Entanglements"), which are also in Whole Space.
   - Families appear in the order they have in `ADVANCED_CURATED_BUNDLES` (teaching order); versions inside a family run beginner first, and steps of one series (`progression`) always stay in step order.
   - Redundant near-duplicate seed imports stay retired in `src/retiredGames.ts` (games stay in `src/data/games.json`, so restoring any game is deleting one line; `mergeGamesWithOverrides` ignores retired seed IDs so historical D1 taxonomy overrides do not resurrect them).
   - Protected verbatim duplicates (inside series/seminars) stay intact in `Seminars` while being hidden from Econaut browse lists via `ADVANCED_EXCLUDED_IDS` in `src/finderCuration.ts` (except the 12 curated distinct-constraint variants).
   - Over-split families are consolidated into crisp skill bundles (`ADVANCED_CURATED_BUNDLES`), with engagement-level persistent Alignment filters, a `Cards | List` scan toggle, a compact collapsible `Refine` panel (`Round`, `Scope`, `Distinct only`, plus `Focus` and `Start` when one subcategory is shown alone), a sticky problem rail on desktop, and a sticky mobile problem picker with prev/next stepping.

## Picking a subcategory by hand

The game editor has a **Subcategory** list with every subcategory of the library (`FINDER_PLACES` in `src/finderPlace.ts`). “Automatic” is the place from the curation tables or, for other games, from the game's text. A picked place wins over all of that, in Simplified, Econaut, the Class Builder and the session labels. A game that Simplified lists in one section moves to the picked one, also out of a series; a game that only Econaut has stays Econaut only. Where Simplified covers several Econaut subcategories with one heading, the choice names both.

Category and subcategory follow each other: a subcategory from another part of the library sets the matching category (custom categories stay), and a new category moves a curated game too.

A step of a moved series (below) has the series' place as its “Automatic”.

The place is saved in the game's `subcategories` as `Place: <id>`, so older Workers can still read the game. The ids are permanent; labels can change.

## Series overview, and moving a series

The title of a series in Simplified opens a card with all its steps (`src/SeriesOverview.tsx`), in the Library and in the Class Builder. A step on the card opens the game; the series name above that game leads back.

Admins can pick another category and subcategory for the whole series on the card. This is saved per series in the D1 table `series_places` (`PUT /api/series/:id`, `seriesPlaces` in `GET /api/games`), not in the games, so the steps get no overrides.

- Order of precedence for a step: its own picked subcategory, then the series' place, then curation. A step with its own subcategory leaves the series, moved or not.
- In Econaut a moved series is one family with the series' name, in step order. Games that are also listed elsewhere by themselves stay there.
- Series ids in `SIMPLIFIED_SECTIONS` are saved: renaming one puts that series back where the curation has it. All logic is in `src/seriesPlaces.ts`.

## Moving through a category

Both depths open a category in its uppermost subcategory, with the others under it. Each subcategory fades in the first time it comes on screen (`Subcategory`), and the rail or mobile picker marks the one being read (`useCurrentSubcategory`). Choosing a subcategory scrolls to it; it does not filter. In Econaut, the heading of a subcategory shows it alone. A new category or side starts at the top. With reduced motion everything is shown at once.

## Keyboard

`src/finderKeyboard.ts` adds arrow keys to the finder, in the Game Library and the Class Builder. They move the normal browser focus, so Enter, Tab and screen readers work as usual.

- **Arrows** go to the nearest game or category card in that direction. Left from the first column goes to the rail, at the game's own subcategory; up from the first row goes to the category tabs (from a step, by way of the series title, which Enter opens); down from the last game goes to the link at the bottom.
- **Enter** opens a game. On a category, side or subcategory it chooses it and goes to its first game. Right does the same on a subcategory in the rail.
- **Escape** closes an opened game, back to where it was opened; in the list it goes to the category tabs.
- **/** opens search in the Game Library, and down goes from the search field to the first match.
- In the Class Builder, right from a game reaches its add button, and up and down then stay on the add buttons.

Text fields, menus and dialogs keep their own keys. While the finder fills the page and nothing else has focus, the up and down arrows choose games instead of scrolling the page.

## Grounding in Greg Souders' talks & seminars

- **5 engagements over named positions** (*Ecopalooza Conceptual Framework*, 12:35 & 72:06; *Querétaro Day 1*): **Standing**, **Guarded** (split into `Guard player | Passer`), **Pinning & Finishing** (flat with persistent alignments: `Chest-to-chest`, `Chest-to-back & Back`, `Turtle & Front headlock`), **Legs** (leg entanglement entries, control, breaks, and defense), and **Whole Space** (play across heights and open rounds, plus `Other games` when a game has no category).
- **Common Thread classes** (*Conceptual Framework*, 72:47): thread one invariant across `Standing → Guarded → Pinning & Finishing → Legs → Whole Space` in either Simplified or Econaut mode.
- **Reversibility**: pre-redesign `main` is preserved on branch `backup/finder-before-simplified`; every retirement, exclusion, alias, and Simplified section lives declaratively in `src/retiredGames.ts` and `src/finderCuration.ts`.
