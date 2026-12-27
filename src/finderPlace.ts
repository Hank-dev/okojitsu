// The subcategories of the finder, and the one a coach picked by hand for a game.
// Kept small and free of the curation tables: Sessions and the game page use it too.
import type { CommonThreadId, FinderPositionId, FinderSide } from './finderIndex'
import type { Game } from './types'

export interface FinderPlace {
  /** Saved with games. Labels and problems may be renamed, ids may not. */
  readonly id: string
  readonly position: FinderPositionId
  readonly side: FinderSide
  /** Subcategory in Econaut. */
  readonly problem: string
  /** Subcategory in Simplified: section id and name. One section can cover several problems. */
  readonly section: string
  readonly label: string
  readonly thread: CommonThreadId
}

const place = (
  id: string, position: FinderPositionId, side: FinderSide, problem: string, section: string, label: string, thread: CommonThreadId,
): FinderPlace => ({ id, position, side, problem, section, label, thread })

/** Every subcategory, in library order. Existing ids are never removed because saved games and series reference them. */
export const FINDER_PLACES: readonly FinderPlace[] = [
  place('standing/grips', 'standing', 'any', 'Win grips & inside space', 'standing-handfight', 'Hand Fighting', 'connection'),
  place('standing/lock-hands', 'standing', 'any', 'Lock hands around center mass', 'standing-clinch', 'Clinch', 'segmentation'),
  place('standing/destabilize', 'standing', 'any', 'Destabilize to hands, knees or hips', 'standing-legs', 'Single Leg & Takedowns', 'destabilization'),
  place('standing/legs', 'standing', 'any', 'Attack & finish legs', 'standing-legs', 'Single Leg & Takedowns', 'destabilization'),
  place('standing/behind', 'standing', 'any', 'Get behind & control from behind', 'standing-behind', 'Getting Behind', 'immobilization'),

  place('guard/connection', 'guarded', 'bottom', 'Keep connection & inside space', 'guarded-bottom-supine', 'Supine Guard', 'connection'),
  place('guard/outside', 'guarded', 'bottom', 'Outside guards', 'guarded-bottom-outside', 'Outside Guards', 'connection'),
  place('guard/destabilize', 'guarded', 'bottom', 'Destabilize the passer', 'guarded-bottom-seated', 'Seated & Butterfly Guard', 'destabilization'),
  place('guard/wrestle-up', 'guarded', 'bottom', 'Build height & wrestle up', 'guarded-bottom-seated', 'Seated & Butterfly Guard', 'destabilization'),
  place('guard/half', 'guarded', 'bottom', 'Half guard', 'guarded-bottom-half', 'Half Guard', 'connection'),
  place('guard/upper-body', 'guarded', 'bottom', 'Attach to upper body & attack', 'guarded-bottom-closed', 'Closed Guard', 'isolation-finishing'),

  place('passing/feet', 'guarded', 'top', 'Clear feet & hold the knee line', 'guarded-top-clear', 'Open the Guard & Clear the Feet', 'segmentation'),
  place('passing/hips', 'guarded', 'top', 'Advance past legs to hips', 'guarded-top-hips', 'Pass to the Hips or Shoulders', 'segmentation'),
  place('passing/complete', 'guarded', 'top', 'Beat frames & complete the pass', 'guarded-top-hips', 'Pass to the Hips or Shoulders', 'immobilization'),
  place('passing/under', 'guarded', 'top', 'Under-the-legs passing', 'guarded-top-under', 'Under-the-Legs Passing', 'segmentation'),
  place('passing/half', 'guarded', 'top', 'Passing half guard', 'guarded-top-half', 'Passing Half Guard', 'immobilization'),

  place('pinning/break-base', 'pinning-finishing', 'any', 'Breaking base & taking the back', 'pinning-turtle', 'Turtle', 'destabilization'),
  place('pinning/back', 'pinning-finishing', 'any', 'Back taking & back control', 'pinning-back', 'Back Taking & Back Control', 'immobilization'),
  place('pinning/hold', 'pinning-finishing', 'any', 'Complete & hold the pin', 'pinning-hold', 'Pins & Mount', 'immobilization'),
  place('pinning/isolate', 'pinning-finishing', 'any', 'Isolate & trap limbs', 'pinning-submissions', 'Upper Body Submissions', 'isolation-finishing'),
  place('pinning/finish', 'pinning-finishing', 'any', 'Finish strangles & breaks', 'pinning-submissions', 'Upper Body Submissions', 'isolation-finishing'),
  place('pinning/stand-up', 'pinning-finishing', 'any', 'Base up & stand up', 'pinning-turtle', 'Turtle', 'regain-states'),

  place('legs/enter', 'legs', 'any', 'Enter an entanglement', 'ws-enter', 'Entering', 'isolation-finishing'),
  place('legs/control', 'legs', 'any', 'Keep & upgrade the entanglement', 'ws-control', 'Holding & Switching', 'isolation-finishing'),
  place('legs/come-up', 'legs', 'any', 'Come up or take the back', 'ws-comeup', 'Leg Drag & Coming Up', 'immobilization'),
  place('legs/grip', 'legs', 'any', 'Secure a finishing grip', 'ws-finish', 'Grips & Finishes', 'isolation-finishing'),
  place('legs/finish', 'legs', 'any', 'Finish a leg break', 'ws-finish', 'Grips & Finishes', 'isolation-finishing'),

  place('whole-space/heights', 'whole-space', 'any', 'Control across heights', 'ws-across', 'Across Positions', 'destabilization'),
  place('whole-space/open', 'whole-space', 'any', 'Constrained sparring', 'ws-across', 'Across Positions', 'immobilization'),
  place('whole-space/other', 'whole-space', 'any', 'Other games', 'ws-other', 'Other games', 'connection'),
]

const placeById = new Map(FINDER_PLACES.map(item => [item.id, item]))
const placeByProblem = new Map(FINDER_PLACES.map(item => [`${item.position}|${item.side}|${item.problem}`, item]))

export function getPlace(id: string | undefined): FinderPlace | undefined {
  return id === undefined ? undefined : placeById.get(id)
}

export function findPlace(position: FinderPositionId, side: FinderSide, problem: string): FinderPlace | undefined {
  return placeByProblem.get(`${position}|${side}|${problem}`)
}

/** Name in the editor. The Econaut name follows when Simplified puts several of them under one heading. */
export function placeOptionLabel(item: FinderPlace): string {
  const shared = FINDER_PLACES.some(other => other !== item && other.section === item.section)
  return shared && item.label !== item.problem ? `${item.label} — ${item.problem}` : item.label
}

/**
 * The picked place is stored as one entry in `subcategories`. That needs no new
 * field, which older Workers would refuse: they drop games with unknown fields.
 */
const PREFIX = 'Place: '

export function isPlaceLabel(label: string): boolean {
  return label.startsWith(PREFIX)
}

/** The subcategory a coach picked in the game editor. It wins over all curation; undefined = placed automatically. */
export function getPickedPlace(game: Pick<Game, 'subcategories'>): FinderPlace | undefined {
  const saved = game.subcategories?.find(isPlaceLabel)
  return getPlace(saved?.slice(PREFIX.length))
}

/** `subcategories` with another picked place (null = automatic). All other labels are kept. */
export function withPickedPlace(subcategories: readonly string[] | undefined, id: string | null): string[] {
  const others = (subcategories ?? []).filter(label => !isPlaceLabel(label))
  return id ? [...others, PREFIX + id] : others
}

/** The subcategory badge shown on a game detail panel when a place was explicitly picked or its series was moved. */
export function gameDetailSubcategories(game: Pick<Game, 'subcategories'>, seriesPlace?: FinderPlace): string[] {
  const place = getPickedPlace(game) ?? seriesPlace
  return place ? [place.label] : []
}

/** Category → the part of the library its games belong to. Custom categories have none. */
const CATEGORY_AREA: Readonly<Record<string, string>> = {
  standing: 'standing|any',
  guard: 'guarded|bottom',
  'stand-up': 'guarded|bottom',
  'guard-passing': 'guarded|top',
  pinning: 'pinning-finishing|any',
  turtle: 'pinning-finishing|any',
  'back-control': 'pinning-finishing|any',
  submissions: 'pinning-finishing|any',
  'leg-locks': 'legs|any',
  'whole-space': 'whole-space|any',
}

export const placeArea = (item: Pick<FinderPlace, 'position' | 'side'>) => `${item.position}|${item.side}`

/** The category that goes with a newly picked place, or the current one when it already fits or is a custom one. */
export function categoryForPlace(category: string, picked: FinderPlace, previous: FinderPlace | undefined): string {
  if (picked.problem === 'Other games') return category
  const area = placeArea(picked)
  if (category && !Object.hasOwn(CATEGORY_AREA, category)) return category
  if (CATEGORY_AREA[category] === area || (category && previous && placeArea(previous) === area)) return category
  return Object.keys(CATEGORY_AREA).find(key => CATEGORY_AREA[key] === area) ?? category
}
