# Ecological game finder

The Game Library and the Class Builder show the same finder: five engagements, their subcategories, and every game in the library. The Game Library also has the full archive, see below. The code calls the finder's sections Simplified, from the time the archive was a finder of its own, Econaut, with other headings and filters. That one was switched off in December 2026; the last commit that has its code is `7a527c6`.

## Subcategories

`SIMPLIFIED_SECTIONS` in `src/finderCuration.ts` holds them, in the order they show.

| Engagement | Subcategories |
|---|---|
| Standing | Hand Fighting, Clinch, Single Leg & Takedowns, Getting Behind |
| Guarded, Guard player | Supine Guard (with inside position and Reverse X), Outside Guards (K-Guard, De La Riva), Seated & Butterfly Guard, Half Guard, Closed Guard |
| Guarded, Passer | Open the Guard & Clear the Feet, Pass to the Hips or Shoulders, Under-the-Legs Passing, Passing Half Guard |
| Pinning | Turtle, Back Taking & Back Control, Pins & Mount, Upper Body Submissions |
| Legs | Entering, Holding & Switching, Leg Drag & Coming Up, Grips & Finishes |
| Whole Space | Across Positions, and Other games when a game has no category |

- They are named after the position a game starts from. Standing, Legs and passing are split by what the player tries to do, because the position alone says too little there.
- A series is shown whole in one subcategory. A step that belongs somewhere else is also listed there on its own. Removed games only show as steps, never on their own. The game window and Sessions count the same steps (`getSeriesStep` in `src/seriesSteps.ts`), whatever `progression` on the game says.
- A game or series can be in two subcategories when a coach would look in both: triangles and the armbar from the back are in Closed Guard and Upper Body Submissions, and submissions from pins and mount are in Pins & Mount and Upper Body Submissions. K-Guard, De La Riva and Reverse X are not in Legs: they are guards first.
- A game that is not listed in `SIMPLIFIED_SECTIONS`, such as one a coach just made, is placed by `defaultSectionFor` in `src/finderIndex.ts`: first by the position its title starts with, then by its placement. The game editor shows the result as "Automatic: …" (`getAutomaticPlace`).
- Similar games in a subcategory can share one card that opens to them: `GAME_GROUPS` in `src/gameGroups.ts`. Today that is **Finish the Single Leg** in Single Leg & Takedowns, for games whose title starts with "Single Leg" and whose first player is terminal, so a game a coach adds joins by itself. It only changes how the games are shown: they keep their subcategory, and search shows them directly.
- Games have no topic labels of their own any more. Games saved before that may still carry `subcategory` and `subcategories`; the API accepts them, and nothing reads them.

## Which games are shown

- The library is a hand-picked selection: games from before the large Standard JJ import, the Querétaro Day 2 seminar games, and a few picked one by one from the import and other seminars. `src/retiredGames.ts` lists everything else, in three groups: `ARCHIVE_GAMES` (in the full archive), `LEFT_OUT` (near copies and leftovers of the import) and `DUPLICATE_GAMES` (same rules as another game). All games stay in `src/data/games.json`. The Worker leaves out shared games with a seed id outside the library, so old overrides in D1 do not bring them back.
- The build writes every game left out as a small file, `/archive/<id>.json` (`vite.config.ts`). Seminars and older sessions fetch the ones they need (`src/archivedGames.ts`), so the library does not carry them.
- A removed game still shows as a step in its series, in a muted tone, as long as one game in that series is in the library (`src/seriesSteps.ts`). It never shows on its own, as a search hit, or in the session generator. It can still be added to a class from its series.
- Each game has a home, and **the source decides it**: the position and framing the coach gives the game (for Standard JJ, the workbook's Position column, kept in `docs/standard-jj-import.json`). What the lead player must do to win only settles games the source leaves open or labels two ways. `tests/sourcePlacement.test.ts` checks this and lists the reviewed exceptions.
- The families in `ADVANCED_CURATED_BUNDLES` (`src/finderCuration.ts`) come from Econaut and are still in use: the session generator, the versions in the game window and the automatic place in the game editor read them.

## Full archive (Econaut)

The link at the bottom right of the Game Library opens the full archive: the same finder with the library's games first in each subcategory, then the games of `ARCHIVE_GAMES`. A warning with one answer, **Yes**, comes first; Escape goes back. Search covers all of them. The link at the bottom and **Full archive ×** at the top lead back.

- The archive is one file, `/archive/all.json`, fetched the first time it is opened, so the library does not wait for it. The build decides the subcategories (`placeArchive`), because the site's own code has no curation for games outside the library; `withArchive` adds the games to the library's index.
- **Add to library** (admins, on an archive game) opens the game editor with the game filled in and the subcategory picked. Publish saves a copy with the id `custom-<archive id>`. The archive then leaves the original out, and seminars and older sessions keep using it.
- To add a game for good in the code instead, delete its line in `ARCHIVE_GAMES`.
- **Move to the full archive** (admins, the small button on every library game and step) takes a game out of the library without changing it; the same button, on the muted step or in the archive, moves it back. It also brings back muted steps that `src/retiredGames.ts` leaves out; other archive games have **Add to library**. The D1 table `library_moves` has a row for each game that is not where the code has it (`PUT /api/games/:id/archived`; `archivedGameIds` and `restoredGameIds` in `GET /api/games`). `App.tsx` applies them, so the finder treats a moved game like any other removed game: muted in its series, still in sessions and seminars, never in search or the generator. When a whole series is moved, the archive lists its games on their own.

## Picking a subcategory by hand

The game editor has a **Subcategory** list with every subcategory of the library (`FINDER_PLACES` in `src/finderPlace.ts`). “Automatic” is the place from the curation tables or, for other games, from the game's text. A picked place wins over all of that, in the Library, the Class Builder and the session labels. A game listed in one section moves to the picked one, also out of a series. Where one heading covers several of the finer subcategories the generator uses, the choice names both.

Category and subcategory follow each other: a subcategory from another part of the library sets the matching category (custom categories stay), and a new category moves a curated game too.

A step of a moved series (below) has the series' place as its “Automatic”.

The place is saved in the game's `subcategories` as `Place: <id>`, so older Workers can still read the game. The ids are permanent; labels can change.

## Series overview

The title of a series opens a card with all its steps (`src/SeriesOverview.tsx`), in the Library and in the Class Builder. A step on the card opens the game; the series name above that game leads back.

A whole series can also have another place than the curation gives it. The site no longer has a control for this (taken off the card in December 2026); the API does. The place is saved per series in the D1 table `series_places` (`PUT /api/series/:id`, `seriesPlaces` in `GET /api/games`), not in the games, so the steps get no overrides.

- Order of precedence for a step: its own picked subcategory, then the series' place, then curation. A step with its own subcategory leaves the series, moved or not.
- Series ids in `SIMPLIFIED_SECTIONS` are saved: renaming one puts that series back where the curation has it. All logic is in `src/seriesPlaces.ts`.

## Moving through a category

A category opens in its uppermost subcategory, with the others under it. Each subcategory fades in the first time it comes on screen (`Subcategory`), and the rail or mobile picker marks the one being read (`useCurrentSubcategory`). Choosing a subcategory scrolls to it; it does not filter. A new category or side starts at the top. With reduced motion everything is shown at once.

## Keyboard

`src/finderKeyboard.ts` adds arrow keys to the finder, in the Game Library and the Class Builder. They move the normal browser focus, so Enter, Tab and screen readers work as usual.

- **Arrows** go to the nearest game or category card in that direction. Left from the first column goes to the rail, at the game's own subcategory; up from the first row goes to the category tabs (from a step, by way of the series title, which Enter opens); down from the last game goes to the link at the bottom.
- **Enter** opens a game, and opens or closes a group of games. On a category, side or subcategory it chooses it and goes to its first game. Right does the same on a subcategory in the rail.
- **Escape** closes an opened game, back to where it was opened; in the list it goes to the category tabs.
- **/** opens search in the Game Library, and down goes from the search field to the first match.
- In the Class Builder, right from a game reaches its add button, and up and down then stay on the add buttons.

Text fields, menus and dialogs keep their own keys. While the finder fills the page and nothing else has focus, the up and down arrows choose games instead of scrolling the page.

## Grounding in Greg Souders' talks & seminars

- **5 engagements over named positions** (*Ecopalooza Conceptual Framework*, 12:35 & 72:06; *Querétaro Day 1*): **Standing**, **Guarded** (split into `Guard player | Passer`), **Pinning** (flat with persistent alignments: `Chest-to-chest`, `Chest-to-back & Back`, `Turtle & Front headlock`), **Legs** (leg entanglement entries, control, breaks, and defense), and **Whole Space** (play across heights and open rounds, plus `Other games` when a game has no category).
- **Common Thread classes** (*Conceptual Framework*, 72:47): thread one invariant across `Standing → Guarded → Pinning → Legs → Whole Space`. The session generator offers this as **Common thread**.
- **Reversibility**: pre-redesign `main` is preserved on branch `backup/finder-before-simplified`; every retirement, exclusion and section lives declaratively in `src/retiredGames.ts` and `src/finderCuration.ts`.
