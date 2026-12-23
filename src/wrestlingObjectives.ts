import type { Game } from './types'
import { handLockObjectiveMoves, hasUnfinishedHandLockRules } from './wrestlingHandLocks'
import { rearWaistOffBalanceGames, reviewedWrestlingGoals, WRESTLING_CONNECTION_GOAL } from './wrestlingCatalogue'

const handConnection = /\b(?:clos(?:e|ed|ing)|connect(?:ed|ing)?|lock(?:ed|ing)?|clasp(?:ed|ing)?) (?:both |their |your |the |own )?hands\b|\b(?:close[d]?|locked|clasped)[ -]hand(?:s)? (?:connection|grip|game)\b|\bhands? (?:connect(?:ed)?|locked|clasped)\b/i
const escapeConnection = /\b(?:free(?:ing)? (?:\w+ ){0,2}(?:leg|ankle)|break(?:ing)? (?:free|(?:the |their )?(?:grip|connection))|separat(?:e|ing) (?:\w+ ){0,2}hands|leg freedom)\b/i
const holdConnection = /\b(?:keep|maintain|stay|remain|hold)\w*\b[^.!?]{0,30}\b(?:connected|connection|grip|tie|hook|underhook|overhook|leg)\w*\b/i
const objectiveRules: ReadonlyArray<readonly [string, RegExp]> = [
  ['Fight for grips and inside position', /\b(?:hand[ -]?fight\w*|grip[ -]?fight\w*|pummel\w*|inside (?:tie|position)|head position|qualifying touches)\b/i],
  [WRESTLING_CONNECTION_GOAL, /\b(?:keep|maintain|stay|remain|switch|cycle)\w* (?:\w+ ){0,3}(?:connect\w*|contact|tie|grip|underhook|overhook)\b/i],
  [WRESTLING_CONNECTION_GOAL, escapeConnection],
  ['Off-balance to hands, knees or hips', /\b(?:destabili[sz]\w*|off[ -]?balanc\w*|snap(?:down| down)|(?:hands?|hips?|knees?|butt|elbows?) (?:touch|hit|to|on) (?:the )?(?:mat|floor)|fall (?:to|onto|on) (?:their |the )?(?:hands|hips|knees|butt|back))\b/i],
  ['Get to a leg', /\b(?:touch|reach|grab|capture|connect to|get to|pick up)\w* (?:\w+ ){0,4}(?:leg|ankle|knee)s?\b|\b(?:shot entry|leg pickup|leg entr(?:y|ies))\b/i],
  ['Finish a leg attack', /\b(?:finish|complete)\w* (?:\w+ ){0,4}(?:shot|single[ -]leg|double[ -]leg|takedown)s?\b|\b(?:single|double)[ -]leg (?:takedown|finish)\b|\b(?:cover(?:ing)? (?:the |their )?hips|lift (?:both |their )?feet)\b/i],
  ['Sweep or trip the opponent', /\b(?:foot[ -](?:sweep\w*|to[ -]foot contact)|stick(?:ing)?[ -]and[ -]pull\w*|trip(?:s|ping)?)\b/i],
  ['Get behind or control from behind', /\b(?:get(?:ting)?|go(?:ing)?|stay(?:ing)?|control(?:ling)?) (?:\w+ ){0,2}behind\b|\b(?:back[ -]take|rear body[ -]lock|behind (?:the |their )?hips)\b/i],
  ['Play an open wrestling round', /\b(?:open (?:standing |wrestling )?round|full standing round|full integration)\b/i],
]

const consecutiveTouches = /\bconsecutive touch\w*\b|\btouch\w* (?:in a row|back[ -]to[ -]back)\b/i
export const LOCK_HANDS_OBJECTIVE = 'Lock hands around the opponent'
const STANDING_NEUTRAL = 'Standing neutral'
export const CLINCH_AND_TIES = 'Clinch and ties'
export const WRESTLING_START_LABELS = [
  STANDING_NEUTRAL,
  'Underhook / overhook',
  'Over-under',
  'Mutual or double underhooks',
  'Inside elbow, wrist or head position',
  'Front headlock',
  'Body lock / waist grip',
  'Rear body lock / behind the hips',
  'Leg already held',
  'Grounded / scramble',
  'Other or unspecified start',
] as const

type WrestlingStart = typeof WRESTLING_START_LABELS[number]

export const WRESTLING_START_GROUPS: readonly { label: string; starts: readonly WrestlingStart[] }[] = [
  { label: STANDING_NEUTRAL, starts: [STANDING_NEUTRAL] },
  { label: CLINCH_AND_TIES, starts: ['Underhook / overhook', 'Over-under', 'Mutual or double underhooks', 'Inside elbow, wrist or head position'] },
  { label: 'Leg already held', starts: ['Leg already held'] },
  { label: 'Body locks', starts: ['Body lock / waist grip', 'Rear body lock / behind the hips'] },
  { label: 'Front headlock', starts: ['Front headlock'] },
  { label: 'Scrambles and other starts', starts: ['Grounded / scramble', 'Other or unspecified start'] },
]

export function getWrestlingStarts(game: Game): WrestlingStart[] {
  if (game.category !== 'standing') return []

  // The setup sometimes continues into instructions. Classify only the opening position.
  const setup = game.startingPosition.split(/(?:[.;]\s+|,\s+(?:then|before)\b|\b(?:then|before|works? to|tries? to|aims? to|hand fights? to|the goal is)\b)/i)
  const opening = /^(?:(?:both |two )(?:players )?(?:start )?|start )?standing(?: engagement)?[.!]?$/i.test(setup[0].trim())
    ? setup.slice(0, 2).join(' ')
    : setup[0]
  const starts: WrestlingStart[] = []
  if (/\b(?:neutral|disconnected|no grips|no connections|no contact|free movement|moving freely|hand[ -]?fight\w*)\b/i.test(opening)) starts.push(STANDING_NEUTRAL)
  if (/\b(?:mutual|double) under[ -]?hooks?\b|\beach (?:player )?has (?:an? )?under[ -]?hook\b|\bboth players (?:start |have )?(?:with )?under[ -]?hooks?\b/i.test(opening)) {
    starts.push('Mutual or double underhooks')
  } else if (/\bover[ /-]under\b/i.test(opening)) {
    starts.push('Over-under')
  } else if (/\b(?:under|over)[ -]?hook/i.test(opening) && !/\b(?:no|without) (?:an? )?(?:under|over)[ -]?hook/i.test(opening)) {
    starts.push('Underhook / overhook')
  }
  if (/\b(?:elbow|wrist|collar|inside|outside)[ -]tie\b|\b(?:inside|outside)(?: the)? elbows?\b|\belbow (?:tie|grip|position)\b|\bwrist (?:grip|control)\b|\btwo[ -]on[ -]one\b|\b(?:head|forehead) (?:on|in|pressed into) [^.;]{0,30}\bchest\b/i.test(opening)) starts.push('Inside elbow, wrist or head position')
  if (/\b(?:front |standing )?head[ -]?lock\b|\bhands around (?:the )?head and shoulder\b/i.test(opening)) starts.push('Front headlock')
  if (/\b(?:rear|back) body[ -]?lock\b|\b(?:behind|rear.facing)\b[^.;]{0,45}\b(?:hips?|waist|lock|grip)\b|\b(?:hips?|waist|lock|grip)\b[^.;]{0,35}\bfrom behind\b/i.test(opening)) {
    starts.push('Rear body lock / behind the hips')
  } else if (/\b(?:body[ -]?lock|tight waist|waist (?:grip|lock|connection)|(?:connected|locked|clasped) (?:around|to) [^.;]{0,25}\b(?:waist|hips))\b/i.test(opening)) {
    starts.push('Body lock / waist grip')
  }
  if (/\b(?:single[ -]?leg|double[ -]?leg|in on one or both legs)\b|\b(?:connect\w*|attach\w*|holding|grabs?|grips?)\b[^.;]{0,45}\b(?:leg|knee|ankle)\b|\b(?:leg|ankle) (?:hold|connection|captured)\b/i.test(opening)) starts.push('Leg already held')
  if (/\b(?:seated|grounded|scrambl\w*|turtle|kneeling|on all fours|on (?:both |their |one )?knees|on (?:their |the )?(?:hands and knees|butt|back))\b/i.test(opening)) starts.push('Grounded / scramble')
  if (starts.length === 0) starts.push(/\b(?:standing|stands?|on (?:their )?feet)\b/i.test(opening) ? STANDING_NEUTRAL : 'Other or unspecified start')
  return starts
}

type VariationRule = readonly [label: string, pattern: RegExp]
const objectiveVariations: Record<string, readonly VariationRule[]> = {
  'Off-balance to hands, knees or hips': [
    ['Hands to the mat', /\bsnap[ -]?down|\bhands? (?:to|down|on|touch\w*|hit\w*) (?:the )?(?:mat|floor)|\bhands down\b/i],
    ['Knees to the mat', /\b(?:to|onto|on) (?:both |their |the |one )?knees?\b|\bknees? (?:touch|hit|to)\b/i],
    ['Hips, butt or back to the mat', /\b(?:to|onto|on) (?:their |the )?(?:hips?|butt|back)\b|\b(?:hips?|butt|back) (?:to|touch|hit)\b/i],
    ['Block the knee', /\bknee[ -]block\w*\b|\bblock\w* (?:the |their )?knee\b/i],
  ],
  'Fight for grips and inside position': [
    ['Win inside elbow position', /\binside (?:elbows?|ties?|position)|\belbows? inside\b/i],
    ['Win an underhook', /\bpummel\w*\b|\b(?:win|earn|get|achieve|establish|find)\w*\b[^.!?]{0,28}\bunder[ -]?hook|\bget under (?:an? |the )?elbow/i],
    ['Control wrists, elbows or hands', /\bwrist\w*|\b(?:hand|elbow) (?:position|tie|grip|control)|\bmore grips\b/i],
    ['Win head position', /\bhead position\b|\bhead (?:on|connected|control)|\bcollar[ -]tie/i],
    ['Score touches', /\b(?:score|collect|qualifying|consecutive)\w*\b[^.!?]{0,32}\btouches\b/i],
  ],
  [WRESTLING_CONNECTION_GOAL]: [
    ['Hold or break the connection', new RegExp(`${holdConnection.source}|${escapeConnection.source}`, 'i')],
    ['Switch between connections', /\b(?:switch|cycl\w+|transition|convert)\w*\b[^.!?]{0,34}\b(?:grips?|connections?|ties?|head|hips?|waist|legs?|ankles?)\b/i],
    ['Off-balance before switching', /\b(?:destabili[sz]|off[ -]?balanc|hands? (?:on|to) (?:the )?mat)[^.!?]{0,90}\b(?:before|then|to)\b[^.!?]{0,38}\bswitch/i],
    ['Free the leg', /\b(?:free\w*|extract\w*|get)[^.!?]{0,28}\b(?:leg|ankle)\b|\bleg freedom\b/i],
    ['Return to face-to-face or neutral', /\bface[ -]to[ -]face\b|\bneutral\b/i],
  ],
  'Sweep or trip the opponent': [
    ['Find foot-to-foot contact', /\bfoot[ -]to[ -]foot|\bfoot contact\b/i],
    ['Stick and pull', /\bstick(?:ing)?[ -]+and[ -]+pull/i],
    ['Step inside or behind the feet', /\b(?:between|behind) (?:their |the )?feet\b|\blead leg (?:inside|behind)\b/i],
    ['Finish a sweep or trip', /\b(?:fall|falls|sweep|trip)\b[^.!?]{0,55}\b(?:mat|down|butt|back|hips)\b|\bfinish\w* (?:a |the )?(?:foot[ -]?)?sweep/i],
  ],
  'Get to a leg': [
    ['Touch the leg or knee', /\b(?:touch\w* (?:behind )?[^.!?]{0,28}(?:leg|knee|ankle)|(?:leg|knee|ankle) touch)/i],
    ['Attach to one leg', /\bsingle[ -]leg\b|\b(?:attach|connect|grab|capture)\w*\b[^.!?]{0,32}\b(?:one |a |the |their )?leg\b/i],
    ['Reach the ankle or knee', /\b(?:ankle|behind the knee|knee pit)\b/i],
    ['Lift the leg', /\b(?:lift|pick\w* up|rais\w*)\b[^.!?]{0,35}\b(?:leg|ankle)\b|\bleg off (?:the )?(?:mat|floor|ground)\b/i],
  ],
  'Finish a leg attack': [
    ['Finish a single leg', /\bsingle[ -]leg\b/i],
    ['Finish a double leg', /\bdouble[ -]leg\b/i],
    ['Cover or connect to the hips', /\b(?:cover\w*|connect\w* to)[^.!?]{0,30}\bhips\b|\bhip (?:control|coverage|connection)\b/i],
  ],
  'Get behind or control from behind': [
    ['Get behind', /\b(?:get|go|reach|move)\w*\b[^.!?]{0,30}\bbehind\b|\bback take\b/i],
    ['Stay behind', /\b(?:stay|remain|keep)\w*\b[^.!?]{0,30}\bbehind\b/i],
    ['Lock around the hips or waist', /\b(?:hips?|waist)\b|\b(?:rear|back) body[ -]?lock\b/i],
  ],
  'Score consecutive touches': [
    ['Hands-down touches', /\bhands down\b|\bhands? (?:to|on|touch\w*) (?:the )?mat\b/i],
    ['Leg or knee touches', /\b(?:leg|knee|ankle) touch|\btouch[^.!?]{0,28}\b(?:leg|knee|ankle)/i],
    ['Race against a connection', /\bvs\.?\b|\brace\b|\btouch (?:player|collector)\b/i],
  ],
}

export function getWrestlingVariations(game: Game, objective: string): readonly string[] {
  if (objective === LOCK_HANDS_OBJECTIVE) return [getHandLockGroup(game)]
  const rules = objectiveVariations[objective]
  if (!rules) return []
  const goals = [game.title, game.roundOutcome, ...game.players.flatMap(player => [player.objective, player.winCondition])].join('\n')
  const matches = rules.filter(([, pattern]) => pattern.test(goals)).map(([label]) => label)
  return matches.length > 0 ? matches : ['Other variations']
}

export const HAND_LOCK_GROUPS = [
  'Score touches before locking hands',
  'Race against a different scoring goal',
  'Start with an underhook or overhook',
  'Earn an underhook or inside tie',
  'Lock around a specific target',
  'Find a lock from open hand fighting',
  'Other hand-lock games',
  'Start with mutual underhooks',
] as const

export function getHandLockGroup(game: Game): typeof HAND_LOCK_GROUPS[number] {
  const setup = game.startingPosition
  const rules = [game.roundOutcome, ...game.players.flatMap(player => [player.objective, player.winCondition])].filter(Boolean).join(' ')
  const sequence = [game.title, rules].join(' ')
  if (/\b(?:touch collector|touch player|hand connector|one player.{0,30}scores|vs\.? (?:close|lock)|top player wins by collecting.{0,60}touch\w*[^.]*\. bottom player wins by clos)\b/i.test(sequence)) return HAND_LOCK_GROUPS[1]
  if (/\b(?:collect|score|get|make|consecutive|qualifying|two|three|2|3)\b[^.!?]{0,28}\btouches?\b[^.!?]{0,60}\b(?:then|to close|to lock|before)\b[^.!?]{0,40}(?:lock|clos|connect)|(?:lock|clos|connect)[^.!?]{0,65}\bafter\b[^.!?]{0,32}\btouches?\b|\btouches?\s*(?:\+|→)\s*(?:hand[s]? lock|clos|lock|connect)/i.test(sequence)) return HAND_LOCK_GROUPS[0]
  if (/\b(?:mutual|double) underhooks?\b|\bboth players (?:start |have )?(?:with )?underhooks?\b/i.test(setup)) return HAND_LOCK_GROUPS[7]
  if (/\b(?:under[ -]?hook|over[ -]?hook|over[ -]under)/i.test(setup) && !/\b(?:no|without) (?:an? )?(?:underhook|overhook)/i.test(setup)) return HAND_LOCK_GROUPS[2]
  if (/\b(?:get|win|earn|achieve|establish|gain|pummel)\w* (?:\w+ ){0,5}(?:underhook|inside (?:tie|position))\b|\b(?:under|behind) (?:the |their )?elbow\b/i.test(sequence)) return HAND_LOCK_GROUPS[3]
  if (/\b(?:body lock|rear lock)\b|\b(?:clos\w*|lock\w*|connect\w*) (?:\w+ ){0,5}(?:around|behind|under) (?:the |their |one |both )?(?:head|neck|hips|waist|body|torso|elbows?|legs?|knees?|ankles?)\b/i.test(sequence) && !/\b(?:anywhere|any (?:valid |legal )?(?:close|lock)|armpits to ankles|shoulders to ankles)\b/i.test(rules)) return HAND_LOCK_GROUPS[4]
  if (/\b(?:neutral|hand[ -]?fight\w*|grip[ -]?fight\w*|disconnected|no grips|no connections)\b/i.test([setup, game.title].join(' '))) return HAND_LOCK_GROUPS[5]
  return HAND_LOCK_GROUPS[6]
}
const touchesAsSetup = /(?:after|then|before|→|followed by|\+)\s*.{0,65}(?:touch|clos|lock|connect)|touch.{0,65}(?:then|followed by|→|\+)\s*.{0,65}(?:clos|lock|connect)/i

function endsWithHandConnection(goal: string): boolean {
  const match = handConnection.exec(goal)
  if (!match) return false
  const afterConnection = goal.slice(match.index + match[0].length)
  return !/^[^.!?]{0,100}\b(?:then|and|with|followed by)\b[^.!?]{0,60}\b(?:destabili[sz]\w*|put \w+ down|take\w* \w+ down|takedown|off[ -]balanc\w*)\b/i.test(afterConnection)
}

export function getWrestlingObjectives(game: Game): string[] {
  if (game.category !== 'standing') return []
  if (hasUnfinishedHandLockRules(game)) return ['Needs rules review']

  const playerGoals = game.players.flatMap(({ objective, winCondition }) => [objective, winCondition])
  const goalText = [game.roundOutcome, ...playerGoals].filter(Boolean).join('\n')
  const objectives = objectiveRules
    .filter(([label]) => label !== 'Finish a leg attack' || !rearWaistOffBalanceGames.has(game.id))
    .filter(([, pattern]) => pattern.test(goalText) || pattern.test(game.title))
    .map(([label]) => label)

  const outcome = game.roundOutcome ?? ''
  const connectionGoals = handConnection.test(outcome) ? outcome.split(/[.!?;]|\bOR\b/i) : [...playerGoals, game.title]
  const reviewedMove = handLockObjectiveMoves.get(game.id)
  if (reviewedMove) objectives.push(...reviewedMove)
  else if (connectionGoals.some(endsWithHandConnection)) objectives.push(LOCK_HANDS_OBJECTIVE)
  const reviewedGoal = reviewedWrestlingGoals.get(game.id)
  if (reviewedGoal) objectives.push(reviewedGoal)

  const touchSequence = /\btouch\w* to (?:close[d]?|lock(?:ed)?|body lock)\b/i.test(game.title)
  if (!touchSequence && [game.roundOutcome ?? '', ...playerGoals].some(goal =>
    consecutiveTouches.test(goal) && (!touchesAsSetup.test(goal) || /\b(?:vs\.?|touch (?:player|collector))\b/i.test(goal)),
  )) objectives.push('Score consecutive touches')
  return [...new Set(objectives)]
}
