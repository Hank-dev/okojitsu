import { useMemo } from 'react'
import type { CategoryMetaMap, Game } from './types'
import { AtlasGameCard, type SessionGameContext } from './GameDetail'

type Props = {
  games: Game[]
  categoryMeta: CategoryMetaMap
  onOpenGame: (game: Game, context?: SessionGameContext) => void
}

/** Games being considered for the library, kept out of it until checked against similar games. */
export default function CandidateGamesPage({ games, categoryMeta, onOpenGame }: Props) {
  const groups = useMemo(() => {
    const bySource = new Map<string, Game[]>()
    for (const game of games) bySource.set(game.source, [...(bySource.get(game.source) ?? []), game])
    return [...bySource.entries()]
  }, [games])

  return (
    <div className="atlas-page candidate-games-page">
      <header className="atlas-hero">
        <span className="atlas-eyebrow">Under review</span>
        <h1>Games to consider.</h1>
        <p className="candidate-games-intro">
          These games are not in the library yet. Compare each one with the library first, so games that only repeat
          an existing game stay out. {games.length} {games.length === 1 ? 'game' : 'games'} to review.
        </p>
      </header>
      {groups.length === 0 && <p className="atlas-empty">No games are waiting for review.</p>}
      {groups.map(([source, sourceGames]) => (
        <section key={source} className="candidate-games-group" aria-label={source}>
          <h2>{source} <span>{sourceGames.length} {sourceGames.length === 1 ? 'game' : 'games'}</span></h2>
          <div className="atlas-grid">
            {sourceGames.map((game, index) => (
              <AtlasGameCard
                key={game.id}
                game={game}
                custom={false}
                categoryMeta={categoryMeta}
                browseBy="subcategories"
                deletionCandidate={false}
                onOpen={() => onOpenGame(game, { games: sourceGames, index, label: 'Under review' })}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
