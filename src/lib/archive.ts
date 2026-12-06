import type { Phase1Data } from './phase1'
import type { Phase2Data } from './phase2'
import type { Phase3Data } from './phase3'
import type { Phase4Data } from './phase4'
import type { Phase5Data } from './phase5'
import type { Phase6Data } from './phase6'

export const categoryLabels: Record<string, string> = {
  connections: 'Bağlantılar',
  your_instagram_activity: 'Instagram etkinlikleri',
  ads_information: 'Reklamlar ve ilgi alanları',
  apps_and_websites_off_of_instagram: 'Instagram dışı uygulamalar ve siteler',
  logged_information: 'Kayıtlı bilgiler ve aramalar',
  personal_information: 'Kişisel bilgiler',
  security_and_login_information: 'Güvenlik ve giriş bilgileri',
  preferences: 'Tercihler',
  other: 'Diğer dosyalar',
}

export interface InventoryEntry {
  path: string
  sizeBytes: number
  kind: 'json' | 'other'
  category: string
  status: 'parsed' | 'parse-error' | 'unsupported' | 'unsafe-path'
  message?: string
}

export interface CategorySummary {
  key: string
  label: string
  fileCount: number
  jsonCount: number
  parseErrorCount: number
}

export interface ArchiveScanResult {
  source: 'zip' | 'folder'
  archiveBytes: number
  jsonBytes: number
  totalFiles: number
  jsonFiles: number
  parsedJsonFiles: number
  parseErrors: number
  unsupportedFiles: number
  unsafePaths: number
  emptyCategories: string[]
  categories: CategorySummary[]
  entries: InventoryEntry[]
}

export interface ScanProgress {
  processedFiles: number
  totalFiles?: number
  processedBytes: number
  totalBytes?: number
}

export type ScanRequest =
  | { kind: 'zip'; file: File }
  | { kind: 'folder'; files: Array<{ file: File; path: string }> }

export type ScanResponse =
  | { type: 'progress'; progress: ScanProgress }
  | { type: 'complete'; source: ArchiveScanResult['source']; entries: InventoryEntry[]; archiveBytes: number; jsonBytes: number; phase1Data: Phase1Data; phase2Data: Phase2Data; phase3Data: Phase3Data; phase4Data: Phase4Data; phase5Data: Phase5Data; phase6Data: Phase6Data }
  | { type: 'error'; message: string }

const knownCategoryKeys = Object.keys(categoryLabels).filter(key => key !== 'other')

export function normalizeArchivePath(path: string): string | null {
  if (!path || path.includes('\0')) return null

  const normalized = path.replace(/\\/g, '/')
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return null

  const segments = normalized.split('/')
  if (segments.some(segment => segment === '..' || segment === '.')) return null

  return segments.filter(Boolean).join('/')
}

export function getCategoryKey(path: string): string {
  const segments = path.replace(/\\/g, '/').toLowerCase().split('/')
  return segments.find(segment => Object.hasOwn(categoryLabels, segment) && segment !== 'other') ?? 'other'
}

export function buildScanResult(
  source: ArchiveScanResult['source'],
  entries: InventoryEntry[],
  archiveBytes: number,
  jsonBytes: number,
): ArchiveScanResult {
  const categoryCounts = new Map<string, CategorySummary>()
  for (const key of knownCategoryKeys) {
    categoryCounts.set(key, {
      key,
      label: categoryLabels[key],
      fileCount: 0,
      jsonCount: 0,
      parseErrorCount: 0,
    })
  }

  for (const entry of entries) {
    const key = entry.category
    let category = categoryCounts.get(key)
    if (!category) {
      category = {
        key,
        label: categoryLabels[key] ?? categoryLabels.other,
        fileCount: 0,
        jsonCount: 0,
        parseErrorCount: 0,
      }
      categoryCounts.set(key, category)
    }

    category.fileCount++
    if (entry.kind === 'json') category.jsonCount++
    if (entry.status === 'parse-error') category.parseErrorCount++
  }

  const summaries = Array.from(categoryCounts.values())
  const otherCategory = summaries.find(category => category.key === 'other')

  return {
    source,
    archiveBytes,
    jsonBytes,
    totalFiles: entries.length,
    jsonFiles: entries.filter(entry => entry.kind === 'json').length,
    parsedJsonFiles: entries.filter(entry => entry.status === 'parsed').length,
    parseErrors: entries.filter(entry => entry.status === 'parse-error').length,
    unsupportedFiles: entries.filter(entry => entry.status === 'unsupported').length,
    unsafePaths: entries.filter(entry => entry.status === 'unsafe-path').length,
    emptyCategories: knownCategoryKeys.filter(key => categoryCounts.get(key)?.fileCount === 0),
    categories: summaries.filter(category => category.fileCount > 0 || category.key !== 'other' || otherCategory === category),
    entries,
  }
}
