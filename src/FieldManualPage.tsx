import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  extractArticleToc,
  getArticleNavigation,
  getEditorialFallbackText,
  getRenderableBlocks,
  manualSectionId,
  presentBlocks,
  searchManualArticles,
  type ManualArticle,
  type ManualBlock,
  type ManualMode,
  type PresentedBlock,
} from './fieldManual'

type Props = {
  articles: ManualArticle[]
  mode: ManualMode
  initialArticleId?: string
  onSelectArticle?: (articleId: string) => void
}

export default function FieldManualPage({ articles, mode, initialArticleId, onSelectArticle }: Props) {
  const [activeId, setActiveId] = useState(
    articles.some(article => article.id === initialArticleId) ? initialArticleId! : (articles[0]?.id ?? ''),
  )
  const [query, setQuery] = useState('')
  const [pendingSectionId, setPendingSectionId] = useState<string | null>(null)
  useEffect(() => {
    const target = articles.some(article => article.id === initialArticleId) ? initialArticleId! : (articles[0]?.id ?? '')
    setActiveId(current => current === target ? current : target)
  }, [articles, initialArticleId])
  const active = articles.find(article => article.id === activeId) ?? articles[0]
  const navigation = getArticleNavigation(articles, activeId)
  const blocks = useMemo(
    () => active ? presentBlocks(getRenderableBlocks(active), mode) : [],
    [active, mode],
  )
  const toc = useMemo(
    () => mode === 'coaching' ? extractArticleToc(blocks) : [],
    [blocks, mode],
  )
  const searchResults = useMemo(
    () => query.trim() ? searchManualArticles(articles, mode, query) : [],
    [articles, mode, query],
  )
  const searchChapterCount = useMemo(
    () => new Set(searchResults.map(hit => hit.articleId)).size,
    [searchResults],
  )

  useEffect(() => {
    if (!active || typeof window === 'undefined') return
    const targetId = pendingSectionId || (window.location.hash ? decodeURIComponent(window.location.hash.slice(1)) : '')
    if (!targetId) return
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ block: 'start' })
      if (pendingSectionId) setPendingSectionId(null)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [active, pendingSectionId])

  if (!active) return <div className="field-manual-empty"><h1>No articles available</h1></div>

  const selectArticle = (id: string, targetSection?: string) => {
    setActiveId(id)
    onSelectArticle?.(id)
    if (targetSection) {
      setPendingSectionId(targetSection)
    } else {
      setPendingSectionId(null)
      window.scrollTo({ top: 0 })
    }
  }

  const jumpToSection = (id: string) => {
    const element = document.getElementById(id)
    element?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const searchLabel = mode === 'coaching' ? 'Search coaching manual' : 'Search theory manual'
  const searchPlaceholder = mode === 'coaching' ? 'Search coaching guides…' : 'Search theory chapters…'
  const hasQuery = query.trim().length > 0

  const renderSearchResults = () => (
    <div className="field-manual-search-results" aria-live="polite">
      <div className="field-manual-search-summary">
        <span>
          {searchResults.length > 0
            ? `${searchResults.length} ${searchResults.length === 1 ? 'match' : 'matches'} across ${searchChapterCount} ${searchChapterCount === 1 ? 'chapter' : 'chapters'}`
            : `No matches for “${query.trim()}”`}
        </span>
        <button type="button" onClick={() => setQuery('')}>Clear</button>
      </div>
      {searchResults.length > 0 && (
        <ul className="field-manual-search-list">
          {searchResults.map((hit, index) => (
            <li key={`${hit.articleId}-${hit.sectionId ?? 'top'}-${index}`}>
              <button
                type="button"
                className="field-manual-search-hit"
                onClick={() => selectArticle(hit.articleId, hit.sectionId)}
              >
                <strong>{hit.articleTitle}</strong>
                {hit.sectionTitle && <span className="field-manual-search-section">{hit.sectionTitle}</span>}
                <span className="field-manual-search-snippet">{hit.snippet}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  return (
    <div className={`field-manual field-manual-${mode}`} id="field-manual-top">
      <div className="field-manual-mobile">
        <label className="field-manual-mobile-picker">
          <span>Choose chapter</span>
          <select value={active.id} onChange={event => selectArticle(event.target.value)}>
            {articles.map(article => <option key={article.id} value={article.id}>{article.title}</option>)}
          </select>
        </label>
        <label className="field-manual-search">
          <span>{searchLabel}</span>
          <input
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder={searchPlaceholder}
          />
        </label>
        {hasQuery && renderSearchResults()}
        {!hasQuery && toc.length >= 2 && (
          <details className="field-manual-toc-mobile">
            <summary>In this chapter ({toc.length})</summary>
            <ol className="field-manual-toc-list">
              {toc.map(item => (
                <li key={item.id} className={item.level === 3 ? 'is-sub' : undefined}>
                  <button type="button" onClick={() => jumpToSection(item.id)}>
                    {item.stepNumber !== undefined ? `${String(item.stepNumber).padStart(2, '0')} · ${item.title}` : item.title}
                  </button>
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>

      <aside className="field-manual-rail" aria-label={`${mode} chapters`}>
        <p className="field-manual-rail-title">{mode === 'coaching' ? 'The Field Manual' : 'Theory'}</p>
        <label className="field-manual-search">
          <span>{searchLabel}</span>
          <input
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder={searchPlaceholder}
          />
        </label>
        {hasQuery ? renderSearchResults() : (
          <>
            {articles.map((article, index) => (
              <button
                type="button"
                key={article.id}
                className="field-manual-chapter"
                aria-current={active.id === article.id ? 'page' : undefined}
                onClick={() => selectArticle(article.id)}
              >
                <span className="field-manual-chapter-index">{String(index + 1).padStart(2, '0')}</span>
                <span>{article.title}</span>
              </button>
            ))}
            <div
              className="field-manual-progress"
              role="progressbar"
              aria-label={`Chapter ${navigation.index + 1} of ${navigation.total}`}
              aria-valuemin={0}
              aria-valuemax={navigation.total}
              aria-valuenow={navigation.index + 1}
              aria-valuetext={`Chapter ${navigation.index + 1} of ${navigation.total}`}
            >
              <span style={{ width: `${((navigation.index + 1) / navigation.total) * 100}%` }} />
            </div>
            {toc.length >= 2 && (
              <nav className="field-manual-toc" aria-label="On this page">
                <p className="field-manual-rail-title">In this chapter</p>
                <ol className="field-manual-toc-list">
                  {toc.map(item => (
                    <li key={item.id} className={item.level === 3 ? 'is-sub' : undefined}>
                      <button type="button" onClick={() => jumpToSection(item.id)}>
                        {item.stepNumber !== undefined ? `${String(item.stepNumber).padStart(2, '0')} · ${item.title}` : item.title}
                      </button>
                    </li>
                  ))}
                </ol>
              </nav>
            )}
          </>
        )}
      </aside>

      <article className="field-manual-article" key={active.id}>
        <header className="manual-header">
          <div>
            {mode === 'coaching' && <p className="manual-eyebrow">Coaching Field Manual</p>}
            <h1>{active.title}</h1>
          </div>
          <p className="manual-article-index">
            <strong>{String(navigation.index + 1).padStart(2, '0')}</strong>
            {mode === 'coaching' ? 'Manual / coaching' : 'Theory'}
          </p>
        </header>

        <div className="manual-blocks">
          {mode === 'coaching' && active.id === 'design-games' && (
            <section className="manual-concept-pair" aria-label="Exposure and opportunity">
              <div><span>Exposure</span><strong>Present the real problem</strong></div>
              <b aria-hidden="true">→</b>
              <div><span>Opportunity</span><strong>Make solutions possible</strong></div>
            </section>
          )}
          {blocks.map((presented, index) => <ManualBlockView key={`${active.id}-${index}`} presented={presented} articleTitle={active.title} blockIndex={index} />)}
        </div>

        <nav className="manual-pager" aria-label="Article navigation">
          {navigation.previous ? <button type="button" onClick={() => selectArticle(navigation.previous!.id)}>← {navigation.previous.title}</button> : <span />}
          {navigation.next ? <button type="button" onClick={() => selectArticle(navigation.next!.id)}>{navigation.next.title} →</button> : <span />}
        </nav>
      </article>
    </div>
  )
}

/** Parse inline markdown (**bold**, *italic*, ***bold+italic***, [link](url)) into React nodes. */
function parseInlineMd(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  // Regex matches: markdown links, ***bold italic***, **bold**, *italic*
  const re = /(\[[^\]]+\]\([^)]+\)|\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*]+\*)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let key = 0
  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const m = match[0]
    if (m.startsWith('[') && m.includes('](')) {
      // Markdown link [text](url)
      const linkMatch = /\[([^\]]+)\]\(([^)]+)\)/.exec(m)
      if (linkMatch) {
        nodes.push(
          <a key={key++} href={linkMatch[2]} target="_blank" rel="noopener noreferrer" className="manual-inline-link">
            {linkMatch[1]}
          </a>
        )
      }
    } else if (m.startsWith('***') && m.endsWith('***')) {
      nodes.push(<strong key={key++}><em>{m.slice(3, -3)}</em></strong>)
    } else if (m.startsWith('**') && m.endsWith('**')) {
      nodes.push(<strong key={key++}>{m.slice(2, -2)}</strong>)
    } else if (m.startsWith('*') && m.endsWith('*')) {
      nodes.push(<em key={key++}>{m.slice(1, -1)}</em>)
    }
    lastIndex = match.index + m.length
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes.length ? nodes : [text]
}

function blockText(block: ManualBlock) {
  return typeof block.text === 'string' ? block.text : ''
}

function sectionId(text: string, blockIndex: number) {
  return manualSectionId(text, blockIndex)
}

function EditorialFallback({ block }: { block: ManualBlock }) {
  const fallbackText = getEditorialFallbackText(block)
  const lines = fallbackText.length ? fallbackText : ['Content unavailable.']
  return (
    <div className="manual-fallback">
      {lines.map((line, index) => <p className="manual-paragraph" key={index}>{parseInlineMd(line)}</p>)}
    </div>
  )
}

function TableBlock({ block }: { block: ManualBlock }) {
  const headers = Array.isArray(block.headers) ? block.headers as string[] : []
  const rows = Array.isArray(block.rows) ? block.rows as string[][] : []

  return (
    <div className="manual-table-wrap" tabIndex={0}>
      <table className="manual-table">
        <thead>
          <tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => cellIndex === 0
                ? <th key={cell} scope="row">{parseInlineMd(cell)}</th>
                : <td key={cell}>{parseInlineMd(cell)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ManualBlockView({ presented, articleTitle, blockIndex }: { presented: PresentedBlock; articleTitle: string; blockIndex: number }) {
  const { block, kind } = presented
  if (kind === 'image') {
    const src = typeof block.src === 'string' && block.src.trim() ? block.src : null
    if (!src) return <EditorialFallback block={block} />
    const alt = typeof block.alt === 'string' && block.alt.trim() ? block.alt : articleTitle
    return <figure className="manual-image"><img src={src} alt={alt} /></figure>
  }
  if (kind === 'step') {
    const title = typeof presented.title === 'string' && presented.title.trim() ? presented.title : null
    if (!title || typeof presented.stepNumber !== 'number') return <EditorialFallback block={block} />
    const id = sectionId(title, blockIndex)
    return <h2 className="manual-step" id={id}><span className="manual-step-number">{String(presented.stepNumber).padStart(2, '0')}</span><a href={`#${id}`}>{title}</a></h2>
  }
  if (kind === 'heading' && block.type === 'heading') {
    const text = typeof block.text === 'string' && block.text.trim() ? block.text : null
    if (!text) return <EditorialFallback block={block} />
    const id = sectionId(text, blockIndex)
    return block.level === '2'
      ? <h2 className="manual-section-heading" id={id}><a href={`#${id}`}>{text}</a></h2>
      : <h3 className="manual-subheading" id={id}><a href={`#${id}`}>{text}</a></h3>
  }
  if (kind === 'table') return <TableBlock block={block} />
  if (kind === 'checklist') {
    const text = typeof block.text === 'string' && block.text.trim() ? block.text : null
    if (!text) return <EditorialFallback block={block} />
    const id = sectionId(text, blockIndex)
    if (block.type === 'heading') {
      return <h2 className="manual-checklist-heading" id={id}><a href={`#${id}`}>{text}</a></h2>
    }
    return <p className="manual-checklist-item"><span aria-hidden="true">—</span>{parseInlineMd(text)}</p>
  }
  if (kind === 'field-note') {
    const sourceText = typeof block.quote === 'string' ? block.quote : blockText(block)
    const text = block.type === 'paragraph' ? sourceText.replace(/^"|"$/g, '') : sourceText
    if (!text.trim()) return <EditorialFallback block={block} />
    const source = typeof block.source === 'string' && block.source.trim() ? block.source : null
    return <blockquote className="manual-field-note"><span>Quote</span>{parseInlineMd(text)}{block.type === 'quote' && source && <cite>{source}</cite>}</blockquote>
  }
  if (kind === 'principle' || kind === 'constraint' || kind === 'win-condition') {
    const text = blockText(block)
    if (!text.trim()) return <EditorialFallback block={block} />
    const label = kind === 'principle' ? 'Principle' : kind === 'constraint' ? 'Constraint' : 'Win condition'
    return <aside className={`manual-emphasis manual-${kind}`}><span>{label}</span><p>{parseInlineMd(text)}</p></aside>
  }
  if (kind === 'list') {
    if (!Array.isArray(block.items) || !block.items.length || !block.items.every(item => typeof item === 'string')) return <EditorialFallback block={block} />
    const ListTag = block.ordered === true ? 'ol' : 'ul'
    return <ListTag className={`manual-list${block.ordered === true ? ' manual-ordered-list' : ''}`}>{block.items.map((item, index) => <li key={index}>{parseInlineMd(item)}</li>)}</ListTag>
  }
  if (kind === 'callout') {
    const text = blockText(block)
    if (!text.trim()) return <EditorialFallback block={block} />
    return <aside className="manual-callout"><span>Reference</span><p>{parseInlineMd(text)}</p></aside>
  }
  return <EditorialFallback block={block} />
}
