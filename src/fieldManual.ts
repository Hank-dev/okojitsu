export type ManualMode = 'theory' | 'coaching'

export type ManualBlock = {
  type: string
  src?: string
  alt?: string
  level?: string
  text?: string
  items?: string[]
  quote?: string
  source?: string
  [key: string]: unknown
}

export type ManualArticle = {
  id: string
  title: string
  emoji?: string
  blocks: ManualBlock[]
}

export type ManualSection = {
  id: ManualMode
  title: string
  articles: ManualArticle[]
}

export const ARTICLE_ID_ALIASES: Record<string, string> = {
  'enter-real-game': 'intro',
  'cla-theory': 'ecological-approach',
  'what-is-bjj': 'invariants',
  'beginner-guide': 'session-structure',
  'beginners-advanced': 'scaling',
  'iterative-practice': 'coaching-cues',
}

export function resolveArticleId(articles: readonly ManualArticle[], requestedId?: string): string {
  if (requestedId) {
    const canonical = ARTICLE_ID_ALIASES[requestedId] ?? requestedId
    if (articles.some(article => article.id === canonical)) return canonical
  }
  return articles[0]?.id ?? ''
}

export type PresentationKind =
  | 'image'
  | 'heading'
  | 'table'
  | 'paragraph'
  | 'list'
  | 'quote'
  | 'callout'
  | 'step'
  | 'fallback'

export type PresentedBlock = {
  kind: PresentationKind
  block: ManualBlock
  stepNumber?: number
  title?: string
}

const quotedParagraph = /^"[\s\S]+"$/
const stepHeading = /^Step\s+(\d+):\s+(.+)$/i
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readableString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text ? text : null
}

function blockTextValue(block: ManualBlock): string | null {
  return readableString(block.text) ?? readableString(block.quote)
}

export function getRenderableBlocks(article: ManualArticle): ManualBlock[] {
  const blocks = Array.isArray(article?.blocks) ? article.blocks : []
  const firstTitle = blocks.findIndex(block => isRecord(block) && block.type === 'heading' && block.level === '1')
  if (firstTitle < 0) return blocks
  return blocks.filter((_, index) => index !== firstTitle)
}

export function presentBlock(block: ManualBlock, mode: ManualMode): PresentedBlock {
  if (!isRecord(block)) return { kind: 'fallback', block: block as ManualBlock }

  const type = typeof block.type === 'string' ? block.type.toLowerCase() : ''
  const text = readableString(block.text)

  if (type === 'heading') {
    if (!text) return { kind: 'fallback', block }
    const match = stepHeading.exec(text)
    if (match) return { kind: 'step', block, stepNumber: Number(match[1]), title: match[2] }
    return { kind: 'heading', block }
  }

  if (type === 'table') {
    const headers = Array.isArray(block.headers) ? block.headers : []
    const rows = Array.isArray(block.rows) ? block.rows : []
    const hasHeaders = headers.length > 1 && headers.every(cell => typeof cell === 'string' && cell.trim())
    const hasRows = rows.length > 0 && rows.every(row => Array.isArray(row) && row.length === headers.length && row.every(cell => typeof cell === 'string'))
    return hasHeaders && hasRows ? { kind: 'table', block } : { kind: 'fallback', block }
  }

  if (type === 'quote') {
    return blockTextValue(block) ? { kind: 'quote', block } : { kind: 'fallback', block }
  }

  if (type === 'paragraph') {
    if (!text) return { kind: 'fallback', block }
    if (mode === 'theory' && quotedParagraph.test(text)) return { kind: 'quote', block }
    return { kind: 'paragraph', block }
  }

  if (type === 'image') {
    return readableString(block.src) ? { kind: 'image', block } : { kind: 'fallback', block }
  }

  if (type === 'list') {
    const items = block.items
    const validItems = Array.isArray(items) && items.length > 0 && items.every(item => readableString(item) !== null)
    if (!validItems) return { kind: 'fallback', block }
    return { kind: 'list', block }
  }

  if (type === 'callout') {
    return text ? { kind: 'callout', block } : { kind: 'fallback', block }
  }

  return { kind: 'fallback', block }
}

export function presentBlocks(blocks: ManualBlock[], mode: ManualMode): PresentedBlock[] {
  return (Array.isArray(blocks) ? blocks : []).map(block => presentBlock(block, mode))
}

function primitiveEditorialText(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() ? value : null
  if (typeof value === 'number') return String(value)
  if (typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  return null
}

function safeSerializeEditorialValue(value: unknown, seen = new WeakSet<object>()): string | null {
  const primitive = primitiveEditorialText(value)
  if (primitive !== null) return primitive
  if (value === null || value === undefined) return null

  if (Array.isArray(value)) {
    if (!value.length || seen.has(value)) return null
    seen.add(value)
    const parts = value
      .map(item => safeSerializeEditorialValue(item, seen))
      .filter((item): item is string => item !== null)
    seen.delete(value)
    return parts.length ? `[${parts.join(', ')}]` : null
  }

  if (typeof value === 'object') {
    if (seen.has(value)) return null
    seen.add(value)
    const parts = Object.entries(value)
      .filter(([key]) => key !== 'type')
      .map(([key, item]) => {
        const rendered = safeSerializeEditorialValue(item, seen)
        return rendered === null ? null : `${key}: ${rendered}`
      })
      .filter((item): item is string => item !== null)
    seen.delete(value)
    return parts.length ? `{ ${parts.join(', ')} }` : null
  }

  return null
}

function editorialLines(value: unknown, seen = new WeakSet<object>()): string[] {
  const primitive = primitiveEditorialText(value)
  if (primitive !== null) return [primitive]
  if (Array.isArray(value)) {
    if (seen.has(value)) return []
    seen.add(value)
    const lines = value.flatMap(item => editorialLines(item, seen))
    seen.delete(value)
    return lines
  }
  const serialized = safeSerializeEditorialValue(value, seen)
  return serialized === null ? [] : [serialized]
}

function editorialTableLines(headers: unknown, rows: unknown): string[] {
  const lines: string[] = []
  const headerCells = Array.isArray(headers) ? headers.flatMap(item => editorialLines(item)) : editorialLines(headers)
  if (headerCells.length) lines.push(headerCells.join(' | '))

  if (Array.isArray(rows)) {
    rows.forEach(row => {
      const cells = Array.isArray(row) ? row.flatMap(item => editorialLines(item)) : editorialLines(row)
      if (cells.length) lines.push(cells.join(' | '))
    })
  } else {
    const row = editorialLines(rows)
    if (row.length) lines.push(...row)
  }
  return lines
}

/** Preserve unknown block payloads as readable editorial text instead of dropping them. */
export function getEditorialFallbackText(block: ManualBlock): string[] {
  if (!isRecord(block)) return editorialLines(block)

  const text = editorialLines(block.text)
  if (text.length) return text

  const quote = editorialLines(block.quote)
  if (quote.length) return quote

  const items = editorialLines(block.items)
  if (items.length) return items

  const table = editorialTableLines(block.headers, block.rows)
  if (table.length) return table

  return Object.entries(block)
    .filter(([key]) => key !== 'type')
    .flatMap(([key, value]) => editorialLines(value).map(line => `${key}: ${line}`))
}

export function toSectionId(text: string) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function manualSectionId(text: string, blockIndex: number) {
  return `${toSectionId(text) || 'section'}-${blockIndex}`
}

export type ManualTocItem = {
  id: string
  title: string
  level: 2 | 3
  stepNumber?: number
}

export function extractArticleToc(blocks: readonly PresentedBlock[]): ManualTocItem[] {
  const items: ManualTocItem[] = []
  blocks.forEach((presented, index) => {
    const { block, kind } = presented
    if (kind === 'step' && typeof presented.title === 'string' && presented.title.trim() && typeof presented.stepNumber === 'number') {
      items.push({
        id: manualSectionId(presented.title, index),
        title: presented.title.trim(),
        level: 2,
        stepNumber: presented.stepNumber,
      })
      return
    }
    if (kind === 'heading' && block.type === 'heading' && typeof block.text === 'string' && block.text.trim()) {
      const title = block.text.trim()
      items.push({
        id: manualSectionId(title, index),
        title,
        level: block.level === '2' ? 2 : 3,
      })
      return
    }
  })
  return items
}

export function getArticleNavigation(articles: ManualArticle[], activeId: string) {
  const foundIndex = articles.findIndex(article => article.id === activeId)
  const index = foundIndex < 0 ? 0 : foundIndex
  return {
    previous: articles[index - 1] ?? null,
    next: articles[index + 1] ?? null,
    index,
    total: articles.length,
  }
}
