export interface SavedField {
  label: string
  value: string
  href?: string
}

export interface SavedPost {
  id: string
  fingerprint: string
  sourcePath: string
  index: number
  timestamp: number | null
  title: string | null
  description: string | null
  account: string | null
  urlText: string | null
  href?: string
  details: SavedField[]
  media: SavedField[]
}

export interface SavedCollection {
  id: string
  name: string
  timestamp: number | null
  details: SavedField[]
}

export interface Phase2Data {
  savedPosts: SavedPost[]
  savedPostSources: string[]
  collections: SavedCollection[]
  collectionSources: string[]
}

export interface SavedCategorySettings {
  categories: string[]
  assignments: Record<string, string[]>
}

export interface ImportedCategorySettings {
  settings: SavedCategorySettings
  matchedCount: number
  unmatchedCount: number
}

const settingsFormat = 'instagram-archive-viewer-category-settings'
const settingsVersion = 1
const maxCategories = 100
const maxCategoryLength = 60

function repairUtf8Mojibake(value: string): string {
  if (!/[ÃÄÅ]/.test(value) || Array.from(value).some(character => character.charCodeAt(0) > 0xff)) return value
  const bytes = Uint8Array.from(Array.from(value, character => character.charCodeAt(0)))
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return value
  }
}

export function isValidSavedCategoryName(name: string): boolean {
  return name.length > 0 &&
    name.length <= maxCategoryLength &&
    !Array.from(name).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
}

function normalizeLabel(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .toLowerCase()
}

export function normalizeSavedCategoryName(name: string): string {
  return normalizeLabel(name)
}

function normalizeArchiveLabel(label: string): string {
  return normalizeLabel(repairUtf8Mojibake(label))
}

export function createPhase2Data(): Phase2Data {
  return {
    savedPosts: [],
    savedPostSources: [],
    collections: [],
    collectionSources: [],
  }
}

export function createSavedCategorySettings(): SavedCategorySettings {
  return { categories: [], assignments: {} }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function getRecords(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (!isRecord(value)) return []

  for (const nested of Object.values(value)) {
    if (Array.isArray(nested)) return nested
  }
  return []
}

function normalizeTimestamp(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const timestamp = value < 1_000_000_000_000 ? value * 1000 : value
  return Math.abs(timestamp) <= 8.64e15 ? timestamp : null
}

function safeExternalUrl(value: string): string | undefined {
  try {
    const url = new URL(value)
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) {
      return url.href
    }
  } catch {
    return undefined
  }
  return undefined
}

function getLabelFields(record: Record<string, unknown>): SavedField[] {
  if (!Array.isArray(record.label_values)) return []
  return record.label_values.flatMap(item => {
    if (!isRecord(item)) return []
    const label = repairUtf8Mojibake(getString(item.label) ?? 'Arşiv bilgisi')
    const value = getString(item.value) ?? getString(item.href)
    if (!value) return []
    const href = safeExternalUrl(getString(item.href) ?? value)
    return [{
      label,
      value,
      ...(href ? { href } : {}),
    }]
  })
}

function getMediaFields(value: unknown): SavedField[] {
  const fields: SavedField[] = []
  const pending: Array<{ value: unknown; label: string }> = [{ value, label: 'Medya' }]

  while (pending.length > 0) {
    const current = pending.pop()
    if (!current) continue
    const item = current.value
    if (typeof item === 'string') {
      const text = item.trim()
      if (!text) continue
      const href = safeExternalUrl(text)
      fields.push({ label: current.label, value: text, ...(href ? { href } : {}) })
    } else if (typeof item === 'number' || typeof item === 'boolean') {
      fields.push({ label: current.label, value: String(item) })
    } else if (Array.isArray(item)) {
      for (let index = item.length - 1; index >= 0; index--) {
        pending.push({ value: item[index], label: `${current.label} ${index + 1}` })
      }
    } else if (isRecord(item)) {
      const entries = Object.entries(item)
      for (let index = entries.length - 1; index >= 0; index--) {
        const [key, nested] = entries[index]
        pending.push({ value: nested, label: key })
      }
    }
  }

  return fields
}

function getDetail(fields: SavedField[], pattern: RegExp): string | null {
  return fields.find(field => pattern.test(normalizeArchiveLabel(field.label)))?.value ?? null
}

function fingerprint(value: string): string {
  let first = 0x811c9dc5
  let second = 0x9e3779b9
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    first = Math.imul(first ^ code, 0x01000193)
    second = Math.imul(second ^ code, 0x85ebca6b)
    second ^= second >>> 13
  }
  return `${(first >>> 0).toString(16).padStart(8, '0')}${(second >>> 0).toString(16).padStart(8, '0')}`
}

function matchesSavedPath(path: string, fileName: 'saved_posts.json' | 'saved_collections.json'): boolean {
  return new RegExp(`(?:^|/)your_instagram_activity/saved/${fileName}$`, 'i').test(path)
}

export function consumePhase2Json(data: Phase2Data, sourcePath: string, value: unknown): void {
  const path = sourcePath.replace(/\\/g, '/')
  if (matchesSavedPath(path, 'saved_posts.json')) {
    if (!data.savedPostSources.includes(path)) data.savedPostSources.push(path)
    const records = getRecords(value)
    records.forEach((item, index) => {
      if (!isRecord(item)) return
      const details = getLabelFields(item)
      const urlField = details.find(field => /url|internet adresi|baglanti|link/.test(normalizeArchiveLabel(field.label)))
      const media = getMediaFields(item.media)
      const timestamp = normalizeTimestamp(item.timestamp)
      const sourceName = 'your_instagram_activity/saved/saved_posts.json'
      const recordSignature = JSON.stringify([sourceName, index, timestamp, details, media])
      const id = `saved:${index}:${fingerprint(recordSignature)}`
      data.savedPosts.push({
        id,
        fingerprint: fingerprint(recordSignature),
        sourcePath: path,
        index,
        timestamp,
        title: getDetail(details, /title|baslik/),
        description: getDetail(details, /description|aciklama|caption|yorum/),
        account: getDetail(details, /username|account|hesap|profil/),
        urlText: urlField?.value ?? null,
        ...(urlField?.href ? { href: urlField.href } : {}),
        details: details.filter(field => field !== urlField),
        media,
      })
    })
    return
  }

  if (matchesSavedPath(path, 'saved_collections.json')) {
    if (!data.collectionSources.includes(path)) data.collectionSources.push(path)
    getRecords(value).forEach((item, index) => {
      if (!isRecord(item)) return
      const details = getLabelFields(item)
      const name = getDetail(details, /name|^ad$/) ?? `Koleksiyon ${index + 1}`
      data.collections.push({
        id: `collection:${index}`,
        name,
        timestamp: normalizeTimestamp(item.timestamp),
        details: details.filter(field => !/name|^ad$/.test(normalizeArchiveLabel(field.label))),
      })
    })
  }
}

export function exportSavedCategorySettings(
  data: Phase2Data,
  settings: SavedCategorySettings,
): string {
  const assignments = data.savedPosts.flatMap(post => {
    const categories = settings.assignments[post.id]
    return categories?.length ? [{ fingerprint: post.fingerprint, categories }] : []
  })
  return JSON.stringify({
    format: settingsFormat,
    version: settingsVersion,
    categories: settings.categories,
    assignments,
  }, null, 2)
}

export function importSavedCategorySettings(value: unknown, data: Phase2Data): ImportedCategorySettings {
  if (!isRecord(value) || value.format !== settingsFormat || value.version !== settingsVersion) {
    throw new Error('Bu dosya desteklenen kategori ayarları biçiminde değil.')
  }
  if (!Array.isArray(value.categories) || value.categories.length > maxCategories) {
    throw new Error(`Kategori ayarları en fazla ${maxCategories} kategori içerebilir.`)
  }

  const categories: string[] = []
  const categorySet = new Set<string>()
  for (const item of value.categories) {
    if (typeof item !== 'string') throw new Error('Kategori adları metin olmalıdır.')
    const name = item.trim()
    if (!isValidSavedCategoryName(name)) {
      throw new Error(`Kategori adları 1–${maxCategoryLength} karakter olmalı ve kontrol karakteri içermemelidir.`)
    }
    const normalized = normalizeSavedCategoryName(name)
    if (!categorySet.has(normalized)) {
      categories.push(name)
      categorySet.add(normalized)
    }
  }

  if (!Array.isArray(value.assignments) || value.assignments.length > 50_000) {
    throw new Error('Kategori atamaları geçersiz veya desteklenen boyutun üzerinde.')
  }

  const knownPosts = new Map(data.savedPosts.map(post => [post.fingerprint, post.id]))
  const assignments: Record<string, string[]> = {}
  const importedFingerprints = new Set<string>()
  let matchedCount = 0
  let unmatchedCount = 0

  for (const item of value.assignments) {
    if (
      !isRecord(item) ||
      typeof item.fingerprint !== 'string' ||
      !/^[0-9a-f]{16}$/i.test(item.fingerprint) ||
      !Array.isArray(item.categories) ||
      item.categories.length === 0 ||
      item.categories.length > maxCategories
    ) {
      throw new Error('Kategori atamalarından biri geçersiz.')
    }
    const normalizedFingerprint = item.fingerprint.toLowerCase()
    if (importedFingerprints.has(normalizedFingerprint)) {
      throw new Error('Kategori ayarlarında yinelenen kayıt parmak izi var.')
    }
    importedFingerprints.add(normalizedFingerprint)
    const assignedCategories = item.categories.map(category => {
      if (typeof category !== 'string' || !categorySet.has(normalizeSavedCategoryName(category))) {
        throw new Error('Kategori ataması listelenmeyen bir kategori içeriyor.')
      }
      return category
    })
    const postId = knownPosts.get(normalizedFingerprint)
    if (!postId) {
      unmatchedCount++
      continue
    }
    assignments[postId] = [...new Set(assignedCategories)]
    matchedCount++
  }

  return {
    settings: { categories, assignments },
    matchedCount,
    unmatchedCount,
  }
}
