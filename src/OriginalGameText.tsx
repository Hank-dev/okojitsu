import { useState } from 'react'
import { FORMER_TITLES } from './gameTitles'

/** A game's wording before it was rewritten to docs/game-format.md. `stored` is text an older overlay covered on the page. */
type OriginalText = {
  title: string
  start: string
  players: { role: string; task?: string; stored?: string; win?: string; constraints?: string[]; focus?: string[] }[]
  shared?: string[]
  focus?: string[]
  outcome?: string
  notes?: string
  rationale?: string
}

let originals: Promise<Record<string, OriginalText>> | null = null

function loadOriginals() {
  originals ??= import('./data/originalGameTexts.json')
    .then(mod => mod.default as Record<string, OriginalText>)
    .catch(error => {
      originals = null
      throw error
    })
  return originals
}

function lines(original: OriginalText): [label: string, text: string][] {
  const list = (items?: string[]) => items?.join('\n') ?? ''
  const rows: [string, string][] = [
    ['Title', original.title],
    ['Start', original.start],
    ...original.players.flatMap((player): [string, string][] => [
      [player.role, player.task ?? ''],
      ['Full task', player.stored ?? ''],
      ['Win', player.win ?? ''],
      ['Constraints', list(player.constraints)],
      ['Task focus', list(player.focus)],
    ]),
    ['Shared constraints', list(original.shared)],
    ['Task focus', list(original.focus)],
    ['Win & reset', original.outcome ?? ''],
    ['Notes', original.notes ?? ''],
    ['Rationale', original.rationale ?? ''],
  ]
  return rows.filter(([, text]) => text)
}

export default function OriginalGameText({ gameId }: { gameId: string }) {
  const [original, setOriginal] = useState<OriginalText | null>(null)
  const [failed, setFailed] = useState(false)
  if (!Object.hasOwn(FORMER_TITLES, gameId)) return null

  const load = () => {
    setFailed(false)
    loadOriginals().then(all => setOriginal(all[gameId] ?? null)).catch(() => setFailed(true))
  }

  return (
    <details className="detail-section detail-original" onToggle={event => { if (event.currentTarget.open && !original) load() }}>
      <summary className="detail-label">Original text</summary>
      {original
        ? <dl>{lines(original).map(([label, text], index) => <div key={index}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
        : <p>{failed ? 'Could not load the original text. Close and open to try again.' : 'Loading …'}</p>}
    </details>
  )
}
