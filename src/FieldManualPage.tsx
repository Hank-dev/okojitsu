import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  getArticleNavigation,
  getEditorialFallbackText,
  getRenderableBlocks,
  manualSectionId,
  presentBlocks,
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

  useEffect(() => {
    if (!active || typeof window === 'undefined') return
    const targetId = window.location.hash ? decodeURIComponent(window.location.hash.slice(1)) : ''
    if (!targetId) return
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [active])

  if (!active) return <div className="field-manual-empty"><h1>No articles available</h1></div>

  const selectArticle = (id: string) => {
    setActiveId(id)
    onSelectArticle?.(id)
    window.scrollTo({ top: 0 })
  }

  return (
    <div className={`field-manual field-manual-${mode}`} id="field-manual-top">
      <div className="field-manual-mobile">
        <select aria-label="Choose article" value={active.id} onChange={event => selectArticle(event.target.value)}>
          {articles.map(article => <option key={article.id} value={article.id}>{article.title}</option>)}
        </select>
      </div>

      <aside className="field-manual-rail" aria-label={`${mode === 'coaching' ? 'Coaching' : 'Theory'} articles`}>
        {articles.map(article => (
          <button
            type="button"
            key={article.id}
            className="field-manual-chapter"
            aria-current={active.id === article.id ? 'page' : undefined}
            onClick={() => selectArticle(article.id)}
          >
            {article.title}
          </button>
        ))}
      </aside>

      <article className="field-manual-article" key={active.id}>
        <h1 className="manual-title">{active.title}</h1>

        <div className="manual-blocks">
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

/** Turn straight double quotes into “curly” ones. */
function smartQuotes(text: string) {
  return text.replace(/(^|[\s([*—–/])"/g, '$1“').replace(/"/g, '”')
}

/** Parse inline markdown (**bold**, *italic*, ***bold+italic***, [link](url)) into React nodes. */
function parseInlineMd(rawText: string): ReactNode[] {
  const text = smartQuotes(rawText)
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
      <table className={`manual-table${headers.length === 2 ? ' manual-table-cols-2' : ''}`}>
        <thead>
          <tr>{headers.map((header, index) => <th key={`${index}-${header}`} scope="col">{header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => cellIndex === 0
                ? <th key={`${rowIndex}-${cellIndex}`} scope="row">{parseInlineMd(cell)}</th>
                : <td key={`${rowIndex}-${cellIndex}`}>{parseInlineMd(cell)}</td>)}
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
    return (
      <figure className="manual-image">
        {src.endsWith('.jpg') ? (
          <picture>
            <source srcSet={src.replace(/\.jpg$/, '.webp')} type="image/webp" />
            <img src={src} alt={alt} decoding="async" />
          </picture>
        ) : (
          <img src={src} alt={alt} decoding="async" />
        )}
      </figure>
    )
  }
  if (kind === 'step' || kind === 'heading') {
    const title = (kind === 'step' ? presented.title : blockText(block))?.trim()
    if (!title) return <EditorialFallback block={block} />
    const id = manualSectionId(title, blockIndex)
    const label = smartQuotes(kind === 'step' ? `${presented.stepNumber}. ${title}` : title)
    return kind === 'step' || block.level === '2'
      ? <h2 className="manual-section-heading" id={id}><a href={`#${id}`}>{label}</a></h2>
      : <h3 className="manual-subheading" id={id}><a href={`#${id}`}>{label}</a></h3>
  }
  if (kind === 'table') return <TableBlock block={block} />
  if (kind === 'quote') {
    const text = (typeof block.quote === 'string' ? block.quote : blockText(block)).trim().replace(/^["“]|["”]$/g, '')
    if (!text) return <EditorialFallback block={block} />
    const source = typeof block.source === 'string' && block.source.trim() ? block.source : null
    return <blockquote className="manual-quote"><p>“{parseInlineMd(text)}”</p>{source && <cite>{source}</cite>}</blockquote>
  }
  if (kind === 'paragraph') return <p className="manual-paragraph">{parseInlineMd(blockText(block))}</p>
  if (kind === 'list') {
    if (!Array.isArray(block.items) || !block.items.length || !block.items.every(item => typeof item === 'string')) return <EditorialFallback block={block} />
    const ListTag = block.ordered === true ? 'ol' : 'ul'
    return <ListTag className={`manual-list${block.ordered === true ? ' manual-ordered-list' : ''}`}>{block.items.map((item, index) => <li key={index}>{parseInlineMd(item)}</li>)}</ListTag>
  }
  if (kind === 'callout') {
    const text = blockText(block)
    if (!text.trim()) return <EditorialFallback block={block} />
    return <p className="manual-source">{parseInlineMd(text)}</p>
  }
  return <EditorialFallback block={block} />
}
