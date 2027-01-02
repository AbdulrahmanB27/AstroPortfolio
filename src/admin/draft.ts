import { DRAFT_KEY } from '../content/load'
import { normalizePortfolio, serializePortfolio, type Portfolio } from '../content/schema'

/** What the owner is editing. `base` is the fingerprint of the published content it was started from. */
export type Draft = { savedAt: string; data: Portfolio; base?: string }

const listFields = new Set(['about', 'goals', 'interests', 'details', 'highlights', 'items', 'description', 'tags', 'palette'])

function canRestoreDraft(value: unknown, normalized: unknown, field = ''): boolean {
  if (value === normalized) return true
  if (field === 'type' || field === 'kind' || field === 'schemaVersion') return false
  if (Array.isArray(normalized)) {
    if (!Array.isArray(value)) return false
    // Keep blank list rows and in-progress text even though the export trims them.
    if (listFields.has(field)) return value.every((item) => typeof item === 'string')
    return value.length === normalized.length && value.every((item, index) => canRestoreDraft(item, normalized[index]))
  }
  if (typeof normalized === 'number') return typeof value === 'number' && Number.isFinite(value)
  if (normalized === null) return false
  if (typeof normalized !== 'object') return typeof value === typeof normalized
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const entries = Object.entries(normalized)
  const raw = value as Record<string, unknown>
  return Object.keys(raw).length === entries.length
    && entries.every(([key, item]) => Object.hasOwn(raw, key) && canRestoreDraft(raw[key], item, key))
}

export const sameContent = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** A short hash of the published content: enough to tell that it has changed, and no more than that. */
export function fingerprint(content: Portfolio): string {
  let low = 0x811c9dc5
  let high = 0x41c6ce57
  for (const char of serializePortfolio(content)) {
    const code = char.codePointAt(0)!
    low = Math.imul(low ^ code, 0x01000193)
    high = Math.imul(high ^ code, 0x5bd1e995)
  }
  return [low, high].map((part) => (part >>> 0).toString(16).padStart(8, '0')).join('')
}

/** The saved draft, unless it says what is already published: such a draft has done its work and is removed. */
export function readDraft(published: Portfolio): { restored?: Draft; storageMessage: string } {
  try {
    const stored = localStorage.getItem(DRAFT_KEY)
    if (stored === null) return { storageMessage: '' }
    try {
      const value = JSON.parse(stored)
      if (!value || typeof value.savedAt !== 'string' || !Number.isFinite(Date.parse(value.savedAt))
          || !value.data || typeof value.data !== 'object' || Array.isArray(value.data)) {
        throw new Error('Invalid draft')
      }
      const normalized = normalizePortfolio(value.data)
      if (sameContent(normalized, published)) return { storageMessage: discardDraft() }
      const data = canRestoreDraft(value.data, normalized) ? value.data as Portfolio : normalized
      const base = typeof value.base === 'string' ? value.base : undefined
      return { restored: { savedAt: value.savedAt, data, base }, storageMessage: '' }
    } catch {
      return { storageMessage: 'The saved draft could not be read. Showing the published file.' }
    }
  } catch {
    return { storageMessage: 'Local storage is unavailable. Edits are kept in this tab until it closes.' }
  }
}

/** Both return what the owner has to be told, or nothing. */
export function saveDraft(draft: Draft): string {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    return ''
  } catch {
    return 'Local storage could not save this draft. Export a copy before closing this tab.'
  }
}

export function discardDraft(): string {
  try {
    localStorage.removeItem(DRAFT_KEY)
    return ''
  } catch {
    return 'Local storage could not remove the saved draft. The published file has been reloaded in this tab.'
  }
}

export function downloadJson(data: Portfolio, filename: string) {
  const url = URL.createObjectURL(new Blob([serializePortfolio(data)], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
