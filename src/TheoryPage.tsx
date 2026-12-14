import FieldManualPage from './FieldManualPage'
import theoryFullData from './data/theory-full.json'
import type { ManualArticle } from './fieldManual'

const THEORY_FULL = (theoryFullData as ManualArticle[]).filter(article => article.id !== 'hidden-logic')

export default function TheoryPage({ initialArticleId, onSelectArticle }: {
  initialArticleId?: string
  onSelectArticle?: (articleId: string) => void
}) {
  return <FieldManualPage articles={THEORY_FULL} mode="theory" initialArticleId={initialArticleId} onSelectArticle={onSelectArticle} />
}
