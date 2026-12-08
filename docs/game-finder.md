# Ecological game finder: Simplified playbook, Trimmed Advanced & Eco Savant

The library and Class Builder open directly on the ecological finder, with a single top-level **Simplified | Advanced | Eco Savant** switcher (replacing the older Subcategories/Categories and Series views) alongside **By engagement | By common thread**.

## Three depths over the same catalogue

1. **Simplified (default)** — a flat, 1-click-to-games core playbook (~150 games across the 4 engagements) designed for fast class planning:
   - **One prototype per concept** (e.g. one single-leg hold/move game, two consecutive-touch games) plus **intact & unified progressions** (steps linked `1 → 2 → 3` with video/seminar-backed series preferred and club custom games linked together).
   - **Session-proven coverage**: real club session games are either curated directly into Simplified or canonicalized via `SIMPLIFIED_GAME_ALIASES` (rolling up `used ×` counts onto the canonical game so zero duplicates appear). Any game added to a future club session automatically surfaces in Simplified at runtime.
   - **Flat UX adopted to fewer games**: a single underline tab row (`Overview | Standing | Guarded | Pinning & Finishing | Whole Space & Legs` + `Simplified | Advanced` + `By common thread`) and a quiet context row (Side switch, borderless focus section links, and compact Alignment dropdown where relevant). Connected progressions sit side-by-side as compact numbered cards (`1 → 2 → 3`) with an optional per-card `Rules` toggle, keeping Simplified clean with no `+ N variants` clutter; search in Simplified still offers a 1-click spillover bar when Advanced has additional matches.
2. **Advanced** — the full ecological problem switcher (`Engagement → Problem → Family`) with `Focus`, `Alignment`, `Round` (`Cont/Term · Terminal · Cont/Cont`), `Scope` (`General · Narrow · Expanded · Scaled`), and `Start` filters, trimmed of redundant workbook bulk:
   - Redundant near-duplicate seed imports are retired in `src/retiredGames.ts` (games stay in `src/data/games.json`, so restoring any game is deleting one line; `mergeGamesWithOverrides` ignores retired seed IDs so historical D1 taxonomy overrides do not resurrect them).
   - Protected verbatim duplicates (inside series/seminars) stay intact in `Seminars` while being hidden from Advanced Finder browse lists via `ADVANCED_EXCLUDED_IDS` in `src/finderCuration.ts`.
   - Over-split families are consolidated into crisp 2–5 variant skill bundles (`ADVANCED_CURATED_BUNDLES`).
3. **Eco Savant** — all Advanced games plus a hand-audited set of genuinely distinct-constraint variants (`ECO_SAVANT_EXTRAS` in `src/finderCuration.ts`, excluding workbook repeats and incomplete stubs), with a one-click **All | Distinct extras only** pool toggle, inline distinct-constraint notes, and direct comparison links to the kept game they were retired in favor of. Simplified and Advanced stay untouched.

## Grounding in Greg Souders' talks & seminars

- **4 balanced engagements over named positions** (*Ecopalooza Conceptual Framework*, 12:35 & 72:06; *Querétaro Day 1*): **Standing**, **Guarded**, **Pinning & Finishing**, and **Whole Space & Legs**, with alignments (`Open / Supine & Seated`, `Half & Knee shield`, `Closed guard`, `Chest-to-chest`, `Chest-to-back & Back`, `Turtle & Front headlock`) as lightweight 1-click filters.
- **Common Thread classes** (*Conceptual Framework*, 72:47): thread one invariant across `Standing → Guarded → Pinning & Finishing → Whole Space & Legs` in either Simplified or Advanced mode.
- **Reversibility**: pre-redesign `main` is preserved on branch `backup/finder-before-simplified`; every retirement, exclusion, alias, and Simplified section lives declaratively in `src/retiredGames.ts` and `src/finderCuration.ts`.
