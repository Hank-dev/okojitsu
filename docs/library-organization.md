# Library categories and series

The library opens on **Position & problem** (see `game-finder.md`). It also has
separate **Subcategories** and **Series** views. Subcategories
describe the problems played. Series are ordered teaching sequences and appear
under topic groups in both the library and the class builder. Switching library
views clears the category/series selection; search and difficulty still apply.
Series view always displays games in teaching order.

Series no longer create automatic `Series: …` subcategories. The category
organizer and game editor ignore any such generated labels left by older
versions. A game can still have several manually assigned topic subcategories.

The former **Clinch & takedowns** membership has been split into hand fighting,
clinch control, takedown entries, shot finishes, other takedown finishes, foot
sweeps and trips, getting behind, and open wrestling rounds. Existing focused
single-leg and other manually assigned memberships are retained.

Game titles and series names describe the activity rather than a coach, seminar,
week number or import source. Attribution remains in each game's source field,
source link, original rules and import audit. Renamed workbook titles are
recorded as `displayTitle` in `standard-jj-import.json`; the original workbook
title remains in `title` for source verification. Series keep their stable chain
IDs, step order and previous/next links, so saved sessions and suggestions still
refer to the same games. Saved custom game overrides continue to take priority
over the seed catalogue.

The larger imported groups now also have focused topics for ankle locks, heel
hooks and defense, entanglement entries/transitions/retention, outside and
body-lock passing, passing lines, guard recovery, guard connections, wrestle-ups,
guard destabilization, rides and breakdowns, pin-to-submission transitions,
arm trapping and rear strangles. Two hundred additional seed games were split
out of broad catch-all groups using explicit topics in their titles. Games
without a clear match retain their existing topic. These are stored seed
memberships, not inference reapplied to saved edits.
