# AGENTS.md — ØkoJitsu

> Instructions for AI coding agents working in this repository.

## Project overview

ØkoJitsu is a React app for ecological jiu-jitsu coaching, with a Cloudflare Worker API and D1 database. Sessions, live drafts, custom games, categories and coach accounts are server-backed.

Accounts use application-owned email/password authentication. Open registration creates active coaches; admins can also create private, expiring setup links. Only the active owner administrator can grant administrative access. Roles are `coach`/`admin` and status is `pending`/`active`/`disabled`. Enforce ownership and membership on the server for every write and private draft read. Never grant admin access from an email, browser state, request headers, or open registration. See README.md for owner password recovery.

## Tech stack

- **React 19** + **TypeScript** (strict mode) + **Vite 6**
- Pure CSS in `src/index.css`, `src/themes.css`, `src/sessions.css`, and `src/seminars.css` — no Tailwind, no CSS-in-JS, no styled-components
- Tests use Node's test runner, with `tsx` where needed; account tests use real SQLite and all Drizzle migrations.
- Preserve dependencies declared in package.json, including React, dnd-kit and Drizzle.

## Build & run

```bash
npm install        # install deps
npm run dev        # dev server — http://localhost:3099
npm run build      # tsc -b && vite build → dist/
npm run preview    # preview production build
```

The build runs `tsc -b` first — any TypeScript error fails the build. Always verify with `npm run build` after changes.

## Architecture

### File map

| File | Responsibility |
|---|---|
| `src/App.tsx` | Navigation, account, shared games/sessions state and polling; Home, Memes and the draft start panel. |
| `src/LibraryPage.tsx` | Game Library: finder, subcategory and series views, game dialog, admin game drafts. |
| `src/BuilderPage.tsx`, `src/GamePicker.tsx`, `src/PlanningTools.tsx` | Class Builder: session form and slots; "Add Games" sidebar; session generator and suggestions. |
| `src/GameForm.tsx`, `src/GameDetail.tsx`, `src/TaxonomyManager.tsx` | Live game-draft editor; game card and details; admin category organizer. |
| `src/browseFilters.ts`, `src/BrowseControls.tsx` | Category, objective, start and series filters shared by the Library and the Builder sidebar. |
| `src/api.ts` | The only client for the Worker API (`api()` plus typed helpers, `gameDrafts`, `sessionDrafts`). |
| `src/ResourcesPage.tsx`, `src/data/resources.json` | Resources page and its links. |
| `src/SeminarsPage.tsx`, `src/seminars.ts`, `src/seminars.css`, `src/data/seminars.json` | Seminar view: chronological seminar games, instructor notes, Q&A, timestamps, and Class Builder handoff. |
| `src/StandardSessionsPage.tsx`, `src/standardSessions.ts`, `src/data/standard-sessions.json` | Standard Sessions: recorded Standard JJ classes (lazy-loaded) with their games; session-only games are not in the library. |
| `src/CandidateGamesPage.tsx`, `src/data/candidate-games.json` | Under Review: games being considered for the library, kept out of it until checked for redundancy. |
| `src/GameDetailDialog.tsx` | Shared game-detail dialog with focus, Escape, and scroll-lock handling. |
| `src/GameFinder.tsx` | Library's default view: position → problem → game families (see `docs/game-finder.md`). |
| `src/finderIndex.ts`, `src/finderGroups.ts` | **Pure logic** for the finder index (placements, families, version ladder) and reviewed placements for turtle, back, submissions, whole-space and stand-up games. |
| `src/SessionsPage.tsx` | Saved-session browser, timeline, and class runner. |
| `src/FieldManualPage.tsx` | Theory and coaching article reader. |
| `src/AccountPage.tsx` | Account setup, sign-in, and user administration. |
| `src/index.css`, `src/themes.css`, `src/sessions.css` | Design tokens, theme switcher (`vercel-dark`, `vercel-light`, `nordic-cobalt`, `graphite`), shared/component styles, and responsive rules. No preprocessor. |
| `src/theme.ts` | Persisted 4-theme mode helper (`okojitsu:theme` + `?theme=` override). |
| `src/gameCatalogue.ts` | Seed game catalog and legacy-game normalization. |
| `src/draftNavigation.ts` | Saves pending draft changes before leaving the editor. |
| `src/useLiveDraft.ts` | Live draft editing, autosave and server synchronization for game and session drafts. |
| `src/usePolling.ts` | Interval/focus/online refresh used for account, games and draft lists. |
| `src/server/` | Worker API routes (`worker.ts`), password authentication, and D1-backed stores. |
| `db/schema.ts`, `drizzle/` | Database schema and additive migrations. |
| `src/types.ts` | TypeScript interfaces (`Game`, `SessionPlan`, `PlayerRole`, `Skill`, `Progression`) and metadata constants (`CATEGORY_META`, `LEVEL_META`, `TYPE_META`, `SKILL_META`, `SKILL_ORDER`). |
| `src/sessionGenerator.ts` | **Pure logic** — deterministic session generator. No React imports. Exports `generateSession(games, options)`. |
| `src/suggestionEngine.ts` | **Pure logic** — complementary game suggestions. No React imports. Exports `getSuggestions(slotGameIds, games)`. |
| `src/data/games.json` | Seed game definitions. Shared overrides and custom games come from the API. |
| `src/data/theory-full.json` | Theory articles (parsed from source document). |
| `src/data/coaching-full.json` | Coaching articles. |

### Design tokens

Base tokens live at `:root` in `src/index.css` (lifted Graphite Green), with Vercel Geist Dark (default), Vercel Geist Light, and Nordic Cobalt overrides in `src/themes.css` toggled via `data-theme` (`src/theme.ts`):

```css
/* Default active theme: vercel-dark (Geist monochrome) */
--bg-primary: #000000;      /* #fafafa in light, #191f2c in cobalt, #181b21 in graphite */
--accent: #ededed;          /* #171717 in light, #5e9eff in cobalt, #27d990 in graphite */
--font-sans: 'Geist';       /* 'DM Sans' in cobalt/graphite */
--font-display: 'Geist';    /* 'Outfit' in cobalt, 'Plus Jakarta Sans' in graphite */
--font-mono: 'Geist Mono';  /* 'JetBrains Mono' in cobalt/graphite */
```

### UI conventions

- **No emoji on game titles, button labels, or home buttons.** Emoji is allowed only on category tabs and meme content.
- **No hardcoded counts** anywhere (e.g., "161 games") — always compute from data.
- **Session actions**: editing offers Edit this session or Copy & edit; deletion is in the three-dot menu.
- **Game library**: cards open a full game-detail dialog on desktop and mobile.
- **Theory and Coaching**: chapter rail on desktop, chapter picker on mobile.
- **Sessions**: saved-session browser beside the timeline on desktop, collapsible browser on mobile.

### Mobile responsive

The shared layout primarily changes at `max-width: 768px`; individual features also use their own breakpoints, including the session workspace at `max-width: 800px`. Key mobile behaviours:

- Hamburger menu pinned to far right (`margin-left: auto`)
- Library: game details open in a dialog
- Theory/Coaching: chapter picker replaces the desktop rail
- Sessions: sticky browser toggle opens the saved-session list
- No horizontal overflow permitted (`overflow-x: clip` on html/body)

## Editing rules

### DO

- Use the `patch` tool for targeted edits — never rewrite the whole file for a small change.
- Always run `npm run build` after changes to verify TypeScript compiles.
- Check responsive behaviour at `390 × 844` (iPhone 14) and `1440 × 1000` (desktop).
- Add new CSS classes to the relevant stylesheet (`src/index.css` or `src/sessions.css`), not inline styles (except for genuinely one-off dynamic values).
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
  id: string; title: string; category: string; source: string;
  level: string; type: string; startingPosition: string;
  players: PlayerRole[]; constraints: string[];
  designRationale?: string; tags: string[];
  skills: Skill[]; progression: Progression | null;
  sourceUrl?: string | null;
}

type Skill = 'connection' | 'distance' | 'destabilize' | 'segment' | 'isolate' | 'immobilize';
```

When adding fields to `Game` or any interface, update **every** construction site (`as Game`, `: Game =`, GameForm, seed data) or the build fails with TS2739.

## Verifying changes

1. `npm run build` — must pass with zero TypeScript errors
2. Check at 1440×1000 (desktop) and 390×844 (mobile)
3. Navigate to the affected page and at least one other page to confirm no regressions
4. If touching the library, verify both list→detail flow and category/skill filters
5. If touching responsive CSS, verify `overflow-x` is not triggered
