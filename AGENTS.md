# AGENTS.md — ØkoJitsu

> Instructions for AI coding agents working in this repository. `CLAUDE.md` only imports this file; edit this one.

## Project overview

ØkoJitsu is a React app for ecological jiu-jitsu coaching, with a Cloudflare Worker API and D1 database. Sessions, live drafts, custom games, categories and coach accounts are server-backed. Live at https://okojitsu.hanky.workers.dev.

Accounts use application-owned email/password authentication. Open registration creates active coaches; admins can also create private, expiring setup links. Only the active owner administrator can grant administrative access. Roles are `coach`/`admin` and status is `pending`/`active`/`disabled`. Enforce ownership and membership on the server for every write and private draft read. Never grant admin access from an email, browser state, request headers, or open registration. See README.md for owner password recovery.

## Tech stack

- **React 19** + **TypeScript** (strict mode) + **Vite 6**
- Pure CSS in `src/index.css`, `src/themes.css`, `src/sessions.css`, and `src/seminars.css` — no Tailwind, no CSS-in-JS, no styled-components
- Tests use Node's test runner, with `tsx` where needed; account tests use real SQLite and all Drizzle migrations.
- Preserve dependencies declared in package.json, including React, dnd-kit and Drizzle.

## Build, test & deploy

```bash
npm install          # install deps
npm run dev          # dev server — http://localhost:3099 (no API; the app falls back to seed data)
npm run dev:worker   # built app + Worker + local D1
npm run build        # tsc --noEmit && vite build → dist/client
npm test             # full regression suite
npm run deploy       # test, build, apply remote D1 migrations, deploy the Worker
```

- Any TypeScript error fails the build. After changes run `npm run build`, **then** `npm test`: some tests read `dist/`, and the build deletes it first, so never run the two at the same time.
- Commit, push and deploy only when asked. Deploy from a clean tree that matches the pushed commit; if someone else has uncommitted work in the checkout, use a separate `git worktree`.
- Before deploying, note the live version (`npx wrangler deployments list`) so it can be rolled back.
- D1 allows at most five `SELECT`s in one `UNION`; the test database enforces the same limit.
- Migrations in `drizzle/` are additive. Never edit one that has been applied.
- If a `ubs` pre-commit scan is installed, it cannot pass `tests/visualContract.test.mjs` (the scan hangs) or `tests/support/renderComponent.ts` (flags the `new Function` test harness). Commit those two separately, and ask before using `--no-verify`.

## Architecture

### File map

| File | Responsibility |
|---|---|
| `src/App.tsx` | Navigation, account, shared games/sessions state and polling; Home, Memes and the draft start panel. |
| `src/LibraryPage.tsx` | Game Library: finder, game dialog and admin game drafts. |
| `src/BuilderPage.tsx`, `src/GamePicker.tsx`, `src/PlanningTools.tsx` | Class Builder: session form and slots; "Add games" list; session generator and suggestions. |
| `src/GameForm.tsx`, `src/GameDetail.tsx` | Live game-draft editor and game details. |
| `src/GameRules.tsx` | The rules of a game and the “More” fold, shared by the opened game, Run class and Seminars. |
| `src/beginnerFriendly.ts` | The "Beginner friendly" tag and label. |
| `src/winType.ts` | Terminal or continuous for each player, with a fallback for older games, and its label. |
| `src/positionNames.ts`, `src/AshiNames.tsx` | Shows leg positions with ashi names (default) or the eco name with an explanation, and the switch for it. Display only: games are stored with the eco name. |
| `src/library.ts` | Catalogue filters, search names and session usage. |
| `src/api.ts` | The only client for the Worker API (`api()` plus typed helpers, `gameDrafts`, `sessionDrafts`). |
| `src/router.ts` | Page paths and URL parsing. |
| `src/ResourcesPage.tsx`, `src/data/resources.json` | Resources page and its links. |
| `src/SeminarsPage.tsx`, `src/seminars.ts`, `src/seminars.css`, `src/data/seminars.json` | Seminar view: chronological seminar games, instructor notes, Q&A, timestamps, and Class Builder handoff. |
| `src/GameDetailDialog.tsx` | Shared game-detail dialog with focus, Escape, and scroll-lock handling. |
| `src/GameFinder.tsx`, `src/GameSearch.tsx`, `src/FinderGameDialog.tsx` | Finder of the Library and the Class Builder, its search field, and the dialog of a game opened from it (see `docs/game-finder.md`). |
| `src/finderKeyboard.ts` | Arrow keys, Enter and Escape in the finder. It finds buttons by their CSS class: update its selectors when a finder class is renamed. |
| `src/finderIndex.ts`, `src/finderGroups.ts` | **Pure logic** for the finder index (placements, families, version ladder) and reviewed placements for turtle, back, submissions, whole-space and stand-up games. |
| `src/gameGroups.ts` | **Pure logic** — similar games of a subcategory that show as one card that opens. |
| `src/finderPlace.ts` | List of all subcategories, and reading/saving the one picked by hand in the game editor. |
| `src/seriesPlaces.ts`, `src/SeriesOverview.tsx` | The numbered series, the subcategory saved for a whole series that was moved, and the card that opens from a series title. |
| `src/seriesSteps.ts` | **Pure logic** — which removed games still show as series steps, and which step of its series a game is. |
| `src/finderCuration.ts`, `src/retiredGames.ts` | Declarative curation: the sections of the library, the families the session generator uses, exclusions, and retired seed games. |
| `src/primaryPosition.ts` | Lightweight engagement label for Sessions, so that page does not bundle the finder. |
| `src/SessionsPage.tsx` | Saved-session browser and timeline. |
| `src/RunClass.tsx` | Class runner: full-screen timer, agenda and coach cues. Part of the Sessions code on purpose (no lazy load), so that starting a class never waits for the network. |
| `src/classReviews.ts`, `src/ClassReviewForm.tsx`, `src/server/classReviewStore.ts` | “How did it go?” after a class: a verdict per game and a note. Private, in its own table, because `/api/sessions` is public: never put it in the session payload. |
| `src/sessionTimer.ts`, `src/timerAlerts.ts`, `src/timerWorker.ts`, `public/audio/` | Class timer state, alert sounds (MP3 with a Web Audio fallback) and background ticks. |
| `src/GuidePage.tsx`, `src/FieldManualPage.tsx`, `src/fieldManual.ts` | Unified Guide page (grouped Theory and Coaching chapters), article reader, internal links, and block presentation logic. |
| `src/AccountPage.tsx` | Account setup, sign-in, and user administration. |
| `src/index.css`, `src/themes.css`, `src/sessions.css` | Design tokens, theme overrides, shared/component styles, and responsive rules. No preprocessor. |
| `src/fonts.css`, `public/fonts/` | Self-hosted fonts (SIL OFL). Nothing is loaded from other sites; the CSP forbids it. |
| `src/theme.ts` | Theme list, default and persistence (`okojitsu:theme` + `?theme=` override). |
| `src/gameCatalogue.ts`, `src/seedGames.ts`, `src/legacyCategories.ts` | Seed game catalog; splits `games.json` into the library, the games left out and the removed series steps; moves games from merged categories (armbar, half guard, …) to today's. |
| `src/archivedGames.ts` | Fetches the full archive (Econaut) for the Game Library, or one game outside the library for seminars and older sessions. |
| `src/pageLoad.tsx` | Loading of page code (`lazyPage`, `loadOnce`) and the reload when a file is gone after a deploy. |
| `src/draftNavigation.ts` | Saves pending draft changes before leaving the editor. |
| `src/useLiveDraft.ts` | Live draft editing, autosave and server synchronization for game and session drafts. |
| `src/usePolling.ts` | Interval/focus/online refresh used for account, games and draft lists. |
| `src/server/` | Worker API routes (`worker.ts`), password authentication, and D1-backed stores. |
| `db/schema.ts`, `drizzle/` | Database schema and additive migrations. |
| `src/types.ts` | TypeScript interfaces (`Game`, `SessionPlan`, `PlayerRole`, `Skill`, `Progression`) and metadata constants (`CATEGORY_META`, `LEVEL_META`). |
| `src/sessionGenerator.ts` | **Pure logic** — deterministic session generator. No React imports. Exports `generateSession(games, options)`. |
| `src/suggestionEngine.ts` | **Pure logic** — complementary game suggestions. No React imports. Exports `getSuggestions(slotGameIds, games)`. |
| `src/data/originalGameTexts.json`, `src/data/formerTitles.ts` | Wording from before `docs/game-format.md`. Not shown on the site; only the old titles are used, for search. |
| `src/data/games.json` | Seed game definitions. Shared overrides and custom games come from the API. |
| `src/data/theory-full.json` | Theory articles (parsed from source document). |
| `src/data/coaching-full.json` | Coaching articles. |

### Finder and categories

- Five engagements: **Standing, Guarded** (Guard player | Passer), **Pinning, Legs, Whole Space**. The ids are `FinderPositionId` in `src/finderIndex.ts`.
- `Game.category` is a stored key (`guard-passing`, `leg-locks`, …), not an engagement. `getFinderPlacements` maps a game to its engagement and problem.
- `category` may be `''`. Those games, and games in custom categories, are listed under Whole Space as "Other games" and are never used as Whole Space rounds by the generator.
- `getPrimaryPositionId` must agree with `getPrimaryFinderPosition` for every seed game; add an override in `primaryPosition.ts` when a placement changes. `tests/performance.test.ts` checks this.
- A subcategory picked in the game editor (`getPickedPlace` in `src/finderPlace.ts`) wins over every curation table. Never change the ids in `FINDER_PLACES`: they are saved with games and series. A new or renamed problem or section needs its row there.
- Subcategories are `SIMPLIFIED_SECTIONS` in `finderCuration.ts` (list and rules in `docs/game-finder.md`). A series is shown whole in one of them, and a step that belongs elsewhere is also listed there on its own. A game not listed there is placed by the position its title starts with (`defaultSectionFor`).
- Curate by editing `finderCuration.ts` and `retiredGames.ts`, not by deleting games from `games.json`: saved sessions still refer to them. Removed games still show as steps in their series (`src/seriesSteps.ts`) and in seminars, never as separate games or search hits. They follow the game format too, and a seminar uses the game's own title.
- Vite prepares the game data at build time (`vite.config.ts`): the seed catalogue with its placements, one small file per game outside the library (`/archive/`), and the full archive in one file (`/archive/all.json`). Tests classify at runtime, so check the built app too when placement code changes.
- The build also writes `library.html`, `sessions.html` and so on: `index.html` plus links to that page's code, so it loads along with the main script. The Worker sends the same file for `/library/<id>` (`serveUnmatchedPath`). A page whose main file is renamed must be renamed in `PAGE_CODE`.
- Shared games from D1 override seed games with the same id. A change to `games.json` does not show for a game with an override.

### Themes

Set with `data-theme` and listed in `src/theme.ts`. Offered: `coal` ("Coal", dark, **default**), `stone` ("Stone", its light twin), `nordic-cobalt` ("Blue") and `eco-autism` ("Eco-Autism"). `leica-vermilion` ("Orange") and `vercel-light` ("Light") are hidden: their CSS stays, and a saved choice of either falls back to the default. Base tokens are at `:root` in `src/index.css`, overrides in `src/themes.css`. Use tokens (`--bg-*`, `--text-*`, `--accent`, `--font-sans`, `--font-display`, `--font-mono`), never raw colours or font names, and check a light and a dark theme.

### UI conventions

- **No emoji on game titles, button labels, or home buttons.** Emoji is allowed only on category tabs and meme content.
- **Keep it plain.** No decorative labels, index numbers, counts, level tags or card blurbs that do not help a coach choose or run a game.
- **No hardcoded counts** anywhere (e.g., "161 games") — always compute from data.
- **Session actions**: editing offers Edit this session or Copy & edit; deletion is in the three-dot menu.
- **Game library**: the first visit in a browser session shows one card per category, name only; after that it reopens in the last category (`sessionStorage`). A category starts in its uppermost subcategory; the next ones fade in while scrolling, and the rail follows along and scrolls, it does not filter. Game cards open a full game-detail dialog on desktop and mobile, from a tap anywhere on the card (the title button covers it; other buttons on the card need a `z-index` above it). Spacing separates the parts: no lines under the category bar or subcategory headings, beside the rail, or between series steps. Only cards and controls have an outline.
- **Opened game**: set like its card in the list: a quiet label on the left (Start, the player's role, Constraint) and plain sentences on the right (“Wins by …”, “Focus: …”). No boxes, coloured side lines, capital or mono labels, or a colour per player. Only what a coach needs to run the game is shown; rationale, seminar notes, series and source are folded under “More”, closed by default. Rules never go in there. A game opened from a series shows its steps only in the bar above it.
- **Run class**: the same rules as the opened game (`GameRules`), set larger so they read from the mat, with the coach cue first and class notes, rationale and series under “More”. The clock and the alarm are the only loud things on the page. Finish class asks a coach who can edit the class how it went; it is optional, and Skip is always there. The answers show on the class in Sessions, and as “Last time” in the Class Builder when the class is edited or copied.
- **Seminars**: one plain column like the Guide, with thin lines between the blocks. Games show the same rules (`GameRules`) with the coach cues as a row under them; notes and Q&A are running text with their takeaways as a row.
- **Create game**: category choices use the library's names and order, and category is optional.
- **Game format**: read `docs/game-format.md` (in Norwegian) before you write, add or edit a game. It has the template, every position name, examples and the steps for adding a game. The next three points are the short version; keep both in step.
- **Game titles**: `Position — What You Do` in Title Case, starting with a standard position name (the list is in `tests/gameFormat.test.ts`); variations follow after a comma. Use the traditional jiu-jitsu name: always Turtle, never "all fours". Back Control needs both hooks or a body triangle; everything about getting there is Back Taking. Half guard games that are mainly about passing start with Passing Half Guard. No source, number or level in the title.
- **Game text**: write the starting position out in full (never "Same as …") using one name per position. Do not list other names there: add them to `POSITION_SEARCH_NAMES` in `src/library.ts` so search still finds them. Leg entanglements use the ashi name in the title (Straight Ashi, Outside Ashi, Cross Ashi, Inside Ashi; 50/50 stands alone), and the eco name in the starting position ("straight entanglement", never "standard entanglement") and everywhere else in the text; the page turns it into the ashi name unless the coach switches to explained positions. Name the position, do not describe it. The grip on the heel is always called a false grip, never a heel hook grip or "capture the toes" (search knows both names); write "with one arm" when the hands are not connected. Each player gets a primary line (`winCondition`) that makes sense alone, because library cards show only that line. Every player is terminal or continuous (`winType`, per player): terminal players show **Wins by** (starting with an `-ing` word, e.g. "Making their hips touch the mat."), and continuous players show **Task** (imperative, e.g. "Stay behind both elbows."); never add the type, "until the round ends" or "as long as you can". `objective` is shown underneath as **Focus**: what the player should focus on. It is optional; leave it empty (`''`) when the primary line says it all, and never repeat the primary line there. `taskFocus` lists are only for older games. `Game.type` follows the players and is `mixed` when they differ (`src/winType.ts`). Leave out obvious rules such as switching roles; keep safety rules as a short constraint. When a grip is the win, end the win line with ", no finish" instead of adding a constraint.
- **Beginner friendly** is the only level label on games. It is the `beginner-friendly` tag (`src/beginnerFriendly.ts`) and means the game also suits beginners: a fixed start, low variability, no heel hook finish. `Game.level` stays stored for the session generator (`beginner` with the tag, otherwise `intermediate`). A class still has its own level.
- **Guide (Theory & Coaching)**: unified `Guide` tab with grouped `Theory` / `Coaching` rail on desktop and `<optgroup>` chapter picker on mobile; legacy `/theory` and `/coaching` paths redirect into it. One plain column: no search, article numbers, boxes or block labels. Quotes are set in “quotation marks”.
- **Class Builder**: no tab in the header; it opens from the + on Sessions (or Edit / a draft there), and closing it returns to Sessions. One centred page with no tabs: the class on top (title, details, one compact line per game), the games right under it, set larger than in the library. Publish stays in the sticky top bar, and the category tabs stay right under it, because a class takes games from several categories. When the class has scrolled away, a bar at the bottom lists it (`ClassLineup`), so nobody adds games blind. A new class needs nothing filled in: it is called “Thursday class” after its date until the coach writes a title (`titleForDate`), and starts at the level of the coach's last class. Date and level are plain text you can change; “Add focus” and “Add notes” are links until there is text. A game line shows its title, “Add cue”, minutes and remove; what is seldom used (adjust, pair) is under •••, and on a phone the cue and remove are there too. “Build today's class” on Home opens a new class directly. Adding a game must not move the game list on screen. No time totals or targets, and no "e.g." placeholders. The generator is experimental: a small, explained link after the games, never a main view or button.
- **Sessions**: saved-session browser beside the timeline on desktop, collapsible browser on mobile. Search and new session are icon buttons; the search field opens on demand.

### Mobile responsive

The shared layout primarily changes at `max-width: 768px`; individual features also use their own breakpoints, including the session workspace at `max-width: 800px`. Key mobile behaviours:

- Hamburger menu pinned to far right (`margin-left: auto`)
- Library: game details open in a dialog
- Guide: grouped chapter picker replaces the desktop rail
- Sessions: sticky browser toggle opens the saved-session list
- No horizontal overflow permitted (`overflow-x: clip` on html/body)

## Editing rules

### DO

- Make targeted edits — never rewrite the whole file for a small change.
- Update the tests that describe a behaviour when you change that behaviour on purpose, and `docs/game-finder.md` when the finder changes.
- Check responsive behaviour at `390 × 844` (iPhone 14) and `1440 × 1000` (desktop).
- Add new CSS classes to the relevant stylesheet (`src/index.css`, `src/sessions.css` or `src/seminars.css`), not inline styles (except for genuinely one-off dynamic values).
- Keep `sessionGenerator.ts` and `suggestionEngine.ts` pure — no React imports, no side effects.

### DON'T

- **Never use `replace_all: true` on JSX patches** — the fuzzy matcher can eat closing tags. Always include enough surrounding context for a unique match.
- **Don't add npm dependencies** without explicit approval. Preserve the declared React, dnd-kit, and Drizzle dependencies.
- **Don't add emoji to button text or game titles.**
- **Don't use `position: absolute` inside `overflow: auto` containers** — it clips. Use `position: fixed` with mouse coordinates for popups.
- **Don't call React hooks (`useState`, `useMemo`, `useEffect`) at module scope** — only inside function components.
- **Don't put `transform`, `filter`, or `perspective` on a parent of a `position: fixed` element** — it creates a new containing block.

## Data model quick reference

```typescript
interface Game {
  id: string; title: string; category: string /* '' = none */; source: string;
  level: string; type: string; startingPosition: string;
  players: PlayerRole[]; constraints: string[];
  taskFocus?: string[];
  roundOutcome?: string; progressionNotes?: string;
  designRationale?: string; tags: string[];
  skills: Skill[]; progression: Progression | null;
  sourceUrl?: string | null;
}

type Skill = 'connection' | 'distance' | 'destabilize' | 'segment' | 'isolate' | 'immobilize';
```

When adding fields to `Game` or any interface, update **every** construction site (`as Game`, `: Game =`, GameForm, seed data) or the build fails with TS2739. For `Game`, also add the field to `GAME_KEYS` and the validators in `sharedGames.ts` and `sharedGameDrafts.ts`, and to `cloneGame`: the API rejects unknown keys, and drafts silently drop fields that are not cloned.

## Verifying changes

1. `npm run build`, then `npm test` — both must pass
2. Check at 1440×1000 (desktop) and 390×844 (mobile)
3. Navigate to the affected page and at least one other page to confirm no regressions
4. If touching the library, verify list→detail, search, the full archive, and the Class Builder
5. If touching responsive CSS, verify `overflow-x` is not triggered
