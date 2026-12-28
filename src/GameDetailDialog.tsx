import { useEffect, useRef, type ReactNode } from 'react'

export default function GameDetailDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const shellRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const shell = shellRef.current
    if (!shell) return
    const previousFocus = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    const focusFrame = window.requestAnimationFrame(() => (shell.querySelector<HTMLElement>('.detail-close-btn, .archive-warning button') ?? shell).focus())
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return }
      if (event.key !== 'Tab') return
      const elements = Array.from(shell.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])')).filter(element => element.getClientRects().length > 0 && !element.closest('details:not([open]) > :not(summary)'))
      const first = elements[0]
      const last = elements[elements.length - 1]
      if (!first) { event.preventDefault(); shell.focus(); return }
      if (event.shiftKey && (document.activeElement === first || !shell.contains(document.activeElement))) {
        event.preventDefault(); last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !shell.contains(document.activeElement))) {
        event.preventDefault(); first.focus()
      }
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.cancelAnimationFrame(focusFrame)
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
      window.requestAnimationFrame(() => { if (previousFocus?.isConnected) previousFocus.focus() })
    }
  }, [])

  return <div className="atlas-detail-overlay" role="dialog" aria-modal="true" aria-label={title}>
    <div className="atlas-detail-shell" ref={shellRef} tabIndex={-1}>{children}</div>
  </div>
}
