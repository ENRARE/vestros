import { DEFAULT_CIRCLE_DRAFT, type CircleDraft } from './circleValidation.ts'

export const CIRCLE_DRAFT_STORAGE_KEY = 'vestros.circle.draft.v1'

export function loadCircleDraft(storage?: Storage): CircleDraft {
  try {
    const raw = (storage ?? window.localStorage).getItem(CIRCLE_DRAFT_STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : undefined
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return { ...DEFAULT_CIRCLE_DRAFT, ...(parsed as Partial<CircleDraft>) }
    return { ...DEFAULT_CIRCLE_DRAFT }
  } catch { return { ...DEFAULT_CIRCLE_DRAFT } }
}

export function saveCircleDraft(draft: CircleDraft, storage?: Storage): void {
  try { (storage ?? window.localStorage).setItem(CIRCLE_DRAFT_STORAGE_KEY, JSON.stringify(draft)) } catch { /* private browsing */ }
}

export function clearCircleDraft(storage?: Storage): void {
  try { (storage ?? window.localStorage).removeItem(CIRCLE_DRAFT_STORAGE_KEY) } catch { /* private browsing */ }
}
