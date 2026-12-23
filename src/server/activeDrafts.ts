/** Prune only the revision we inspected. A concurrent edit belongs in the list. */
export async function activeDrafts<Draft extends { id: string; revision: number; updatedAt: string; isPublishing: boolean }>(
  drafts: (Draft | null)[],
  isEmpty: (draft: Draft) => boolean,
  store: { deleteIfRevision(id: string, revision: number): Promise<boolean>; get(id: string): Promise<Draft | null> },
) {
  const cutoff = Date.now() - 15 * 60 * 1000
  const active: Draft[] = []
  for (let draft of drafts) {
    if (!draft) continue
    if (!draft.isPublishing && Date.parse(draft.updatedAt) <= cutoff && isEmpty(draft)) {
      if (await store.deleteIfRevision(draft.id, draft.revision)) continue
      draft = await store.get(draft.id)
    }
    if (draft) active.push(draft)
  }
  return active
}
