import FieldManualPage from './FieldManualPage'
import coachingFullData from './data/coaching-full.json'
import type { ManualArticle } from './fieldManual'

const COACHING_FULL = coachingFullData as ManualArticle[]

export default function CoachingPage({ initialArticleId, onSelectArticle }: {
  initialArticleId?: string
  onSelectArticle?: (articleId: string) => void
}) {
  return <FieldManualPage articles={COACHING_FULL} mode="coaching" initialArticleId={initialArticleId} onSelectArticle={onSelectArticle} />
}
