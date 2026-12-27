import originals from './originalGameTexts.json'

/**
 * Titles from before docs/game-format.md, so a coach who remembers one still finds the game.
 * The Vite build keeps only the games the library shows (vite.config.ts); an archived game adds its own when it loads.
 */
export const FORMER_TITLES: Record<string, string> = Object.fromEntries(
  Object.entries(originals).map(([id, original]) => [id, original.title]),
)
