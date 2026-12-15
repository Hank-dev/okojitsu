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
  variant?: string
  [key: string]: unknown
}

export type ManualArticle = {
  id: string
  title: string
  emoji?: string
  blocks: ManualBlock[]
}

export type PresentationKind =
  | 'image'
  | 'heading'
  | 'table'
  | 'paragraph'
  | 'list'
  | 'field-note'
  | 'principle'
  | 'callout'
  | 'constraint'
  | 'win-condition'
  | 'checklist'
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
const checklistHeading = /^Quick Reference:\s+.*Checklist\b/i
const checklistLead = /^Before running any game, confirm:\s*$/i
const checklistItem = /^(?:I know the invariant\b|The game exposes\b|There is a clear win condition\b|The game is live and resisted\b|The starting position\b|I can progress this game\b|I'm not explaining\b)/i

export type PresentationContext = {
  section?: 'checklist' | 'win-condition' | 'constraint'
}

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

function explicitVariant(block: ManualBlock): PresentationKind | null {
  if (typeof block.variant !== 'string') return null
  const variant = block.variant.trim().toLowerCase()
  if (variant === 'constraint') return 'constraint'
  if (variant === 'win-condition' || variant === 'win condition') return 'win-condition'
  if (variant === 'checklist' || variant === 'checklist-item') return 'checklist'
  if (variant === 'principle') return 'principle'
  return null
}

function classifyCoachingParagraph(text: string, context: PresentationContext): PresentationKind | null {
  if (context.section === 'checklist' || checklistLead.test(text) || checklistItem.test(text)) return 'checklist'
  return null
}

export function getRenderableBlocks(article: ManualArticle): ManualBlock[] {
  const blocks = Array.isArray(article?.blocks) ? article.blocks : []
  const firstTitle = blocks.findIndex(block => isRecord(block) && block.type === 'heading' && block.level === '1')
  if (firstTitle < 0) return blocks
  return blocks.filter((_, index) => index !== firstTitle)
}

export function presentBlock(block: ManualBlock, mode: ManualMode, context: PresentationContext = {}): PresentedBlock {
  if (!isRecord(block)) return { kind: 'fallback', block: block as ManualBlock }

  const type = typeof block.type === 'string' ? block.type.toLowerCase() : ''
  const variant = explicitVariant(block)
  const text = readableString(block.text)

  if (type === 'heading') {
    if (!text) return { kind: 'fallback', block }
    const match = stepHeading.exec(text)
    if (match) return { kind: 'step', block, stepNumber: Number(match[1]), title: match[2] }
    if (checklistHeading.test(text)) return { kind: 'checklist', block, title: text }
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
    return blockTextValue(block) ? { kind: 'field-note', block } : { kind: 'fallback', block }
  }

  if (type === 'paragraph') {
    if (!text) return { kind: 'fallback', block }
    if (mode === 'theory' && quotedParagraph.test(text)) return { kind: 'field-note', block }
    if (variant) return { kind: variant, block }
    if (mode === 'coaching') {
      const coachingKind = classifyCoachingParagraph(text, context)
      if (coachingKind) return { kind: coachingKind, block }
    }
    return { kind: 'paragraph', block }
  }

  if (type === 'image') {
    return readableString(block.src) ? { kind: 'image', block } : { kind: 'fallback', block }
  }

  if (type === 'list' || type === 'checklist') {
    const items = block.items
    const validItems = Array.isArray(items) && items.length > 0 && items.every(item => readableString(item) !== null)
    if (!validItems) return { kind: 'fallback', block }
    return { kind: type === 'checklist' || context.section === 'checklist' ? 'checklist' : 'list', block }
  }

  if (type === 'callout') {
    return text ? { kind: 'callout', block } : { kind: 'fallback', block }
  }

  if (type === 'constraint' || type === 'win-condition' || type === 'win_condition' || type === 'checklist-item') {
    if (!text) return { kind: 'fallback', block }
    return { kind: type === 'constraint' ? 'constraint' : type === 'checklist-item' ? 'checklist' : 'win-condition', block }
  }

  return { kind: 'fallback', block }
}

/** Present a sequence while carrying narrow local context for semantic sections. */
export function presentBlocks(blocks: ManualBlock[], mode: ManualMode): PresentedBlock[] {
  let section: PresentationContext['section']
  return (Array.isArray(blocks) ? blocks : []).map(block => {
    const presented = presentBlock(block, mode, { section })
    const isHeading = isRecord(block) && block.type === 'heading'
    if (presented.kind === 'checklist' && isHeading) {
      section = 'checklist'
    } else if (isHeading) {
      section = undefined
    }
    return presented
  })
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

export type ManualSearchMatch = {
  articleId: string
  articleTitle: string
  sectionId?: string
  sectionTitle?: string
  snippet: string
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
    if (kind === 'checklist' && block.type === 'heading' && typeof block.text === 'string' && block.text.trim()) {
      const title = block.text.trim()
      items.push({
        id: manualSectionId(title, index),
        title,
        level: 2,
      })
    }
  })
  return items
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeManualSearchText(value: string): string {
  return value.toLowerCase().replace(/[-–—]/g, ' ')
}

function searchableBlockText(presented: PresentedBlock): string {
  const { block } = presented
  if (!isRecord(block)) return ''
  const parts: string[] = []
  if (typeof block.text === 'string') parts.push(block.text)
  if (typeof block.quote === 'string') parts.push(block.quote)
  if (typeof block.source === 'string') parts.push(block.source)
  if (Array.isArray(block.items)) {
    for (const item of block.items) if (typeof item === 'string') parts.push(item)
  }
  if (Array.isArray(block.headers)) {
    for (const cell of block.headers) if (typeof cell === 'string') parts.push(cell)
  }
  if (Array.isArray(block.rows)) {
    for (const row of block.rows) {
      if (Array.isArray(row)) {
        for (const cell of row) if (typeof cell === 'string') parts.push(cell)
      }
    }
  }
  return stripInlineMarkdown(parts.join(' '))
}

function makeSnippet(text: string, firstToken: string, maxLength = 150): string {
  if (text.length <= maxLength) return text
  const lower = normalizeManualSearchText(text)
  const hitIndex = lower.indexOf(firstToken)
  if (hitIndex < 0) return `${text.slice(0, maxLength - 1).trimEnd()}…`
  const start = Math.max(0, hitIndex - 42)
  const end = Math.min(text.length, start + maxLength)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  return `${prefix}${text.slice(start, end).trim()}${suffix}`
}

export function searchManualArticles(
  articles: readonly ManualArticle[],
  mode: ManualMode,
  query: string,
): ManualSearchMatch[] {
  const tokens = normalizeManualSearchText(query).trim().split(/\s+/).filter(Boolean)
  if (!tokens.length) return []

  const results: ManualSearchMatch[] = []
  for (const article of articles) {
    const blocks = presentBlocks(getRenderableBlocks(article), mode)
    const normalizedTitle = normalizeManualSearchText(article.title)
    let currentSection: { id: string; title: string } | undefined
    const seenSections = new Set<string>()
    let matchedInArticle = 0

    blocks.forEach((presented, index) => {
      const { block, kind } = presented
      if (kind === 'step' && typeof presented.title === 'string' && presented.title.trim()) {
        currentSection = { id: manualSectionId(presented.title, index), title: presented.title.trim() }
      } else if ((kind === 'heading' || kind === 'checklist') && block.type === 'heading' && typeof block.text === 'string' && block.text.trim()) {
        currentSection = { id: manualSectionId(block.text.trim(), index), title: block.text.trim() }
      }

      const rawText = searchableBlockText(presented)
      if (!rawText) return
      const combined = `${normalizedTitle} ${currentSection ? normalizeManualSearchText(currentSection.title) : ''} ${normalizeManualSearchText(rawText)}`
      if (!tokens.every(token => combined.includes(token))) return

      const sectionKey = currentSection?.id ?? '__top__'
      if (seenSections.has(sectionKey) || matchedInArticle >= 3) return
      seenSections.add(sectionKey)
      matchedInArticle += 1

      results.push({
        articleId: article.id,
        articleTitle: article.title,
        sectionId: currentSection?.id,
        sectionTitle: currentSection?.title,
        snippet: makeSnippet(rawText, tokens[0]),
      })
    })

    if (matchedInArticle === 0 && tokens.every(token => normalizedTitle.includes(token))) {
      results.push({
        articleId: article.id,
        articleTitle: article.title,
        snippet: article.title,
      })
    }
  }
  return results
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
