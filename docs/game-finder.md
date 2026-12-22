# Ecological game finder: Simplified playbook & Econaut library

The library and Class Builder open directly on the ecological finder, with a single top-level **Simplified | Econaut** switcher alongside **By engagement | By common thread**.

## Two depths over the same catalogue

1. **Simplified (default)** — a flat, 1-click-to-games core playbook (~140 games across the 5 engagements) designed for fast class planning:
   - **One prototype per concept** (e.g. one single-leg hold/move game, two consecutive-touch games) plus **intact & unified progressions** (steps linked `1 → 2 → 3` with video/seminar-backed series preferred and club custom games linked together).
   - **Session-proven coverage**: real club session games are either curated directly into Simplified or canonicalized via `SIMPLIFIED_GAME_ALIASES` (rolling up `used ×` counts onto the canonical game so zero duplicates appear). Any game added to a future club session automatically surfaces in Simplified at runtime.
   - **Flat UX adopted to fewer games**: a single underline tab row (`Overview | Standing | Guarded | Pinning & Finishing | Legs | Whole Space` + `Simplified | Econaut` + `By common thread`) and a quiet context row (Side switch and borderless focus section links). Connected progressions sit side-by-side as compact numbered cards (`1 → 2 → 3`), keeping Simplified clean with no `+ N variants` clutter; search in Simplified offers a single 1-click spillover bar into Econaut.
2. **Econaut** — the full ecological library (`Engagement → Problem → Family`) combining all curated families with the 78 hand-audited distinct-constraint variants tucked cleanly inside their parent bundles (zero standalone singleton clutter):
   - Redundant near-duplicate seed imports stay retired in `src/retiredGames.ts` (games stay in `src/data/games.json`, so restoring any game is deleting one line; `mergeGamesWithOverrides` ignores retired seed IDs so historical D1 taxonomy overrides do not resurrect them).
   - Protected verbatim duplicates (inside series/seminars) stay intact in `Seminars` while being hidden from Econaut browse lists via `ADVANCED_EXCLUDED_IDS` in `src/finderCuration.ts` (except the 12 curated distinct-constraint variants).
   - Over-split families are consolidated into crisp skill bundles (`ADVANCED_CURATED_BUNDLES`), with engagement-level persistent Alignment filters, a `Cards | List` scan toggle, a compact collapsible `Filters` toolbar (`Focus`, `Round`, `Scope`, `Start`, `Distinct only`), desktop sticky problem rail with live counts, and a compact mobile problem picker with prev/next stepping.

## Grounding in Greg Souders' talks & seminars

- **5 engagements over named positions** (*Ecopalooza Conceptual Framework*, 12:35 & 72:06; *Querétaro Day 1*): **Standing**, **Guarded** (split into `Guard player | Passer`), **Pinning & Finishing** (flat with persistent alignments: `Chest-to-chest`, `Chest-to-back & Back`, `Turtle & Front headlock`), **Legs** (leg entanglement entries, control, breaks, and defense), and **Whole Space** (play across heights and open rounds, plus `Other games` when a game has no category). Econaut engagements with three problems or fewer open directly on their games instead of a problem map.
- **Common Thread classes** (*Conceptual Framework*, 72:47): thread one invariant across `Standing → Guarded → Pinning & Finishing → Legs → Whole Space` in either Simplified or Econaut mode.
- **Reversibility**: pre-redesign `main` is preserved on branch `backup/finder-before-simplified`; every retirement, exclusion, alias, and Simplified section lives declaratively in `src/retiredGames.ts` and `src/finderCuration.ts`.
