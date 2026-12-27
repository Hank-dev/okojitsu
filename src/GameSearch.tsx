import { useEffect, useRef, useState } from 'react'

const MagnifierIcon = ({ size, className }: { size: number; className?: string }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
    <path d="M10.75 10.75L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
)

/** The game search of the Library and the Class Builder: an icon that opens into a field. */
export default function GameSearch({ query, onQuery, onOpen, shortcut }: {
  query: string
  onQuery: (query: string) => void
  /** Called when the coach starts searching, to load what the search needs. */
  onOpen?: () => void
  /** Whether "/" opens the search now. Leave out to do without the shortcut. */
  shortcut?: boolean
}) {
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const openSearch = () => {
    onOpen?.()
    setOpen(true)
    inputRef.current?.focus() // when it was open already; a new field focuses itself
    inputRef.current?.select()
  }

  useEffect(() => {
    if (!shortcut) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return
      event.preventDefault()
      openSearch()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  if (!open && query === '') return (
    <button type="button" className="atlas-search-trigger" aria-label="Search games" aria-expanded={false} title={shortcut === undefined ? 'Search games' : 'Search games (/)'} onClick={openSearch}>
      <MagnifierIcon size={15} />
    </button>
  )
  return (
    <div className="atlas-search">
      <MagnifierIcon size={14} className="atlas-search-icon" />
      <input
        ref={inputRef}
        autoFocus
        aria-label="Search games"
        value={query}
        onFocus={onOpen}
        onBlur={() => setOpen(false)}
        onChange={event => onQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          onQuery('')
          event.currentTarget.blur()
        }}
      />
      <button
        type="button"
        className="atlas-clear-all"
        aria-label={query === '' ? 'Close search' : 'Clear search'}
        onMouseDown={event => event.preventDefault()}
        onClick={() => {
          setOpen(query !== '')
          onQuery('')
          if (query !== '') inputRef.current?.focus()
        }}
      >
        ×
      </button>
    </div>
  )
}
