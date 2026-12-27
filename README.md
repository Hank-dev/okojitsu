# ØkoJitsu 4Lyfe

Ecological jiu-jitsu coaching app — browse a library of [CLA (Constraints-Led Approach)](https://en.wikipedia.org/wiki/Constraints-led_approach) games, build training sessions, and study the theory behind ecological dynamics on the mats.

> *"Exposure and opportunity. You want to expose yourself to the problem. And whatever game you create needs to give you an opportunity to solve it."*
> — Greg Souders

## Features

- **Game Library** — browse by engagement and subcategory, or search. **Full archive (Econaut)**, at the bottom right, also shows the games outside the library; admins can add one from there
- **Class Builder** — manually compose sessions game-by-game, or use the built-in **Smart Session Generator** that assembles a progression-balanced class automatically
- **Adjust a session game** — choose Adjust game in the builder to change its title, type, starting position, player tasks, how each player wins, constraints, focus or rationale. Save to this session keeps the library original unchanged. Admins can also choose Save to session and update library, then confirm, to permanently update the original shared game from the same editor. This saves the session draft first and preserves the instructions in previously saved sessions, including their timings and notes. A changed library game or an open library editing draft prevents an overwrite; resolve the draft and reopen the adjustment editor to retry. Use library version restores the current library instructions. Create as new game still opens a separate draft for review and publishing. Publish the session to make the plan available in Sessions and Run class.
- **Sessions** — save, copy, and edit training plans across devices; private drafts and published sessions are stored in the server's D1 database
- **Run class** — open a saved session into a full-screen teaching view with player tasks, constraints, coach cues and a persistent game timer. Start/pause/resume, add a minute, reset, and move between games. Desktop includes the class agenda; mobile keeps the timer and navigation below the scrolling instructions. Timers open paused and never advance games automatically. Screen wake lock is requested while the view is open when supported.
- **Theory** — long-form articles covering ecological dynamics, CLA principles, and the invariant skill framework (connection → distance → destabilize → segment → isolate → immobilize)
- **Coaching** — coaching methodology notes and practice design guidance
- **Resources** — curated links to Greg Souders / Standard Jiu-Jitsu content, CLA literature, and podcasts
- **Memes** — because training should be fun

## Tech Stack

- **React 19** + **TypeScript** + **Vite 6**
- dnd-kit for accessible session-game reordering; Drizzle ORM for the Cloudflare Worker API's D1 stores
- Pure CSS (no framework) — Night Dojo dark theme
- `sessionGenerator.ts` — deterministic session generation algorithm
- `suggestionEngine.ts` — complementary-game suggestion engine (progression, balance, skill match, role flip)
- Data sourced from Greg Souders' Standard Jiu-Jitsu methodology and CLA literature

## Getting Started

### Coach accounts

Visitors can browse the public library and published sessions. Personal accounts use
an ØkoJitsu email and password. Open registration
creates active coach accounts only. Coaches can immediately create their own sessions.
Only the active owner administrator (the address in the `OWNER_EMAIL` secret) can grant admin
rights, change admin access, or reset admin passwords. This address is reserved from
public registration. Email ownership is not automatically verified; the owner must
confirm the person before granting administrator access. There is no two-factor
authentication or automated email delivery. Admins may also create private, expiring
setup links under **Users and administrators** and send them directly to new users.
Opening the link lets the user choose a password. Admins can issue a fresh link as a password
reset. Coaches create private drafts, publish sessions, copy other sessions, and
edit/delete their own sessions. Admins also manage the shared game library,
categories, all sessions and drafts, and user access.

The owner account (the `OWNER_EMAIL` address) already exists in production. The last
active password-enabled admin cannot be disabled or demoted, and the owner must remain an
active administrator. The owner email identifies the protected account; no passwords are
embedded in source.

**Owner password recovery.** There is no email delivery, so the owner recovers access
with a one-time setup link written straight into D1:

```bash
TOKEN=$(openssl rand -hex 32)
HASH=$(printf %s "$TOKEN" | sha256sum | cut -d' ' -f1)
EXPIRES=$(( $(date +%s) * 1000 + 3600000 ))   # one hour
npx wrangler d1 execute okojitsu --remote --command "INSERT INTO account_invites (token_hash, account_id, expires_at) SELECT '$HASH', id, $EXPIRES FROM accounts WHERE lower(trim(email)) = lower('OWNER EMAIL HERE') ON CONFLICT(account_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at"
echo "https://okojitsu.hanky.workers.dev/?account=1#invite=$TOKEN"
```

Open the printed link and choose a new password; the link works once.

Existing ownerless sessions and drafts remain admin managed. A copied session gets
the copying coach as its owner. Drafts remain visible only to their owner and admins.
Role changes and deactivation are checked from D1 on every API request. Published
session author names are public; account email addresses are only returned to the
account holder and admins. Passwords are stored as salted scrypt hashes. Session
and invitation tokens are random, stored only as hashes, expire automatically, and
are revoked when an account is disabled or its password changes. Outstanding setup
and reset links are also revoked on role changes, so a coach link cannot become
an administrator reset credential after promotion.

Database changes are additive Drizzle migrations, applied by `npm run deploy`.
Run `npm run test:accounts` for invitation, password, ownership, access revocation,
and permission regression tests.

### Local development

```bash
npm install
npm run dev      # dev server at http://localhost:3099
npm run build    # production build to dist/
npm test         # complete regression suite, including build-output checks
npm run preview  # preview production build
```

## Project Structure

```
src/
├── App.tsx              # Navigation, account, shared games/sessions state, small pages
├── LibraryPage.tsx      # Game finder, details and admin drafts
├── BuilderPage.tsx      # Class Builder session form (GamePicker.tsx sidebar, PlanningTools.tsx)
├── GameForm.tsx         # Live game-draft editor
├── GameDetail.tsx       # Game card and full game details
├── library.ts           # Search names, catalogue merging and session usage
├── api.ts               # Same-origin client for the Worker API
├── useLiveDraft.ts      # Live draft editing and synchronization (games and sessions)
├── usePolling.ts        # Refresh on an interval, on focus and when back online
├── SessionsPage.tsx     # Session browser and timeline
├── RunClass.tsx         # Class runner with its timer
├── FieldManualPage.tsx  # Theory and coaching article reader
├── AccountPage.tsx      # Sign-in, account and user administration
├── index.css            # Shared styles, design tokens, and responsive rules (fonts.css: self-hosted fonts)
├── sessions.css         # Session workspace and runner styles
├── sessionGenerator.ts  # Smart session generator (pure logic, no React)
├── suggestionEngine.ts  # Game suggestion engine (pure logic, no React)
├── server/              # Worker routes, authentication, and D1 stores
└── data/
    ├── games.json       # Seed CLA game definitions
    ├── theory-full.json # Theory article content
    ├── coaching-full.json # Coaching article content
    ├── resources.json   # Resources page links
    └── games-meta.json  # Game metadata
```

Database tables are defined in `db/schema.ts`; additive migrations live in `drizzle/`.
The API owns shared games, categories, sessions, drafts, and accounts.

## Design System

- **Background:** `#000000` (pure black)
- **Accent:** `#00ec83` (Signal green) — used sparingly for primary actions and active states
- **Fonts:** DM Sans (body), DM Serif Display (headings), JetBrains Mono (metadata/labels)
- **Mobile:** chapter picker for Theory and Coaching, collapsible session browser, and full game-detail dialogs

## Data Model

Each game follows the `Game` interface in `src/types.ts`:

- `players[]` with role, primary line (`winCondition`, with `winType`: terminal, shown as "Wins by", or continuous, shown as "Task"), optional focus (`objective`, shown as "Focus"), and constraints
- `skills[]` mapped to the six CLA invariants
- `progression` chain linking related games in a sequence
- `category` (may be empty: listed under Whole Space → Other games), `level` (beginner, intermediate, advanced, all-levels), and `type` (continuous, terminal, mixed)
- `roundOutcome` for shared win/reset rules and `progressionNotes` for coaching and scaling

## Standard JJ workbook import

The Games sheet in **@Standard JJ — Greg Souders Knowledge Base.xlsx** contains
863 game rows. The import adds 855 games and maps 8 reviewed equivalent rows
to existing games or another source row. It preserves source tasks, outcomes,
setups, rationale, topic tags, format and progression notes. Existing game
definitions, published overrides and saved sessions are retained.

Difficulty follows the workbook, with mixed ranges mapped to the upper endpoint
and their original labels retained in the audit. Categories, skill tags and game
types are inferred from the source tasks. Coaches can edit these in the normal
game editor. The library and session builder support all four difficulty values;
generation never widens a beginner room into harder games.

75 new ladders use exact same-source/title links from the Progressions sheet or
the eight explicitly curated sequences documented in the audit. Unresolved or
branching source links are retained in the audit; they do not become guessed
next-game links. Library results load in batches for the larger catalogue.

To repeat the import from the original workbook (Python standard library only):

```bash
python3 scripts/import-standard-jj.py /absolute/path/to/workbook.xlsx
```

The command is idempotent and updates seed data and computed counts. The source
row mapping, original grades, equivalence decisions and ladder evidence are in
`docs/standard-jj-import.json`. Runtime shared overrides continue to take
precedence over seed definitions.

The independent source audit is repeatable with:

```bash
python3 scripts/audit-standard-jj.py /absolute/path/to/workbook.xlsx docs/standard-jj-fidelity-audit.json
```

It checks original XLSX cells using a separate reader, all row mappings, tasks,
outcomes, grades, setup expansions, source progression edges and unchanged
existing games. It establishes fidelity to the workbook, not authenticity against
the original recordings. Nine source records contain role/outcome ambiguities or
conflicting grades: these have a visible review label and are excluded from
automatic generation and suggestions. Source rules/progression notes stay visible
in class mode rather than being hidden inside the coaching disclosure. The eight
curated ladders are explicitly labelled as coach sequences.

## Acknowledgements

Theory and games are derived from the teachings of **Greg Souders** ([Standard Jiu-Jitsu](https://standardjiujitsu.com)) and the broader CLA / ecological dynamics research community. See the Resources page in-app for full references.

## License

Private project.
