import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  getArticleNavigation,
  getEditorialFallbackText,
  getRenderableBlocks,
  manualSectionId,
  presentBlocks,
  resolveArticleId,
  type ManualArticle,
  type ManualBlock,
  type ManualMode,
  type ManualSection,
  type PresentedBlock,
} from './fieldManual'

type Props = {
  articles?: ManualArticle[]
  sections?: ManualSection[]
  mode?: ManualMode
  initialArticleId?: string
  onSelectArticle?: (articleId: string) => void
  onNavigatePath?: (pathname: string) => void
}

export default function FieldManualPage({
  articles,
  sections,
  mode = 'theory',
  initialArticleId,
  onSelectArticle,
  onNavigatePath,
}: Props) {
  const normalizedSections = useMemo<ManualSection[]>(
    () => (sections && sections.length ? sections : [{ id: mode, title: mode === 'coaching' ? 'Coaching' : 'Theory', articles: articles ?? [] }]),
    [articles, mode, sections],
  )
  const allArticles = useMemo(
    () => normalizedSections.flatMap(section => section.articles),
    [normalizedSections],
  )
  const modeByArticleId = useMemo(() => {
    const map = new Map<string, ManualMode>()
    for (const section of normalizedSections) {
      for (const article of section.articles) map.set(article.id, section.id)
    }
    return map
  }, [normalizedSections])

  const [activeId, setActiveId] = useState(() => resolveArticleId(allArticles, initialArticleId))
  useEffect(() => {
    const target = resolveArticleId(allArticles, initialArticleId)
    setActiveId(current => current === target ? current : target)
  }, [allArticles, initialArticleId])

  const active = allArticles.find(article => article.id === activeId) ?? allArticles[0]
  const activeMode = active ? (modeByArticleId.get(active.id) ?? mode) : mode
  const navigation = getArticleNavigation(allArticles, activeId)
  const blocks = useMemo(
    () => active ? presentBlocks(getRenderableBlocks(active), activeMode) : [],
    [active, activeMode],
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
    const resolved = resolveArticleId(allArticles, id)
    setActiveId(resolved)
    onSelectArticle?.(resolved)
    window.scrollTo({ top: 0 })
  }

  const handleLinkClick = (href: string): boolean => {
    const guideMatch = /^\/(?:guide|theory|coaching)\/([^/?#]+)/.exec(href)
    if (guideMatch) {
      selectArticle(decodeURIComponent(guideMatch[1]))
      return true
    }
    if (href.startsWith('/') && onNavigatePath) {
      onNavigatePath(href)
      return true
    }
    return false
  }

  const grouped = normalizedSections.length > 1

  return (
    <div className="field-manual" id="field-manual-top">
      <div className="field-manual-mobile">
        <select aria-label="Choose article" value={active.id} onChange={event => selectArticle(event.target.value)}>
          {grouped
            ? normalizedSections.map(section => (
                <optgroup key={section.id} label={section.title}>
                  {section.articles.map(article => <option key={article.id} value={article.id}>{article.title}</option>)}
                </optgroup>
              ))
            : allArticles.map(article => <option key={article.id} value={article.id}>{article.title}</option>)}
        </select>
      </div>

      <aside className="field-manual-rail" aria-label={grouped ? 'Guide articles' : `${mode === 'coaching' ? 'Coaching' : 'Theory'} articles`}>
        {grouped
          ? normalizedSections.map(section => (
              <div key={section.id} className="field-manual-group">
                <p className="field-manual-group-title">{section.title}</p>
                {section.articles.map(article => (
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
              </div>
            ))
          : allArticles.map(article => (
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
          {blocks.map((presented, index) => (
            <ManualBlockView
              key={`${active.id}-${index}`}
              presented={presented}
              articleTitle={active.title}
              blockIndex={index}
              onInternalLink={handleLinkClick}
            />
          ))}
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
function parseInlineMd(rawText: string, onInternalLink?: (href: string) => boolean): ReactNode[] {
  const text = smartQuotes(rawText)
  const nodes: ReactNode[] = []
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
      const linkMatch = /\[([^\]]+)\]\(([^)]+)\)/.exec(m)
      if (linkMatch) {
        const [, label, href] = linkMatch
        const isInternal = href.startsWith('/')
        nodes.push(
          isInternal ? (
            <a
              key={key++}
              href={href}
              className="manual-inline-link"
              onClick={event => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
                if (onInternalLink?.(href)) event.preventDefault()
              }}
            >
              {label}
            </a>
          ) : (
            <a key={key++} href={href} target="_blank" rel="noopener noreferrer" className="manual-inline-link">
              {label}
            </a>
          ),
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

function EditorialFallback({ block, onInternalLink }: { block: ManualBlock; onInternalLink?: (href: string) => boolean }) {
  const fallbackText = getEditorialFallbackText(block)
  const lines = fallbackText.length ? fallbackText : ['Content unavailable.']
  return (
    <div className="manual-fallback">
      {lines.map((line, index) => <p className="manual-paragraph" key={index}>{parseInlineMd(line, onInternalLink)}</p>)}
    </div>
  )
}

function TableBlock({ block, onInternalLink }: { block: ManualBlock; onInternalLink?: (href: string) => boolean }) {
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
                ? <th key={`${rowIndex}-${cellIndex}`} scope="row">{parseInlineMd(cell, onInternalLink)}</th>
                : <td key={`${rowIndex}-${cellIndex}`}>{parseInlineMd(cell, onInternalLink)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ManualBlockView({
  presented,
  articleTitle,
  blockIndex,
  onInternalLink,
}: {
  presented: PresentedBlock
  articleTitle: string
  blockIndex: number
  onInternalLink?: (href: string) => boolean
}) {
  const { block, kind } = presented
  if (kind === 'image') {
    const src = typeof block.src === 'string' && block.src.trim() ? block.src : null
    if (!src) return <EditorialFallback block={block} onInternalLink={onInternalLink} />
    const alt = typeof block.alt === 'string' && block.alt.trim() ? block.alt : articleTitle
    const isPortrait = (block.height ?? 0) > (block.width ?? 0)
    const figureClass = `manual-image${isPortrait ? ' is-portrait' : ''}${block.blend ? ' is-blend' : ''}`
    return (
      <figure className={figureClass}>
        <picture>
          {/\.(?:jpg|png)$/.test(src) && <source srcSet={src.replace(/\.(?:jpg|png)$/, '.webp')} type="image/webp" />}
          <img src={src} width={block.width} height={block.height} alt={alt} decoding="async" />
        </picture>
        {block.caption && <figcaption>{block.caption}</figcaption>}
      </figure>
    )
  }
  if (kind === 'step' || kind === 'heading') {
    const title = (kind === 'step' ? presented.title : blockText(block))?.trim()
    if (!title) return <EditorialFallback block={block} onInternalLink={onInternalLink} />
    const id = manualSectionId(title, blockIndex)
    const label = smartQuotes(kind === 'step' ? `${presented.stepNumber}. ${title}` : title)
    return kind === 'step' || block.level === '2'
      ? <h2 className="manual-section-heading" id={id}>{label}</h2>
      : <h3 className="manual-subheading" id={id}>{label}</h3>
  }
  if (kind === 'table') return <TableBlock block={block} onInternalLink={onInternalLink} />
  if (kind === 'quote') {
    const text = (typeof block.quote === 'string' ? block.quote : blockText(block)).trim().replace(/^["“]|["”]$/g, '')
    if (!text) return <EditorialFallback block={block} onInternalLink={onInternalLink} />
    const source = typeof block.source === 'string' && block.source.trim() ? block.source : null
    return <blockquote className="manual-quote"><p>“{parseInlineMd(text, onInternalLink)}”</p>{source && <cite>{source}</cite>}</blockquote>
  }
  if (kind === 'paragraph') return <p className="manual-paragraph">{parseInlineMd(blockText(block), onInternalLink)}</p>
  if (kind === 'list') {
    if (!Array.isArray(block.items) || !block.items.length || !block.items.every(item => typeof item === 'string')) return <EditorialFallback block={block} onInternalLink={onInternalLink} />
    const ListTag = block.ordered === true ? 'ol' : 'ul'
    return <ListTag className={`manual-list${block.ordered === true ? ' manual-ordered-list' : ''}`}>{block.items.map((item, index) => <li key={index}>{parseInlineMd(item, onInternalLink)}</li>)}</ListTag>
  }
  if (kind === 'callout') {
    const text = blockText(block)
    if (!text.trim()) return <EditorialFallback block={block} onInternalLink={onInternalLink} />
    return <p className="manual-source">{parseInlineMd(text, onInternalLink)}</p>
  }
  return <EditorialFallback block={block} onInternalLink={onInternalLink} />
}
