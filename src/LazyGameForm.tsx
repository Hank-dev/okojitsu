import { lazy, Suspense, type ComponentProps } from 'react'
import type GameFormImpl from './GameForm'

const LazyImpl = lazy(() => import('./GameForm'))

export default function GameForm(props: ComponentProps<typeof GameFormImpl>) {
  return (
    <Suspense fallback={<div className="page-loading" role="status">Loading editor…</div>}>
      <LazyImpl {...props} />
    </Suspense>
  )
}
