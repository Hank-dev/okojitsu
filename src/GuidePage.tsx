import FieldManualPage from './FieldManualPage'
import theoryFullData from './data/theory-full.json'
import coachingFullData from './data/coaching-full.json'
import type { ManualArticle, ManualSection } from './fieldManual'

const THEORY_FULL = (theoryFullData as ManualArticle[]).filter(article => article.id !== 'hidden-logic')
const COACHING_FULL = coachingFullData as ManualArticle[]

const GUIDE_SECTIONS: ManualSection[] = [
  { id: 'theory', title: 'Theory', articles: THEORY_FULL },
  { id: 'coaching', title: 'Coaching', articles: COACHING_FULL },
]

export default function GuidePage({
  initialArticleId,
  onSelectArticle,
  onNavigatePath,
}: {
  initialArticleId?: string
  onSelectArticle?: (articleId: string) => void
  onNavigatePath?: (pathname: string) => void
}) {
  return (
    <FieldManualPage
      sections={GUIDE_SECTIONS}
      initialArticleId={initialArticleId}
      onSelectArticle={onSelectArticle}
      onNavigatePath={onNavigatePath}
    />
  )
}
