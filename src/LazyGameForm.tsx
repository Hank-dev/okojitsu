import { lazy, Suspense, type ComponentProps } from 'react'
import type GameFormImpl from './GameForm'
import { LoadErrorBoundary } from './pageLoad'

const LazyImpl = lazy(() => import('./GameForm'))

export default function GameForm(props: ComponentProps<typeof GameFormImpl>) {
  return (
    <LoadErrorBoundary message="The game editor did not load." onClose={props.onClose}>
      <Suspense fallback={<div className="page-loading" role="status">Loading editor…</div>}>
        <LazyImpl {...props} />
      </Suspense>
    </LoadErrorBoundary>
  )
}
