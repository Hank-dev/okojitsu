import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const css = readFileSync('src/index.css', 'utf8')
const sessionsCss = readFileSync('src/sessions.css', 'utf8')
const reader = readFileSync('src/FieldManualPage.tsx', 'utf8')
const sessionsPage = readFileSync('src/SessionsPage.tsx', 'utf8')
const timerAlerts = readFileSync('src/timerAlerts.ts', 'utf8')
const source = name => readFileSync(`src/${name}.tsx`, 'utf8')
const builder = source('BuilderPage') + source('GamePicker')
const library = source('LibraryPage')
const gameForm = source('GameForm')
const app = ['App', 'LibraryPage', 'BuilderPage', 'GamePicker', 'GameForm', 'GameDetail', 'GuidePage'].map(source).join('\n')
const types = readFileSync('src/types.ts', 'utf8')
const games = JSON.parse(readFileSync('src/data/games.json', 'utf8'))

test('uses layered Graphite Studio surface tokens', () => {
  assert.match(css, /--bg-primary:\s*#181b21;/i)
  assert.match(css, /--bg-secondary:\s*#1e222a;/i)
  assert.match(css, /--bg-card:\s*#242933;/i)
  assert.match(css, /--bg-elevated:\s*#2c323f;/i)
})

test('locks the Graphite Studio palette and ecological emerald accent', () => {
  assert.match(css, /--text-primary:\s*#f5f7fa;/i)
  assert.match(css, /--text-secondary:\s*#b4bcc9;/i)
  assert.match(css, /--accent:\s*#27d990;/i)
  assert.match(css, /--field-note:\s*#e0c57e;/i)
})

test('does not add generic field-reference text beneath manual images', () => {
  assert.doesNotMatch(reader, /<figcaption>Field reference<\/figcaption>/)
})

test('sets quoted passages in quotation marks without labels', () => {
  assert.match(reader, /<blockquote className="manual-quote"><p>“\{parseInlineMd\(text(?:, onInternalLink)?\)\}”<\/p>/)
  assert.doesNotMatch(reader, /<span>(?:Quote|Field note|Reference|Principle|Constraint)<\/span>/)
})

test('keeps article navigation free of numbers, progress bars and search', () => {
  assert.doesNotMatch(reader, /padStart|field-manual-chapter-index|manual-article-index|progressbar/)
  assert.doesNotMatch(reader, /search/i)
  assert.doesNotMatch(css, /field-manual-search/)
})

test('includes responsive, focus, and reduced-motion contracts', () => {
  assert.match(css, /\.field-manual-mobile/)
  assert.match(css, /\.field-manual-chapter:focus-visible/)
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/)
})

test('locks mobile header controls to 44px touch targets', () => {
  assert.match(css, /@media\s*\(max-width:\s*768px\)[\s\S]*?\.hamburger\s*\{[^}]*width:\s*44px[^}]*height:\s*44px[^}]*min-height:\s*44px/)
  assert.match(css, /@media\s*\(max-width:\s*768px\)[\s\S]*?\.admin-control\s*\{[^}]*min-height:\s*44px/)
})

test('class-builder Add Games uses the Simplified finder with Econaut tucked into the footer', () => {
  const finderSource = source('GameFinder')
  assert.match(app, /<BuilderPage[\s\S]*?games=\{allGames\}/)
  assert.match(builder, /<GameFinder[\s\S]*?savantGames=\{allSavantGames\}/)
  assert.doesNotMatch(finderSource, /finder-depth-switch|finder-depth-guide|aria-label="Finder depth"/)
  assert.match(finderSource, /className="finder-depth-footer"[\s\S]*?Full archive \(Econaut\)/)
  assert.doesNotMatch(finderSource, /Eco Savant/)
  assert.match(css, /@media\s*\(max-width:\s*768px\)[\s\S]*?\.finder-mobile-problem-bar\s*\{\s*display:\s*flex;\s*\}/)
  assert.doesNotMatch(builder, /builder-browse-by/)
  assert.doesNotMatch(library, /atlas-browse-by/)
})

test('locks parent builder controls while a nested game form is open or a session is publishing', () => {
  assert.match(builder, /const locked = Boolean\(activeDraft\) \|\| Boolean\(adjustingGame\) \|\| isSavingSession/)
  assert.match(builder, /<div className="builder-main" inert=\{locked\}>/)
  assert.match(builder, /<GamePicker [^>]*inert=\{locked\}/)
  assert.match(builder, /<aside className="builder-sidebar" id="builder-add-games" aria-label="Add games" inert=\{inert\}>/)
  assert.match(builder, /\{adjustingGame && <SessionGameEditor[\s\S]*?\{activeDraft && <GameForm/)
})

test('lets coaches create and add a published game from the Class Builder', () => {
  assert.match(app, /<BuilderPage[\s\S]*?onRefreshGames=\{refreshSharedGames\}/)
  assert.match(builder, /Create game/)
  assert.match(builder, /gameDrafts\.create\(createBlankGameDraft\(`draft-\$\{crypto\.randomUUID\(\)\}`\)\)/)
  assert.match(builder, /await onRefreshGames\(\)/)
  assert.match(builder, /\{ gameId: game\.id, duration: 6 \}/)
  assert.match(builder, /activeDraft && <GameForm/)
  assert.match(css, /\.atlas-head-actions > button\.atlas-create\s*\{/)
})

test('lets the new game form create a category with a name and emoji', () => {
  assert.match(gameForm, /Create new category/)
  assert.match(gameForm, /Category name/)
  assert.match(gameForm, /Emoji/)
})

test('requires a win condition and shows task focus only when a player has one', () => {
  assert.match(gameForm, /Every player needs a win condition\. Task focus is optional/)
  assert.match(gameForm, /htmlFor=\{`gf-task-objective-\$\{index\}`\}>Task focus \(optional\)<\/label>/)
  assert.doesNotMatch(gameForm, /id=\{`gf-task-objective-\$\{index\}`\}[^\n]*required/)
  assert.match(gameForm, /htmlFor=\{`gf-win-condition-\$\{index\}`\}>\{winLabel\(getWinType\(game, index\)\)\}<\/label>/)
  assert.match(gameForm, /id=\{`gf-win-condition-\$\{index\}`\}[^\n]*required/)
  assert.match(gameForm, /id=\{`gf-win-type-\$\{index\}`\}[^\n]* required>/)
  for (const view of [source('GameDetail'), source('SeminarsPage'), sessionsPage]) assert.match(view, />\{winLabel\(winType\)\}<\/span>/)
  for (const view of [source('GameDetail'), source('SeminarsPage'), sessionsPage]) {
    assert.match(view, /getTaskFocusLines\(game, i(?:ndex)?\)/)
    assert.match(view, /taskFocus\.length > 0 && [\s\S]{0,200}?>Task focus<\/span>/)
    assert.doesNotMatch(view, /Task objective/)
  }
  assert.doesNotMatch(sessionsPage, /Win condition|Success condition/)
})

test('edits shared game constraints and keeps session-browser rows from shrinking', () => {
  assert.match(gameForm, /htmlFor="game-shared-constraints">Shared constraints/)
  assert.match(gameForm, /beginField\('constraints'\)/)
  assert.match(gameForm, /updateField\('constraints',[\s\S]*?filter\(Boolean\)\)/)
  assert.match(sessionsCss, /\.sessions-browser-item\s*\{[^}]*flex:\s*0 0 auto;[^}]*min-height:\s*56px;/s)
})

test('requires a session date and shows focus in the session browser', () => {
  assert.match(builder, /id="session-date" type="date" required/)
  assert.match(builder, /const field = \(path: 'title' \| 'date' \| 'level' \| 'focus' \| 'notes'\) => \(\{\s*onFocus: \(\) => liveDraft\.beginField\(path\)/)
  assert.match(builder, /value=\{date\.slice\(0, 10\)\} \{\.\.\.field\('date'\)\}/)
  assert.match(sessionsPage, /sessions-browser-focus/)
  assert.match(sessionsPage, /sortSessionsByDateDescending|formatSessionDate/)
})

test('labels games only as Beginner friendly, while a class keeps its level', () => {
  assert.ok(games.length > 0)
  assert.ok(games.every(game => ['beginner', 'intermediate', 'advanced', 'all-levels'].includes(game.level)))
  assert.match(types, /['"]intermediate['"]\s*:/)
  assert.match(types, /['"]advanced['"]\s*:/)
  assert.match(app, /Object\.entries\(LEVEL_META\)\.map/)
  for (const name of ['GameDetail', 'SeminarsPage', 'GameForm', 'SessionGameEditor']) assert.doesNotMatch(source(name), /LEVEL_META/)
  assert.doesNotMatch(sessionsPage, /LEVEL_META\[(?:game|runGame)\.level\]/)
  assert.match(source('GameDetail'), /isBeginnerFriendly\(game\) && <span/)
})

test('does not publish the Hidden Logic theory article', () => {
  const guidePage = source('GuidePage')
  assert.match(guidePage, /const THEORY_FULL = \(theoryFullData as ManualArticle\[\]\)\.filter\(article => article\.id !== 'hidden-logic'\)/)
  assert.match(guidePage, /<FieldManualPage\s+sections=\{GUIDE_SECTIONS\}/)
})

test('connects the class UI to the shared session service', () => {
  assert.match(app, /from ['"]\.\/api['"]/)
  assert.match(app, /fetchSharedSessions\(\)/)
  assert.match(app, /sessionDrafts\.create\(/)
  assert.doesNotMatch(app, /localStorage/)
  assert.match(sessionsPage, /Try again/)
  assert.match(sessionsPage, /onDeleteSession\(active\.id\)/)
  assert.match(sessionsCss, /\.shared-sessions-notice\s*\{[^}]*border:1px solid var\(--border\)/s)
})

test('exposes the live session draft workbench to administrators', () => {
  assert.match(app, /Start a session/)
  assert.match(app, /const showDraftsCard = drafts\.length > 0 \|\| Boolean\(error\)/)
  assert.match(app, /\{showDraftsCard && \([\s\S]*Live session drafts/)
  assert.match(builder, /useLiveDraft\(draft, onPublished, SESSION_DRAFT_MODEL\)/)
  assert.match(app, /createSessionDraftFromSession/)
  assert.match(builder, /Publish session/)
  assert.match(builder, /Discard/)
  assert.match(sessionsPage, /Create new session/)
  assert.match(sessionsPage, /live-session-drafts-panel/)
  assert.match(sessionsPage, /aria-expanded=\{open\}/)
})

test('offers edit-in-place or copy-and-edit for an existing session', () => {
  assert.match(sessionsPage, />Edit session</)
  assert.match(sessionsPage, /Edit this session/)
  assert.match(sessionsPage, /Copy &amp; edit/)
  assert.match(sessionsPage, /onEdit\(active\)/)
  assert.match(sessionsPage, /onCopyEdit\(active\)/)
  assert.match(sessionsCss, /\.session-edit-choice-actions/)
})

test('opens full game details from session games, and shows no old subcategories', () => {
  assert.match(sessionsPage, /Game series/)
  // The same count as the library and the game window, not the numbers stored on the game.
  assert.match(sessionsPage, /getSeriesStep\(game, gameById\.values\(\)\)/)
  assert.doesNotMatch(sessionsPage, /progression\.totalSteps/)
  assert.match(sessionsPage, /if \(game\) onOpenGame\(game, \{ games: sessionGames, index: item\.gameIndex \}\)/)
  assert.doesNotMatch(sessionsPage, /aria-controls=\{detailId\}/)
  assert.doesNotMatch(app, /Subcategories \(optional\)|Choose an existing subcategory|New subcategory|detail-subcategory-label/)
  assert.match(gameForm, /getLibraryPlace\(game\)/)
})

test('omits the legacy Organize categories control from the finder-based library toolbar', () => {
  assert.match(app, /CONSOLIDATED_CATEGORY_KEYS/)
  assert.doesNotMatch(app, /normalizeLegacyGame/)
  assert.doesNotMatch(library, /TaxonomyManager/)
  assert.doesNotMatch(library, /atlas-organize|Organize categories/)
})

test('edits built-in games in place and presents every saved game rationale', () => {
  assert.match(app, /mergeGamesWithOverrides\(seedGames, shared\.games, shared\.deletedSeedGameIds\)/)
  assert.doesNotMatch(library, /id: `custom-\$\{crypto\.randomUUID\(\)\}`/)
  assert.match(library, /draftGame,[\s\S]*?isCustom \? 'replace' : 'create',[\s\S]*?game\.id/)
  assert.match(app, /getSourceDocumentRationale\(game\)/)
})

test('loads custom games and categories from shared storage across pages', () => {
  assert.match(app, /fetchSharedGames\(\)/)
  assert.match(app, /usePolling\(refreshSharedGames, SHARED_GAMES_REFRESH_MS, needsGames\)/)
  assert.match(app, /<BuilderPage[\s\S]*?games=\{allGames\}/)
  assert.doesNotMatch(app, /localStorage/)
})

test('gives admins a private entry point to active shared game drafts only when drafts exist', () => {
  assert.match(library, /isAdmin && \(hasLiveDrafts \|\| gameDraftsOpen\) && <button id="game-drafts-toggle"[^\n]*aria-controls="game-drafts-panel"[^\n]*>Game drafts/)
  assert.match(library, /id="game-drafts-panel"[^>]*hidden=\{!gameDraftsOpen\}/)
  assert.doesNotMatch(app, /Collaborative workbench/)
  assert.match(library, /gameDrafts\.list\(\)/)
  assert.match(library, /gameDrafts\.create\(/)
})

test('labels the collaborative form and exposes publish and discard controls', () => {
  assert.match(gameForm, /Live draft/)
  assert.match(gameForm, /Publish game/)
  assert.match(gameForm, /Discard draft/)
})

test('discards an untouched game draft instead of leaving it in the live-draft list', () => {

  assert.match(gameForm, /if \(isEmptyGameDraft\(liveDraft\.getDraft\(\)\)\) \{\s*await liveDraft\.discard\(\{ onlyIfEmpty: true \}\)\s*return\s*\}/s)
  assert.match(library, /Discard empty drafts/)
})

test('keeps only the latest live-draft request eligible to open', () => {
  const start = library.indexOf('const openDraft = async')
  const block = library.slice(start, library.indexOf('\n  const openNewDraft', start))
  assert.match(block, /const requestId = \+\+liveDraftRequestIdRef\.current/)
  assert.match(block, /if \(requestId !== liveDraftRequestIdRef\.current\) return/)
  for (const action of ['openNewDraft', 'openExistingDraft', 'openEditDraft']) assert.match(library, new RegExp(`const ${action} = [^\\n]*\\n?[\\s\\S]*?openDraft\\(`))
  assert.match(library, /const closeActiveDraft = \(\) => \{\s*liveDraftRequestIdRef\.current \+= 1\s*setActiveDraft\(null\)/s)
  assert.match(library, /onClose=\{closeActiveDraft\}/)
  assert.match(library, /const handleDraftTerminal[\s\S]*?closeActiveDraft\(\)/)
})

test('refreshes the open game draft list with latest-request and cleanup guards', () => {
  const refreshStart = library.indexOf('const refreshLiveDrafts = useCallback')
  const refresh = library.slice(refreshStart, library.indexOf('\n  }, [])', refreshStart))
  assert.match(refresh, /const requestId = \+\+draftListRequestIdRef\.current/)
  assert.equal((refresh.match(/requestId [!=]== draftListRequestIdRef\.current/g) || []).length, 2)
  assert.match(library, /usePolling\(refreshLiveDrafts, gameDraftsOpen \? GAME_DRAFT_LIST_REFRESH_MS : GAME_DRAFT_IDLE_REFRESH_MS, isAdmin\)/)
  assert.match(library, /if \(isAdmin\) return\s*draftListRequestIdRef\.current \+= 1\s*setLiveDrafts\(null\)/s)
})

test('syncs live pending-category mode without interrupting an active category field', () => {
  assert.match(gameForm, /const isEditingPendingCategoryRef = useRef\(false\)/)
  assert.match(gameForm, /useEffect\(\(\) => \{\s*if \(isEditingPendingCategoryRef\.current\) return\s*setIsCreatingCategory\(liveDraft\.draft\.pendingCategory !== null\)\s*\}, \[liveDraft\.draft\.pendingCategory\]\)/s)
  assert.match(gameForm, /const beginPendingCategoryField = \(path: 'pendingCategory\.label' \| 'pendingCategory\.emoji'\) => \{\s*isEditingPendingCategoryRef\.current = true\s*liveDraft\.beginField\(path\)/s)
  assert.match(gameForm, /const endPendingCategoryField = \(path: 'pendingCategory\.label' \| 'pendingCategory\.emoji'\) => \{\s*isEditingPendingCategoryRef\.current = false\s*liveDraft\.endField\(path\)/s)
  assert.match(gameForm, /onFocus=\{\(\) => beginPendingCategoryField\('pendingCategory\.label'\)\}/)
  assert.match(gameForm, /onBlur=\{\(\) => endPendingCategoryField\('pendingCategory\.emoji'\)\}/)
})

test('gives only the live-draft close control a 44px target', () => {
  assert.match(gameForm, /className="modal-close live-draft-close"/)
  assert.match(css, /\.live-draft-close\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/s)
})

test('uses a left drag handle instead of arrows to reorder class games', () => {
  assert.match(app, /from ['"]@dnd-kit\/core['"]/)
  assert.match(app, /from ['"]@dnd-kit\/sortable['"]/)
  assert.match(app, /PointerSensor/)
  assert.match(app, /KeyboardSensor/)
  assert.match(app, /sortableKeyboardCoordinates/)
  assert.match(app, /className="session-slot-drag-handle"/)
  assert.match(app, /aria-label=\{`Drag block \$\{index \+ 1\} to reorder`\}/)
  assert.doesNotMatch(app, /session-slot-order/)
  assert.match(css, /\.session-slot-drag-handle\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px[^}]*touch-action:\s*none;/s)
  assert.match(css, /\.session-slot-drag-handle:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent\)/s)
  assert.match(css, /\.session-slot-drag-mark\s*\{[^}]*border-block:\s*1px solid currentColor;/s)
})

test('drains the live draft before every normal close surface dismisses the form', () => {
  assert.match(gameForm, /const closeInFlightRef = useRef\(false\)/)
  assert.match(gameForm, /const handleClose = async \(\) => \{\s*if \(closeInFlightRef\.current\) return\s*closeInFlightRef\.current = true[\s\S]*?const drained = await liveDraft\.close\(\)[\s\S]*?if \(drained\) \{\s*onClose\(\)\s*return\s*\}[\s\S]*?closeInFlightRef\.current = false/s)
  assert.match(gameForm, /const closeFromBackdrop = \(event: React\.PointerEvent<HTMLDivElement>\) => \{\s*if \(event\.target === event\.currentTarget\) void handleClose\(\)\s*\}/s)
  assert.match(gameForm, /<div className="modal-overlay" onPointerDown=\{closeFromBackdrop\}>/)
  assert.match(gameForm, /<button className="modal-close live-draft-close"[\s\S]*?onClick=\{\(\) => void handleClose\(\)\}[\s\S]*?aria-label="Close live draft"/)
  assert.match(gameForm, /className="btn btn-secondary" onClick=\{\(\) => void handleClose\(\)\}>Close<\/button>/)
  assert.doesNotMatch(gameForm, /<div className="modal-overlay" onClick=\{onClose\}>/)
})

test('uses Graphite Studio cards and clean emerald active navigation indicator', () => {
  assert.match(css, /\.nav-item\.active::after\s*\{[^}]*background:\s*var\(--accent\)/s)
  assert.match(css, /\.card\s*\{[^}]*background:\s*var\(--bg-card\)/s)
})

test('renders a selected session as a timeline with highlighted game instructions', () => {
  assert.match(sessionsCss, /\.session-timeline\s*\{[^}]*position:\s*relative;?/s)
  assert.doesNotMatch(sessionsCss, /\.session-timeline::before|\.session-sequence/)
  assert.match(sessionsCss, /\.session-timeline-item\s*\{[^}]*border:\s*0;[^}]*border-bottom:\s*1px solid var\(--border\)/s)
  assert.match(sessionsCss, /\.session-timeline-trigger\s*\{[^}]*min-height:\s*78px;/s)
  assert.match(sessionsCss, /\.technique-timeline\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\);[^}]*padding:\s*19px 16px/s)
  assert.match(sessionsCss, /\.session-run-start\s*\{[^}]*border-left:\s*3px solid var\(--accent\)/s)
  assert.match(sessionsCss, /\.session-objective-block p,\.session-win-block p\s*\{[^}]*color:\s*var\(--text-primary\)/s)
  assert.match(sessionsCss, /\.session-constraints-block,\.session-shared-constraints\s*\{[^}]*background:\s*rgba\(249,115,22,\.08\)/s)
})

test('keeps reachable large surfaces on semantic tokens and free of gradients', () => {
  assert.match(css, /\.atlas-detail-shell\s*\{[^}]*background:\s*var\(--bg-secondary\);/s)
  assert.match(css, /\.field-manual\s*\{[^}]*background:\s*var\(--bg-primary\);/s)
  assert.doesNotMatch(`${css}\n${sessionsCss}`, /(?:linear|radial|conic)-gradient\s*\(/i)
})

test('uses the canonical Signal token for legacy accent states', () => {
  assert.doesNotMatch(`${css}\n${sessionsCss}`, /#00ff88|rgba\(\s*0\s*,\s*255\s*,\s*136\b/i)
})

test('keeps coaching and theory articles free of boxes, shadows and mono labels', () => {
  const start = css.indexOf('/* Articles: one column')
  const articleCss = css.slice(start, css.indexOf('@keyframes manual-enter', start))
  assert.ok(start > 0 && articleCss.length > 500)
  assert.doesNotMatch(articleCss, /box-shadow|--font-mono|text-transform|--bg-card|border:\s*1px/)
  assert.doesNotMatch(css, /\.field-manual-(?:coaching|theory)\b/)
})

test('exposes anchored heading focus', () => {
  assert.match(css, /\.manual-section-heading,\s*\.manual-subheading\s*\{[^}]*scroll-margin-top:/s)
})

test('integrates accessible run-dialog timer controls and lifecycle guards', () => {
  assert.match(sessionsPage, /from ['"]\.\/sessionTimer['"]/) 
  for (const helper of ['addMinute', 'createTimerState', 'formatRemainingTime', 'markCompletionSignaled', 'pauseTimer', 'resetTimer', 'sampleTimer', 'startTimer']) {
    assert.match(sessionsPage, new RegExp(`\\b${helper}\\b`))
  }
  assert.match(sessionsPage, /aria-label="Game timer"/)
  assert.match(sessionsPage, /className="btn btn-primary session-run-timer-toggle"[\s\S]*?aria-label=\{timer\.status === 'running' \? 'Pause timer' : 'Start timer'\}/)
  assert.match(sessionsPage, /className="btn btn-secondary session-run-timer-add"[\s\S]*?aria-label="Add one minute"[\s\S]*?>\+1 min</)
  assert.match(sessionsPage, /className="btn btn-secondary session-run-timer-reset"[\s\S]*?aria-label="Reset timer"[\s\S]*?>Reset</)
  assert.doesNotMatch(sessionsPage, />Start<\/button>/)
  assert.doesNotMatch(sessionsPage, />Pause<\/button>/)
  assert.match(sessionsPage, /createTimerState\(entry\.duration\)/)
  assert.match(sessionsPage, /Date\.now\(\)/)
  assert.match(timerAlerts, /navigator\.vibrate/)
  assert.match(timerAlerts, /AudioContext/)
  assert.match(sessionsPage, /(?:clearInterval|cancelAnimationFrame)/)
  assert.match(sessionsPage, /markCompletionSignaled/)
  assert.match(sessionsPage, /\}, \[changeRunGame, closeRun, runGameIndex, timeline\.length\]\)/)
})

test('uses a louder, repeating gym completion alarm with patterned vibration and offline WAV playback', () => {
  assert.match(timerAlerts, /export const ALARM_PEAK_GAIN = 0\.88/)
  assert.match(timerAlerts, /export const ALARM_DURATION_SECONDS = 3\.0/)
  assert.match(timerAlerts, /export const ALARM_VIBRATION_PATTERN = \[350, 120, 350, 120, 700, 150, 700\]/)
  assert.match(timerAlerts, /export function encodeMonoWav/)
  assert.match(timerAlerts, /nav\.audioSession\.type = 'playback'/)
  assert.match(timerAlerts, /navigator\.vibrate\(pattern\)/)
})

test('shows clean role headings without Partner A/B prefixes or role-switch chrome in Run class', () => {
  assert.match(sessionsPage, /const roleLabel = player\.role\.trim\(\) \|\| `Player \$\{index \+ 1\}`/)
  assert.match(sessionsPage, /<h4>\{roleLabel\}<\/h4>/)
  assert.doesNotMatch(sessionsPage, /session-player-number|session-run-swap-btn|session-run-players-bar|Partner \$\{/)
})

test('places the game timer below the game description', () => {
  const descriptionIndex = sessionsPage.indexOf('<div className="session-run-start">')
  const playerTasksIndex = sessionsPage.indexOf('<div className="session-player-grid session-run-players">')
  const timeIndex = sessionsPage.indexOf('<div className="session-run-time">')
  const timerIndex = sessionsPage.search(/<section className=(?:"session-run-timer"|\{`session-run-timer)/)
  assert.ok(descriptionIndex >= 0, 'game description should be rendered')
  assert.ok(playerTasksIndex > descriptionIndex, 'player tasks should follow the starting position')
  assert.ok(timeIndex > playerTasksIndex, 'game timing summary should follow all game details')
  assert.ok(timerIndex > playerTasksIndex, 'timer should follow all game details')
  assert.ok(timerIndex > timeIndex, 'countdown timer should follow the game timing summary')
})

test('keeps run-dialog focus stable while refreshing keyboard navigation', () => {
  assert.match(sessionsPage, /const runOverlayOpen = runItem !== null/)
  assert.match(sessionsPage, /dialog\.showModal\(\)[\s\S]*?dialog\.focus\(\)[\s\S]*?\}, \[runOverlayOpen\]\)/s)
  const keyboardEffect = sessionsPage.match(/useEffect\(\(\) => \{\s*if \(runGameIndex === null\) return[\s\S]*?\}, \[changeRunGame, closeRun, runGameIndex, timeline\.length\]\)/)?.[0] ?? ''
  assert.doesNotMatch(keyboardEffect, /runDialogRef\.current\?\.focus\(\)/)
})

test('announces meaningful timer actions without putting ticking digits in a live region', () => {
  assert.match(sessionsPage, /const \[timerAnnouncement, setTimerAnnouncement\] = useState\(''\)/)
  assert.match(sessionsPage, /aria-live="polite"\s+aria-atomic="true"[^>]*>\{timerAnnouncement\}/s)
  assert.match(sessionsPage, /setTimerAnnouncement\(`Started\./)
  assert.match(sessionsPage, /setTimerAnnouncement\(`Paused\./)
  assert.match(sessionsPage, /setTimerAnnouncement\(`Reset\./)
  assert.match(sessionsPage, /setTimerAnnouncement\(`Added one minute\./)
  assert.doesNotMatch(sessionsPage, /<span className="session-run-timer-digits"[^>]*aria-live/)
})

test('scopes completion signaling to each station timer across block peeks', () => {
  assert.match(sessionsPage, /<RunStation key=\{`\$\{runKey\}:\$\{entry\.gameId\}`\}/)
  assert.match(sessionsPage, /window\.clearInterval\(interval\)/)
  assert.match(sessionsPage, /if \(sampled\.status === 'finished' && sampled\.hasStarted && !sampled\.completionSignaled\)/)
  assert.match(sessionsPage, /nextMap\.set\(stationKey, markCompletionSignaled\(sampled\)\)/)
  assert.match(sessionsPage, /triggerStationAlarm\(newlyFinished\[newlyFinished\.length - 1\]\)/)
})

test('locks phone-first timer presentation and responsive accessibility contracts', () => {
  assert.match(sessionsCss, /\.session-run-timer\s*\{[^}]*display:\s*grid;[^}]*min-width:\s*0;/s)
  assert.match(sessionsCss, /\.session-run-timer-digits\s*\{[^}]*color:\s*var\(--accent\);[^}]*font:[^;]*var\(--font-mono\);[^}]*font-variant-numeric:\s*tabular-nums;/s)
  assert.match(sessionsCss, /\.session-run-timer-controls\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap;/s)
  assert.match(sessionsCss, /\.session-run-timer-controls button\s*\{[^}]*min-width:\s*44px;/s)
  assert.match(sessionsCss, /\.session-run-timer-controls button\s*\{[^}]*min-height:\s*48px;/s)
  assert.match(sessionsCss, /\.session-run-timer-controls button:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent\);/s)
  assert.match(sessionsCss, /\.session-run-timer-controls button:disabled\s*\{[^}]*opacity:\s*\.45;/s)
  assert.match(sessionsCss, /@media\s*\(max-width:\s*800px\)[\s\S]*?\.session-run-timer\s*\{[^}]*min-width:\s*0;[^}]*overflow:\s*hidden;/s)
  assert.match(sessionsCss, /@media\s*\(max-width:\s*800px\)[\s\S]*?\.session-run-timer-controls\s*\{[^}]*width:\s*auto;/s)
  assert.match(sessionsCss, /@media\s*\(max-width:\s*800px\)[\s\S]*?\.session-run-timer-controls button\s*\{[^}]*flex:\s*0 0 auto;[^}]*width:\s*auto;/s)
  assert.match(sessionsCss, /@media\s*\(forced-colors:\s*active\)/)
  assert.match(sessionsCss, /@media\s*\(forced-colors:\s*active\)[\s\S]*?\.session-run-timer\s*\{[^}]*border-color:\s*CanvasText;/s)
  assert.match(sessionsCss, /@media\s*\(forced-colors:\s*active\)[\s\S]*?\.session-run-timer-status[^}]*color:\s*CanvasText;/s)
  assert.match(sessionsCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.session-run-timer[^}]*transition:\s*none\s*!important;/s)
  assert.match(sessionsCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.session-run-timer-controls button:hover\s*\{[^}]*transform:\s*none\s*!important;/s)
})

test('uses a compact mobile coaching dock, expandable timer sheet, and block switcher in Run class', () => {
  assert.match(sessionsPage, /className="session-run-block-pill"[\s\S]*?aria-controls="session-run-blocks-sheet"/)
  assert.match(sessionsPage, /id="session-run-blocks-sheet" className="session-run-blocks-sheet"/)
  assert.match(sessionsPage, /className="session-run-parallel-tabs" role="tablist"/)
  assert.match(sessionsPage, /className="session-run-dock-timer"/)
  assert.match(sessionsPage, /className=\{`session-run-dock-clock/)
  assert.match(sessionsPage, /className=\{`session-run-console\$\{isTimerSheetOpen \? ' is-sheet-open' : ''\}`\}/)
  assert.match(sessionsCss, /@media\s*\(max-width:\s*800px\)[\s\S]*?\.session-run-console,\.is-parallel \.session-run-console\s*\{[^}]*display:\s*none;/s)
  assert.match(sessionsCss, /@media\s*\(max-width:\s*800px\)[\s\S]*?\.session-run-console\.is-sheet-open[^{]*\{[^}]*position:\s*fixed;/s)
  assert.match(sessionsCss, /@media\s*\(max-width:\s*800px\)[\s\S]*?\.session-run-dock-timer\s*\{[^}]*display:\s*flex;/s)
})

test('uses Coal as the default theme and hides Orange and Light while keeping their styles', () => {
  const themeTs = readFileSync('src/theme.ts', 'utf8')
  const themesCss = readFileSync('src/themes.css', 'utf8')
  assert.doesNotMatch(themeTs, /label:\s*'Dark'/)
  assert.match(themeTs, /id:\s*'nordic-cobalt',\s*label:\s*'Blue',\s*dot:\s*'#5e9eff'/)
  assert.match(themeTs, /id:\s*'coal',\s*label:\s*'Coal'/)
  assert.doesNotMatch(themeTs, /label:\s*'(?:Orange|Light)'/)
  assert.match(themeTs, /DEFAULT_THEME: ThemeMode = 'coal'/)
  assert.match(themeTs, /'nordic-cobalt':\s*'https:\/\/fonts\.googleapis\.com\/css2\?family=DM\+Sans[^']*Outfit/)
  assert.match(themeTs, /'leica-vermilion':\s*'https:\/\/fonts\.googleapis\.com\/css2\?family=JetBrains\+Mono[^']*Plus\+Jakarta\+Sans/)
  assert.match(themesCss, /:root\[data-theme="nordic-cobalt"\]\s*\{[^}]*--bg-primary:\s*#191f2c;[^}]*--accent:\s*#5e9eff;/s)
  assert.match(themesCss, /:root\[data-theme="leica-vermilion"\]\s*\{[^}]*--bg-primary:\s*#1f2124;[^}]*--accent:\s*#f2553a;[^}]*--field-note:\s*#e2c89c;/s)
})
