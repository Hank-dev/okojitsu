import type { Game } from './types'

export const LEG_LOCKS = 'leg-locks'
const separator = ' › '

export type LegLockGroup = { objective: string; subcategory: string }
export type LegLockMove = {
  id: string
  from: { subcategory: string | null; subcategories: string[] | null }
  to: LegLockGroup
}

export function legLockMembership(game: Game): LegLockMove['from'] {
  return { subcategory: game.subcategory ?? null, subcategories: game.subcategories ?? null }
}

export function legLockGroupLabel(group: LegLockGroup) {
  return [group.objective, group.subcategory].join(separator)
}

export function validLegLockGroupName(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 80
    && value.trim() === value && !/[›\r\n]/.test(value) && !/^series\s*:/i.test(value)
    && value.toLowerCase() !== 'all'
}

export function savedLegLockGroup(game: Game): LegLockGroup | null {
  if (game.category !== LEG_LOCKS) return null
  const [objective, subcategory, ...extra] = (game.subcategory ?? '').split(separator)
  return !extra.length && validLegLockGroupName(objective) && validLegLockGroupName(subcategory)
    ? { objective, subcategory }
    : null
}

export const LEG_LOCK_STARTS = [
  'SLX / standard ashi', 'Saddle / cross ashi', 'Outside ashi', '50/50', '80/20 or 90/10',
  'Inside entanglement', 'Inside position (no entanglement yet)', 'Even / double seated',
  'Grounded vs standing', 'Knee shield / half guard', 'Closed guard', 'Other grounded guard',
  'Leg drag / rear hip connection', 'Woj lock', 'Open or multiple starts', 'Other or unclear start',
]

const startPatterns: Array<[string, RegExp]> = [
  ['80/20 or 90/10', /\b(?:80[ /-]?20|90[ /-]?10)\b/i],
  ['50/50', /\b50[ /-]?50\b/i],
  ['Woj lock', /\bwoj(?: lock)?\b/i],
  ['Saddle / cross ashi', /\b(?:saddle|cross ashi|411|honey hole|inside sankaku)\b|(?:inside entanglement|feet inside).{0,65}(?:leg across|leg crossed|cross leg)/i],
  ['Outside ashi', /\boutside (?:ashi|entanglement)\b|(?:both )?feet (?:are )?(?:on )?(?:the )?outside.{0,24}(?:hip|partner.s body)|outside position with a heel grip/i],
  ['SLX / standard ashi', /\b(?:slx|single[ -]leg[ -]x|straight ashi|standard entanglement)\b|foot (?:and|\/)\s*knee|one foot tucked.{0,55}(?:on|stepping)/i],
  ['Inside entanglement', /\binside (?:leg )?entangl|\bentangled.{0,36}(?:inside feet|feet inside)/i],
  ['Leg drag / rear hip connection', /\bleg drag\b|behind (?:the )?(?:partner|opponent)\b(?!['’]s)|rear hip|chest.to.back/i],
  ['Knee shield / half guard', /\b(?:knee shield|half guard)\b/i],
  ['Closed guard', /\bclos(?:ed|e) guard\b/i],
  ['Even / double seated', /\b(?:even|equal|symmetric(?:al)?) (?:start|position|entanglement)|each.{0,35}(?:inside|between)|one (?:inside hook|leg (?:on the )?inside) each|double (?:butt scoot|seated)|both (?:players )?(?:start )?seated/i],
  ['Grounded vs standing', /\b(?:standing|on (?:their|the) feet)\b/i],
  ['Inside position (no entanglement yet)', /\binside position\b|(?:both )?feet (?:on the )?inside|feet between|inside hooks/i],
  ['Other grounded guard', /\b(?:guard|double knees|kneeling|double x)\b/i],
]

export function getLegLockStart(game: Game) {
  const start = game.startingPosition.replace(/\s+/g, ' ').trim()
  if (/^(?:any |open round|both players start disconnected)|alternating each|inside entanglement or outside entanglement/i.test(start)) return 'Open or multiple starts'
  // Only look at the setup before instructions that describe later positions.
  const setup = start.split(/\b(?:then|after|before attempting|must first|can then|may stand|game continues|to win)\b/i)[0]
  const named = startPatterns.find(([, pattern]) => pattern.test(setup))?.[0]
  if (named) return named
  if (/^(?:same as|same start)/i.test(start)) {
    return startPatterns.find(([, pattern]) => pattern.test(game.title))?.[0] ?? 'Other or unclear start'
  }
  return 'Other or unclear start'
}

const cap = {
  enter: 'Enter an entanglement',
  control: 'Keep the entanglement',
  switch: 'Switch or upgrade the entanglement',
  grip: 'Secure a finishing grip',
  finish: 'Finish a submission',
  defend: 'Escape or defend the leg',
  top: 'Come up or take the back',
}

const noSub = /\b(?:no (?:subs?(?:missions?)?|finishing|breaks?|taps?)\b|without (?:submitting|finishing)|(?:do not|cannot|can.t|don.t) (?:finish|submit)(?=[.!;,]|$)|(?:submissions?|finishes?) (?:are )?not allowed|stop (?:before|short of) (?:the )?(?:finish|submission)|control only)/i
const finish = /\b(?:submit(?:ting)?|submission win|tap(?:s| out)?|breaking[ -]pressure|finish(?:es|ing)? (?:the )?(?:ankle lock|heel hook|kneebar|submission)|finish[ .!;)]|to finish$)/i
const grip = /\b(?:false grip|heel (?:grip|capture)|heel hook grip|heel exposure|expos(?:e|ing) (?:the )?heel|toe (?:catch|capture)|catch (?:the |their |partner.s )?toes|captur\w* (?:the |their |partner.s )?toes|connect(?:ed|ing)? (?:the )?(?:hands|palms)|hand connection)\b/i
const toTop = /\b(?:wrestle[ -]?up|back[ -]?tak(?:e|ing)|tak(?:e|ing) (?:the |their |partner.s )?back|come up|path to top|get on top|stand up and out|chest.to.back)\b/i
const transition = /\b(?:transition|switch(?:ing)?|toggle|upgrad\w+|transformation|cross (?:the )?leg|move (?:the |their |partner.s )?leg (?:across|to (?:the )?(?:opposite|other) side)|straight to cross|leg across)\b/i
const retention = /\b(?:stay attached|stay connected|maintain (?:the |your )?(?:false grip|connection|entanglement|control)|hold(?:ing)? (?:the |them |partner )?down|keep (?:the |them |partner )?down|control (?:the )?(?:entanglement|secondary leg)|retention|maintenance)\b/i

export function suggestLegLockGroup(game: Game): LegLockGroup | null {
  const title = game.title.replace(/\s+/g, ' ')
  const conditions = game.players.map(player => player.winCondition).join(' ')
  const tasks = game.players.map(player => player.objective).join(' ')
  const goals = [conditions, tasks].join(' ')
  const constraints = [...game.constraints, ...game.players.flatMap(player => player.constraints)].join(' ')
  const all = [title, goals, constraints].join(' ')
  const controlOnly = noSub.test(all)
  const hasFinish = !controlOnly && (finish.test([title, goals].join(' '))
    || game.players.some(player => /^(?:ankle lock|heel hook|kneebar|toe hold)[.!]?$/i.test(player.winCondition.trim())))
  let objective: string | undefined

  if (/heel (?:defense|hide)|hide (?:the )?heel|heel.to.hip|ankle defense|escape focus|defensive focus/i.test(title)) objective = cap.defend
  else if (toTop.test(title)) objective = cap.top
  else if (!controlOnly && (hasFinish || /breaking.pressure|breaking combination|leg break game|\b(?:two|progressive).{0,20}finish|leg finish game/i.test(title))) objective = cap.finish
  else if (/grip hunt|heel hook setup|toe capture win|(?:grip|hands|toes) (?:catch|capture)|\b(?:capture|catch) (?:the )?toes|to (?:false grip|connected hands|toe capture|toe catch|hand connection)/i.test(title)) objective = cap.grip
  else if (/keep (?:them|partner) down|stay attached|maintain|maintenance|retention|(?:control|hold)(?:ing)? (?:the )?(?:entanglement|without)|entanglement connection game|continuous.+holding|foot separation|woj/i.test(title)) objective = cap.control
  else if (/entanglement flow|shootout.{0,8}90[ /-]?10/i.test(title)
    || transition.test(title) && !/(?:re.entangle|destabili[sz]|^inside position to entangl|phase transition|(?:half|closed) guard)/i.test(title)) objective = cap.switch
  else if (toTop.test(conditions) && !grip.test(conditions)) objective = cap.top
  else if (retention.test(title) || retention.test(conditions) && !grip.test(conditions)) objective = cap.control
  else if (/destabili[sz]|\bentry|\bentries|steal inside|inside.position fight|disconnected|guard.{0,30}(?:to |then )entangl|entangle or guard pass/i.test(title)) objective = cap.enter
  else if (grip.test(conditions) || grip.test(title)) objective = cap.grip
  else if (transition.test(conditions) || /(?:three.condition|learning entanglements)/i.test(title) && transition.test(tasks)) objective = cap.switch
  else if (retention.test(tasks)) objective = cap.control
  else if (/\b(?:entangle|entrap|pummel|inside position|joint hip connection)\b/i.test(goals)) objective = cap.enter
  else if (grip.test(tasks)) objective = cap.grip
  else if (/\b(?:escape|disentangle|extract|free)\b/i.test(goals)) objective = cap.defend
  if (!objective) return null

  let subcategory = 'Open or unspecified rules'
  if (controlOnly) subcategory = 'No submissions'
  else if (objective === cap.finish) {
    if (/ankle lock/i.test(title) && /heel hook/i.test(title)) subcategory = 'Ankle lock or heel hook'
    else if (/ankle lock/i.test(title)) subcategory = 'Ankle lock'
    else if (/heel hook|cross heel|straight heel/i.test(title)) subcategory = 'Heel hook'
    else if (/kneebar|knee bar/i.test(title)) subcategory = 'Kneebar'
    else if (/toe hold/i.test(title)) subcategory = 'Toe hold'
    else subcategory = 'Finish to a tap'
  } else if (objective === cap.defend && /heel (?:defense|hide)|hide (?:the )?heel|heel.to.hip/i.test(title)) subcategory = 'Hide the heel'
  else if (objective === cap.top && /back[ -]?tak|\bback\b/i.test(title)) subcategory = 'Take the back'
  else if (objective === cap.top && /wrestle|come up|path to top/i.test(all)) subcategory = 'Wrestle up'
  else if (/no releasing|without releasing|(?:keep|maintain).{0,22}(?:both )?ankle grips/i.test(all)) subcategory = 'Keep both ankle grips'
  else if (/\b(?:one[ -](?:hand|arm)|single[ -]hand|only use one (?:arm|hand))\b/i.test(title + ' ' + constraints)) subcategory = 'One hand or arm'
  else if (objective === cap.grip) subcategory = /connect(?:ed|ing)? (?:the )?(?:hands|palms)|hand connection/i.test(title + ' ' + conditions)
    ? 'Connect hands' : 'Toe or heel capture'
  else if (objective === cap.switch && /\bswitch(?:ing)? (?:sides|legs)|\b(?:leg|foot) switch|\bboth sides\b/i.test(title)) subcategory = 'Switch sides or legs'
  else if (objective === cap.enter && /destabili[sz]|put.{0,15}(?:on (?:their |the )?butt|back down)|butt.down/i.test(title + ' ' + goals)) subcategory = 'Off-balance first'
  else if (objective === cap.control && /(?:second(?:ary)?|both) leg|foot separation/i.test(title)) subcategory = 'Control the second leg'
  else if (game.type === 'continuous') subcategory = 'Continuous round'
  return { objective, subcategory }
}

export function parseLegLockMoves(body: unknown): LegLockMove[] | null {
  if (!Array.isArray(body) || !body.length || body.length > 500) return null
  const ids = new Set<string>()
  const moves: LegLockMove[] = []
  for (const entry of body) {
    const id: unknown = entry?.id
    const from = entry?.from
    const to = entry?.to
    if (typeof id !== 'string' || !id.trim() || ids.has(id) || !from || !to
      || !(from.subcategory === null || typeof from.subcategory === 'string')
      || !(from.subcategories === null || Array.isArray(from.subcategories) && from.subcategories.every((value: unknown) => typeof value === 'string'))
      || !validLegLockGroupName(to.objective) || !validLegLockGroupName(to.subcategory)) return null
    ids.add(id)
    moves.push({ id, from: { subcategory: from.subcategory, subcategories: from.subcategories }, to: { objective: to.objective, subcategory: to.subcategory } })
  }
  return moves
}
