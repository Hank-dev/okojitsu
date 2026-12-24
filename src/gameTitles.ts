import type { Game } from './types'
import { isUnmodifiedSeedGame } from './seedRegistry'
import formerTitles from './data/formerGameTitles.json'

/** Titles from before docs/game-format.md, so a coach who remembers one still finds the game. */
export const FORMER_TITLES: Readonly<Record<string, string>> = formerTitles

const sourceLabel = /^(?:club|10p|b-team|diego pato|unified|fundamentals|beginner|intermediate|advanced|all[- ]levels|unnamed|day \d+|week \d+(?: game \d+)?|(?:live class(?: floor)? )?game \d+|(?:london|cebu|munich|quer[eé]taro|singapore|kaohsiung|philippines)(?: day \d+)?|[^()]*\bseminar(?: (?:day )?\d+(?:→\d+)?)?)$/i

export function cleanGameTitle(title: string): string {
  const cleaned = title
    .replace(/^Mock Class Game \d+\s*[—–-]\s*/i, '')
    .replace(/^All[- ]Levels\s+(?=(?:Standing|Guard|Pins)\s+[—–])/i, '')
    .replace(/(?<=\p{L})\s+Game \d+(?=\s+[—–-]\s+\S)/iu, '')
    .replace(/\s*\(([^()]*)\)/g, (annotation, label: string) => sourceLabel.test(label.trim())
      ? ''
      : annotation.replace(/,\s*All[- ]Levels(?=\))/i, ''))
    .replace(/(?:\s+[—–-])?\s+Game \d+(?=\s+\()/i, '')
    .trim()
  const parts = cleaned.split(/(\s+[—–-]\s+)/)
  while (parts.length > 1 && sourceLabel.test(parts[parts.length - 1].trim())) parts.splice(-2)
  while (parts.length > 1 && sourceLabel.test(parts[0].trim())) parts.splice(0, 2)
  return parts.join('').replace(/\s+Game \d+$/i, '').trim() || title
}

const seriesNames = new Map([
  ['Querétaro Day 2 — Foundations Blueprint', 'Single-leg, entanglement & front-headlock foundations'],
  ['Foundations — Phase Transitions 2 Week 3', 'Foundations: phase transitions'],
])

export function normalizeGameTitles(game: Game): Game {
  if (isUnmodifiedSeedGame(game)) return game
  const title = cleanGameTitle(game.title)
  const { progression } = game
  if (progression) {
    const chainLabel = seriesNames.get(progression.chainLabel) ?? cleanGameTitle(progression.chainLabel)
    if (chainLabel !== progression.chainLabel) return { ...game, title, progression: { ...progression, chainLabel } }
  }
  return title === game.title ? game : { ...game, title }
}
