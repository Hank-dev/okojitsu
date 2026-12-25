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
- If a `ubs` pre-commit scan is installed, it cannot pass `tests/visualContract.test.mjs` (the scan hangs) or `tests/builderFinder.test.ts` (flags the `new Function` test harness). Commit those two separately, and ask before using `--no-verify`.

## Architecture

### File map

| File | Responsibility |
|---|---|
| `src/App.tsx` | Navigation, account, shared games/sessions state and polling; Home, Memes and the draft start panel. |
| `src/LibraryPage.tsx` | Game Library: finder, game dialog and admin game drafts. |
| `src/BuilderPage.tsx`, `src/GamePicker.tsx`, `src/PlanningTools.tsx` | Class Builder: session form and slots; "Add games" list; session generator and suggestions. |
| `src/GameForm.tsx`, `src/GameDetail.tsx` | Live game-draft editor and game details. |
| `src/library.ts`, `src/gameObjectives.ts` | Catalogue filters, session usage and objective labels used by game details and the editor. |
| `src/api.ts` | The only client for the Worker API (`api()` plus typed helpers, `gameDrafts`, `sessionDrafts`). |
| `src/router.ts` | Page paths and URL parsing. |
| `src/ResourcesPage.tsx`, `src/data/resources.json` | Resources page and its links. |
| `src/SeminarsPage.tsx`, `src/seminars.ts`, `src/seminars.css`, `src/data/seminars.json` | Seminar view: chronological seminar games, instructor notes, Q&A, timestamps, and Class Builder handoff. |
| `src/GameDetailDialog.tsx` | Shared game-detail dialog with focus, Escape, and scroll-lock handling. |
| `src/GameFinder.tsx` | Library and Class Builder finder UI: Simplified (default) and Econaut (see `docs/game-finder.md`). |
| `src/finderKeyboard.ts` | Arrow keys, Enter and Escape in the finder. It finds buttons by their CSS class: update its selectors when a finder class is renamed. |
| `src/gameFinder.ts`, `src/finderGroups.ts` | **Pure logic** for the finder index (placements, families, version ladder) and reviewed placements for turtle, back, submissions, whole-space and stand-up games. |
| `src/finderPlace.ts` | List of all subcategories, and reading/saving the one picked by hand in the game editor. |
| `src/seriesPlaces.ts`, `src/SeriesOverview.tsx` | The numbered series, the subcategory an admin picked for a whole series, and the card that opens from a series title. |
| `src/finderCuration.ts`, `src/retiredGames.ts` | Declarative curation: Simplified sections, aliases, exclusions, Econaut extras, and retired seed games. |
| `src/primaryPosition.ts` | Lightweight engagement label for Sessions, so that page does not bundle the finder. |
| `src/SessionsPage.tsx` | Saved-session browser, timeline, and class runner. |
| `src/sessionTimer.ts`, `src/timerAlerts.ts`, `src/timerWorker.ts`, `public/audio/` | Class timer state, alert sounds (MP3 with a Web Audio fallback) and background ticks. |
| `src/GuidePage.tsx`, `src/FieldManualPage.tsx`, `src/fieldManual.ts` | Unified Guide page (grouped Theory and Coaching chapters), article reader, internal links, and block presentation logic. |
| `src/AccountPage.tsx` | Account setup, sign-in, and user administration. |
| `src/index.css`, `src/themes.css`, `src/sessions.css` | Design tokens, theme overrides, shared/component styles, and responsive rules. No preprocessor. |
| `src/theme.ts` | Theme list, default and persistence (`okojitsu:theme` + `?theme=` override). |
| `src/gameCatalogue.ts` | Seed game catalog and legacy-game normalization. |
| `src/draftNavigation.ts` | Saves pending draft changes before leaving the editor. |
| `src/useLiveDraft.ts` | Live draft editing, autosave and server synchronization for game and session drafts. |
| `src/usePolling.ts` | Interval/focus/online refresh used for account, games and draft lists. |
| `src/server/` | Worker API routes (`worker.ts`), password authentication, and D1-backed stores. |
| `db/schema.ts`, `drizzle/` | Database schema and additive migrations. |
| `src/types.ts` | TypeScript interfaces (`Game`, `SessionPlan`, `PlayerRole`, `Skill`, `Progression`) and metadata constants (`CATEGORY_META`, `LEVEL_META`, `TYPE_META`, `SKILL_META`, `SKILL_ORDER`). |
| `src/sessionGenerator.ts` | **Pure logic** — deterministic session generator. No React imports. Exports `generateSession(games, options)`. |
| `src/suggestionEngine.ts` | **Pure logic** — complementary game suggestions. No React imports. Exports `getSuggestions(slotGameIds, games)`. |
| `src/OriginalGameText.tsx`, `src/data/originalGameTexts.json`, `src/data/formerGameTitles.json` | Wording from before `docs/game-format.md`: the closed "Original text" section on a game, and old titles for search. |
| `src/data/games.json` | Seed game definitions. Shared overrides and custom games come from the API. |
| `src/data/theory-full.json` | Theory articles (parsed from source document). |
| `src/data/coaching-full.json` | Coaching articles. |

### Finder and categories

- Five engagements: **Standing, Guarded** (Guard player | Passer), **Pinning & Finishing, Legs, Whole Space**. The ids are `FinderPositionId` in `src/gameFinder.ts`.
- `Game.category` is a stored key (`guard-passing`, `leg-locks`, …), not an engagement. `getFinderPlacements` maps a game to its engagement and problem.
- `category` may be `''`. Those games, and games in custom categories, are listed under Whole Space as "Other games" and are never used as Whole Space rounds by the generator.
- `getPrimaryPositionId` must agree with `getPrimaryFinderPosition` for every seed game; add an override in `primaryPosition.ts` when a placement changes. `tests/performance.test.ts` checks this.
- A subcategory picked in the game editor (`getPickedPlace` in `src/finderPlace.ts`) wins over every curation table. Never change the ids in `FINDER_PLACES`: they are saved with games and series. A new or renamed problem or section needs its row there.
- Curate by editing `finderCuration.ts` and `retiredGames.ts`, not by deleting games from `games.json`: saved sessions still refer to them.
- Vite precomputes the seed catalogue and its placements at build time (`vite.config.ts`). Tests classify at runtime, so check the built app too when placement code changes.
- Shared games from D1 override seed games with the same id. A change to `games.json` does not show for a game with an override.

### Themes

Set with `data-theme` and listed in `src/theme.ts`. Offered: `coal` ("Coal", dark, **default**), `stone` ("Stone", its light twin), `nordic-cobalt` ("Blue") and `eco-autism` ("Eco-Autism"). `leica-vermilion` ("Orange") and `vercel-light` ("Light") are hidden: their CSS stays, and a saved choice of either falls back to the default. Base tokens are at `:root` in `src/index.css`, overrides in `src/themes.css`. Use tokens (`--bg-*`, `--text-*`, `--accent`, `--font-sans`, `--font-display`, `--font-mono`), never raw colours or font names, and check a light and a dark theme.

### UI conventions

- **No emoji on game titles, button labels, or home buttons.** Emoji is allowed only on category tabs and meme content.
- **Keep it plain.** No decorative labels, index numbers, counts, level tags or card blurbs that do not help a coach choose or run a game.
- **No hardcoded counts** anywhere (e.g., "161 games") — always compute from data.
- **Session actions**: editing offers Edit this session or Copy & edit; deletion is in the three-dot menu.
- **Game library**: the first visit in a browser session shows one card per category, name only; after that it reopens in the last category (`sessionStorage`). A category starts in its uppermost subcategory; the next ones fade in while scrolling, and the rail follows along and scrolls, it does not filter. Game cards open a full game-detail dialog on desktop and mobile.
- **Create game**: category choices use the library's names and order, and category is optional.
- **Game text**: follow `docs/game-format.md` (Eirik's format): `Position — What You Do`, then start, task, "Wins by", constraints and task focus. A player who cannot win (a continuous or holding task) gets no "Wins by"; never invent one. All Simplified games use it, and so do the games from Eirik's collection marked “E” (under review, see `docs/game-finder.md`); the other Econaut games still have the older style, where the objective says how that player wins. Never drop what a coach wrote when rewriting: move it to the right field and keep the old wording in `originalGameTexts.json`.
- **Guide (Theory & Coaching)**: unified `Guide` tab with grouped `Theory` / `Coaching` rail on desktop and `<optgroup>` chapter picker on mobile; legacy `/theory` and `/coaching` paths redirect into it. One plain column: no search, article numbers, boxes or block labels. Quotes are set in “quotation marks”.
- **Class Builder**: no tab in the header; it opens from the + on Sessions (or Edit / a draft there), and closing it returns to Sessions. One centred page with no tabs: the class on top (title, details, one compact line per game), the games right under it, set larger than in the library. Publish stays in the sticky top bar. When the class has scrolled away, a bar at the bottom lists it (`ClassLineup`), so nobody adds games blind. Adding a game must not move the game list on screen. No time totals or targets, and no "e.g." placeholders. The generator is experimental: a small, explained link after the games, never a main view or button.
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
  subcategories?: string[]; taskFocus?: string[];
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
4. If touching the library, verify list→detail, search, and both Simplified and Econaut
5. If touching responsive CSS, verify `overflow-x` is not triggered
