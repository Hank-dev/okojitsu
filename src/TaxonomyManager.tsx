import { useEffect, useMemo, useState } from 'react'
import type { CategoryMetaMap, Game } from './types'
import { bulkUpdateSharedGames, createSharedCategory, deleteSharedCategory } from './api'
import { categoryKey as taxonomyKey } from './sharedGameDrafts'
import { gameHasSubcategory, getGameSubcategories, getManualGameSubcategories, isTaxonomySubcategory } from './gameSubcategories'
import { gameMatchesSearch } from './library'

export default function TaxonomyManager({ games, categoryMeta, onClose, onChanged }: { games: Game[]; categoryMeta: CategoryMetaMap; onClose: () => void; onChanged: () => Promise<void> }) {
  const categories = useMemo(() => Object.entries(categoryMeta).sort((a, b) => a[1].label.localeCompare(b[1].label)), [categoryMeta])
  const [categoryKey, setCategoryKey] = useState(categories[0]?.[0] ?? '')
  const [subcategory, setSubcategory] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [gameScope, setGameScope] = useState<'selected' | 'all'>('selected')
  const [newCategoryName, setNewCategoryName] = useState('')
  const [newCategoryEmoji, setNewCategoryEmoji] = useState('')
  const [newSubcategory, setNewSubcategory] = useState('')
  const [moveTarget, setMoveTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const selectedCategory = categoryMeta[categoryKey]
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])
  const categoryGames = useMemo(() => games.filter(game => game.category === categoryKey), [games, categoryKey])
  const subcategories = useMemo(() => Array.from(new Set([...(selectedCategory?.subcategories ?? []), ...categoryGames.flatMap(getGameSubcategories)])).filter(isTaxonomySubcategory).sort((a, b) => a.localeCompare(b)), [selectedCategory, categoryGames])
  const gamesInSelectedScope = useMemo(() => categoryGames.filter(game => !subcategory || gameHasSubcategory(game, subcategory)), [categoryGames, subcategory])
  const visibleGames = useMemo(() => {
    const matchesQuery = (game: Game) => gameMatchesSearch(game, query)
    if (gameScope === 'selected') return gamesInSelectedScope.filter(matchesQuery)
    const selectedScopeIds = new Set(gamesInSelectedScope.map(game => game.id))
    return games.filter(matchesQuery).sort((a, b) => Number(selectedScopeIds.has(b.id)) - Number(selectedScopeIds.has(a.id)) || a.title.localeCompare(b.title))
  }, [games, gameScope, gamesInSelectedScope, query])

  useEffect(() => {
    if (!categoryMeta[categoryKey]) setCategoryKey(categories[0]?.[0] ?? '')
  }, [categories, categoryKey, categoryMeta])
  useEffect(() => {
    setSubcategory('')
    setMoveTarget(categories.find(([key]) => key !== categoryKey)?.[0] ?? '')
    // Category metadata refreshes in the background; only a deliberate category
    // change should reset the selected subcategory.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryKey])

  const run = async (work: () => Promise<void>, success: string) => {
    setBusy(true); setMessage('')
    try { await work(); await onChanged(); setMessage(success) }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to update the game library.') }
    finally { setBusy(false) }
  }
  const saveSubcategories = (values: string[]) => selectedCategory
    ? createSharedCategory(categoryKey, { ...selectedCategory, subcategories: values })
    : Promise.resolve(undefined)
  const updateSelected = (transform: (game: Game) => Game, success: string) => {
    const updates = games.filter(game => selected.has(game.id)).map(transform)
    if (updates.length) void run(() => bulkUpdateSharedGames(updates).then(() => undefined), success)
  }
  const toggleVisible = () => {
    const clear = visibleGames.length > 0 && visibleGames.every(game => selected.has(game.id))
    setSelectedIds(current => clear ? current.filter(id => !visibleGames.some(game => game.id === id)) : Array.from(new Set([...current, ...visibleGames.map(game => game.id)])))
  }
  const createCategory = () => {
    const key = taxonomyKey(newCategoryName)
    if (!key || !newCategoryEmoji.trim()) { setMessage('Add a category name and emoji.'); return }
    if (categoryMeta[key]) { setMessage('A category with that name already exists.'); return }
    void run(async () => {
      await createSharedCategory(key, { label: newCategoryName.trim(), emoji: newCategoryEmoji.trim(), color: '#00ff88', description: `${newCategoryName.trim()} games`, subcategories: [] })
      setCategoryKey(key); setNewCategoryName(''); setNewCategoryEmoji('')
    }, 'Category created.')
  }
  const createSubcategory = () => {
    const value = newSubcategory.trim()
    if (!value || !selectedCategory) return
    if (subcategories.some(existing => existing.toLowerCase() === value.toLowerCase())) { setMessage('That subcategory already exists.'); return }
    void run(async () => { await saveSubcategories([...subcategories, value]); setNewSubcategory(''); setSubcategory(value) }, 'Subcategory created.')
  }
  const removeSubcategory = () => {
    if (!subcategory || !window.confirm(`Delete “${subcategory}” and remove it from every game?`)) return
    const affected = categoryGames.filter(game => gameHasSubcategory(game, subcategory)).map(game => ({ ...game, subcategory: '', subcategories: getManualGameSubcategories(game).filter(value => value !== subcategory) }))
    void run(async () => { if (affected.length) await bulkUpdateSharedGames(affected); await saveSubcategories(subcategories.filter(value => value !== subcategory)); setSubcategory('') }, 'Subcategory deleted.')
  }
  const removeCategory = () => {
    if (!selectedCategory || categoryGames.length || !window.confirm(`Delete the empty category “${selectedCategory.label}”?`)) return
    void run(() => deleteSharedCategory(categoryKey), 'Category deleted.')
  }

  return <div className="modal-overlay taxonomy-overlay" onPointerDown={event => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <section className="taxonomy-manager" role="dialog" aria-modal="true" aria-labelledby="taxonomy-title">
      <header className="taxonomy-header"><div><span className="atlas-eyebrow">Library organization</span><h2 id="taxonomy-title">Categories &amp; subcategories</h2></div><button type="button" className="detail-close-btn" onClick={onClose} disabled={busy}>Close</button></header>
      <div className="taxonomy-layout">
        <aside className="taxonomy-categories"><h3>Categories</h3><div className="taxonomy-category-list">{categories.map(([key, meta]) => <button key={key} type="button" aria-pressed={categoryKey === key} onClick={() => setCategoryKey(key)}><span>{meta.emoji}</span><strong>{meta.label}</strong><b>{games.filter(game => game.category === key).length}</b></button>)}</div>
          <div className="taxonomy-create"><h4>New category</h4><div className="taxonomy-inline-fields"><input aria-label="Category emoji" value={newCategoryEmoji} onChange={event => setNewCategoryEmoji(event.target.value)} placeholder="Emoji" /><input aria-label="Category name" value={newCategoryName} onChange={event => setNewCategoryName(event.target.value)} placeholder="Category name" /></div><button type="button" onClick={createCategory} disabled={busy}>Create category</button></div>
          <button type="button" className="taxonomy-danger" onClick={removeCategory} disabled={busy || categoryGames.length > 0}>Delete category</button>{categoryGames.length > 0 && <small>Move all {categoryGames.length} games out before deleting.</small>}
        </aside>
        <div className="taxonomy-workspace">
          <div className="taxonomy-subcategories"><div><h3>{selectedCategory?.emoji} {selectedCategory?.label}</h3><p>Choose a subcategory, or work with the whole category.</p></div><div className="taxonomy-subcategory-list"><button type="button" aria-pressed={!subcategory} onClick={() => setSubcategory('')}>Whole category</button>{subcategories.map(value => <button key={value} type="button" aria-pressed={subcategory === value} onClick={() => setSubcategory(value)}>{value} <b>{categoryGames.filter(game => gameHasSubcategory(game, value)).length}</b></button>)}</div><div className="taxonomy-add-subcategory"><input value={newSubcategory} onChange={event => setNewSubcategory(event.target.value)} placeholder="New subcategory" /><button type="button" onClick={createSubcategory} disabled={busy || !newSubcategory.trim()}>Add</button>{subcategory && <button type="button" className="taxonomy-danger" onClick={removeSubcategory} disabled={busy}>Delete “{subcategory}”</button>}</div></div>
          <div className="taxonomy-game-tools"><label><span>Find games</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search the library" /></label><div className="taxonomy-scope-switch" role="group" aria-label="Games to show"><button type="button" aria-pressed={gameScope === 'selected'} onClick={() => setGameScope('selected')}>Selected category{subcategory ? ' + subcategory' : ''}</button><button type="button" aria-pressed={gameScope === 'all'} onClick={() => setGameScope('all')}>All games</button></div><button type="button" onClick={toggleVisible}>{visibleGames.length > 0 && visibleGames.every(game => selected.has(game.id)) ? 'Clear shown' : 'Select all shown'}</button><span>{selected.size} selected</span></div>
          <div className="taxonomy-game-list">{visibleGames.map(game => <label key={game.id} className={selected.has(game.id) ? 'is-selected' : ''}><input type="checkbox" checked={selected.has(game.id)} onChange={() => setSelectedIds(current => selected.has(game.id) ? current.filter(id => id !== game.id) : [...current, game.id])} /><span><strong>{game.title}</strong><small>{categoryMeta[game.category]?.label ?? game.category}{getGameSubcategories(game).length ? ` · ${getGameSubcategories(game).join(', ')}` : ''}</small></span></label>)}</div>
          <footer className="taxonomy-actions">{subcategory ? <><button type="button" className="btn btn-primary" disabled={busy || !selected.size} onClick={() => updateSelected(game => ({ ...game, category: categoryKey, subcategory: '', subcategories: Array.from(new Set([...(game.category === categoryKey ? getManualGameSubcategories(game) : []), subcategory])) }), `Added ${selected.size} games to ${subcategory}.`)}>Add to “{subcategory}”</button><button type="button" className="btn btn-secondary" disabled={busy || !selected.size} onClick={() => updateSelected(game => game.category !== categoryKey ? game : ({ ...game, subcategory: '', subcategories: getManualGameSubcategories(game).filter(value => value !== subcategory) }), `Removed ${subcategory} from selected games.`)}>Remove “{subcategory}”</button></> : <><button type="button" className="btn btn-primary" disabled={busy || !selected.size} onClick={() => updateSelected(game => ({ ...game, category: categoryKey, subcategory: '', subcategories: game.category === categoryKey ? getManualGameSubcategories(game) : [] }), `Moved ${selected.size} games to ${selectedCategory?.label}.`)}>Move to {selectedCategory?.label}</button><select value={moveTarget} onChange={event => setMoveTarget(event.target.value)} aria-label="Destination category">{categories.filter(([key]) => key !== categoryKey).map(([key, meta]) => <option key={key} value={key}>Move out to {meta.label}</option>)}</select><button type="button" className="btn btn-secondary" disabled={busy || !selected.size || !moveTarget} onClick={() => updateSelected(game => game.category !== categoryKey ? game : ({ ...game, category: moveTarget, subcategory: '', subcategories: [] }), `Moved selected games out of ${selectedCategory?.label}.`)}>Move out</button></>}{message && <p role="status">{message}</p>}</footer>
        </div>
      </div>
    </section>
  </div>
}
