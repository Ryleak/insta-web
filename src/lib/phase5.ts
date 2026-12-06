export interface Phase5Category {
  key: string
  label: string
}

export interface Phase5Detail {
  label: string
  value: string
  href?: string
}

export interface Phase5Record {
  id: string
  occurredAt: number | null
  sourcePath: string
  details: Phase5Detail[]
  mediaPaths: string[]
}

export interface Phase5Group extends Phase5Category {
  sourcePaths: string[]
  records: Phase5Record[]
}

export interface Phase5MediaFile {
  path: string
  blob: Blob
  mimeType: string
}

export interface Phase5Data {
  groups: Phase5Group[]
  sources: string[]
  mediaPaths: string[]
  media: Phase5MediaFile[]
}

const sourceLabels: Record<string, string> = {
  'ads_information/ads_and_topics/ads_viewed.json': 'Görüntülenen reklamlar',
  'ads_information/ads_and_topics/posts_viewed.json': 'Görüntülenen gönderiler',
  "ads_information/ads_and_topics/posts_you're_interested_or_not_interested_in.json": 'İlgilenilen veya ilgilenilmeyen gönderiler',
  "ads_information/ads_and_topics/posts_you're_not_interested_in.json": 'İlgilenilmeyen gönderiler',
  'ads_information/ads_and_topics/posts_youre_interested_or_not_interested_in.json': 'İlgilenilen veya ilgilenilmeyen gönderiler',
  'ads_information/ads_and_topics/posts_youre_not_interested_in.json': 'İlgilenilmeyen gönderiler',
  'ads_information/ads_and_topics/suggested_profiles_viewed.json': 'Görüntülenen önerilen profiller',
  'ads_information/ads_and_topics/videos_watched.json': 'İzlenen videolar',
  'ads_information/instagram_ads_and_businesses/ads_about_meta.json': 'Meta reklamları hakkında',
  'ads_information/instagram_ads_and_businesses/advertisers_using_your_activity_or_information.json': 'Etkinlik veya bilgilerini kullanan reklamverenler',
  'ads_information/instagram_ads_and_businesses/ad_preferences.json': 'Reklam tercihleri',
  "ads_information/instagram_ads_and_businesses/information_you've_submitted_to_advertisers.json": 'Reklamverenlerle paylaşılan bilgiler',
  "ads_information/instagram_ads_and_businesses/information_youve_submitted_to_advertisers.json": 'Reklamverenlerle paylaşılan bilgiler',
  'ads_information/instagram_ads_and_businesses/other_categories_used_to_reach_you.json': 'Sana ulaşmak için kullanılan diğer kategoriler',
  'apps_and_websites_off_of_instagram/apps_and_websites/your_activity_off_meta_technologies.json': 'Meta teknolojileri dışındaki etkinlik',
  'apps_and_websites_off_of_instagram/apps_and_websites/your_activity_off_meta_technologies_settings.json': 'Meta dışı etkinlik ayarları',
  'logged_information/link_history/link_history.json': 'Bağlantı geçmişi',
  'logged_information/link_history/your_link_history_settings.json': 'Bağlantı geçmişi ayarları',
  'logged_information/past_instagram_insights/audience_insights.json': 'Hedef kitle istatistikleri',
  'logged_information/past_instagram_insights/content_interactions.json': 'İçerik etkileşim istatistikleri',
  'logged_information/past_instagram_insights/profiles_reached.json': 'Erişilen profiller istatistikleri',
  'logged_information/past_instagram_insights/stories.json': 'Hikaye istatistikleri',
  'logged_information/recent_searches/profile_searches.json': 'Profil aramaları',
  'logged_information/recent_searches/recent_searches.json': 'Son aramalar',
  'logged_information/recent_searches/word_or_phrase_searches.json': 'Kelime veya ifade aramaları',
  'your_instagram_activity/events/event_reminders.json': 'Etkinlik hatırlatmaları',
  'your_instagram_activity/instants/instants_interactions.json': 'Anlık içerik etkileşimleri',
  'your_instagram_activity/media/other_content.json': 'Diğer medya içerikleri',
  'your_instagram_activity/media/profile_photos.json': 'Profil fotoğrafları',
  'your_instagram_activity/media/stories.json': 'Hikayeler',
  'your_instagram_activity/monetization/eligibility.json': 'Para kazanma uygunluğu',
  'your_instagram_activity/other_activity/your_information_download_requests.json': 'Bilgi indirme istekleri',
  'your_instagram_activity/reports/bug_reports.json': 'Hata raporları',
  'your_instagram_activity/shopping/checkout_payment_information.json': 'Alışveriş ve ödeme bilgileri',
  'your_instagram_activity/shopping/recently_viewed_items.json': 'Son görüntülenen ürünler',
  'your_instagram_activity/threads/followers.json': 'Threads takipçileri',
  'your_instagram_activity/threads/following.json': 'Threads takip edilenler',
  'your_instagram_activity/threads/personal_information.json': 'Threads profil bilgileri',
  'your_instagram_activity/threads/threads_viewed.json': 'Threads görüntülenen gönderiler',
}

const supportedSourcePatterns = [
  /(?:^|\/)(ads_information\/ads_and_topics\/[^/]+\.json)$/i,
  /(?:^|\/)(ads_information\/instagram_ads_and_businesses\/[^/]+\.json)$/i,
  /(?:^|\/)(apps_and_websites_off_of_instagram\/apps_and_websites\/[^/]+\.json)$/i,
  /(?:^|\/)(logged_information\/(?:link_history|past_instagram_insights|recent_searches)\/[^/]+\.json)$/i,
  /(?:^|\/)(your_instagram_activity\/(?:events|instants|media|monetization|other_activity|reports|shopping|threads)\/[^/]+\.json)$/i,
]

const omittedDetailKeys = new Set([
  'camera_metadata',
  'cross_post_source',
  'dubbing_info',
  'media',
  'media_map_data',
  'media_metadata',
  'media_variants',
  'photo_metadata',
  'video_metadata',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function repairUtf8Mojibake(value: string): string {
  if (!/[ÃÄÅÐÑÂâð]/.test(value) || Array.from(value).some(character => character.charCodeAt(0) > 0xff)) return value
  const bytes = Uint8Array.from(Array.from(value, character => character.charCodeAt(0)))
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return value
  }
}

function normalizeTimestamp(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const timestamp = value < 1_000_000_000_000 ? value * 1000 : value
    return Math.abs(timestamp) <= 8.64e15 ? timestamp : null
  }
  if (typeof value === 'string') {
    const timestamp = Date.parse(value)
    if (Number.isFinite(timestamp)) return timestamp
  }
  return null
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

function normalizeMediaPath(value: string): string | null {
  if (!value || value.includes('\0')) return null
  const normalized = value.replace(/\\/g, '/')
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized) || /^[a-z][a-z\d+.-]*:/i.test(normalized)) return null
  const segments = normalized.split('/')
  if (segments.some(segment => segment === '..' || segment === '.')) return null
  return segments.filter(Boolean).join('/')
}

function getRecordList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (!isRecord(value)) return []

  for (const [key, nested] of Object.entries(value)) {
    if (Array.isArray(nested) && !['label_values', 'media'].includes(key.toLowerCase())) return nested
  }
  return [value]
}

function getRecordTimestamp(record: Record<string, unknown>): number | null {
  const direct = normalizeTimestamp(record.timestamp) ?? normalizeTimestamp(record.creation_timestamp)
  if (direct !== null) return direct

  for (const [key, nested] of Object.entries(record)) {
    if (!/(time|date|tarih|zaman)/i.test(key) || !isRecord(nested)) continue
    const timestamp = normalizeTimestamp(nested.timestamp) ?? normalizeTimestamp(nested.value)
    if (timestamp !== null) return timestamp
  }

  if (isRecord(record.string_map_data)) {
    for (const [label, item] of Object.entries(record.string_map_data)) {
      if (!isRecord(item) || !/(time|date|tarih|zaman)/i.test(label)) continue
      const timestamp = normalizeTimestamp(item.timestamp) ?? normalizeTimestamp(item.value)
      if (timestamp !== null) return timestamp
    }
  }

  for (const key of ['string_list_data', 'label_values']) {
    const values = record[key]
    if (!Array.isArray(values)) continue
    for (const item of values) {
      if (!isRecord(item)) continue
      const timestamp = normalizeTimestamp(item.timestamp) ?? normalizeTimestamp(item.value)
      if (timestamp !== null) return timestamp
    }
  }

  return null
}

function summarizeValue(value: unknown): string | null {
  if (typeof value === 'string') return repairUtf8Mojibake(value.trim()) || null
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) {
    const items = value.flatMap(item => {
      if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') return [String(item)]
      if (isRecord(item)) {
        const text = getString(item.value) ?? getString(item.title) ?? getString(item.name)
        return text ? [text] : []
      }
      return []
    })
    return items.length > 0 ? items.join(', ') : null
  }
  return null
}

function collectRecordDetails(record: Record<string, unknown>): Phase5Detail[] {
  const details: Phase5Detail[] = []
  const visited = new WeakSet<object>()

  function add(label: string, value: unknown, hrefValue?: unknown) {
    const text = summarizeValue(value)
    if (!text) return
    const hrefCandidate = getString(hrefValue) ?? (/^https?:\/\//i.test(text) ? text : null)
    const href = hrefCandidate ? safeExternalUrl(hrefCandidate) : undefined
    const displayValue = text.length > 500 ? `${text.slice(0, 497)}…` : text
    details.push({ label: repairUtf8Mojibake(label), value: displayValue, ...(href ? { href } : {}) })
  }

  function visit(value: unknown, label: string, depth: number) {
    if (details.length >= 24 || depth > 4 || value === null || value === undefined) return
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      if (!/^(timestamp|creation_timestamp|uri)$/i.test(label)) add(label, value)
      return
    }
    if (typeof value !== 'object' || visited.has(value)) return
    visited.add(value)

    if (Array.isArray(value)) {
      for (let index = 0; index < Math.min(value.length, 20) && details.length < 24; index++) {
        visit(value[index], `${label} ${index + 1}`, depth + 1)
      }
      return
    }

    if (!isRecord(value)) return
    const recordLabel = getString(value.label)
    if (recordLabel && ('value' in value || 'vec' in value || 'dict' in value)) {
      add(recordLabel, value.value ?? value.vec ?? value.dict, value.href)
      return
    }

    for (const [key, nested] of Object.entries(value)) {
      const normalizedKey = key.toLowerCase()
      if (omittedDetailKeys.has(normalizedKey) || normalizedKey === 'uri') continue
      if (normalizedKey === 'label') continue
      if (normalizedKey === 'label_values' && Array.isArray(nested)) {
        nested.forEach((item, index) => {
          if (!isRecord(item) || details.length >= 24) return
          const itemLabel = repairUtf8Mojibake(getString(item.label) ?? `Arşiv bilgisi ${index + 1}`)
          const itemValue = item.value ?? item.vec ?? item.dict
          if (summarizeValue(itemValue)) add(itemLabel, itemValue, item.href)
          else visit(itemValue, itemLabel, depth + 1)
        })
        continue
      }
      const nextLabel = label ? `${label} · ${key}` : key
      visit(nested, nextLabel, depth + 1)
    }
  }

  visit(record, '', 0)
  return details
    .filter(detail => detail.label !== '')
    .map(detail => ({ ...detail, label: detail.label.replace(/^ · /, '') }))
}

function collectMediaPaths(record: Record<string, unknown>): string[] {
  const paths = new Set<string>()
  const visited = new WeakSet<object>()

  function visit(value: unknown, depth: number) {
    if (depth > 6 || value === null || typeof value !== 'object' || visited.has(value)) return
    visited.add(value)
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1)
      return
    }
    if (!isRecord(value)) return
    const uri = getString(value.uri)
    if (uri) {
      const path = normalizeMediaPath(uri)
      if (path) paths.add(path)
    }
    for (const nested of Object.values(value)) visit(nested, depth + 1)
  }

  visit(record, 0)
  return Array.from(paths)
}

export function getPhase5Category(sourcePath: string): Phase5Category | null {
  const normalized = sourcePath.replace(/\\/g, '/').toLowerCase()
  for (const pattern of supportedSourcePatterns) {
    const match = normalized.match(pattern)
    if (!match) continue
    const key = match[1]
    const label = sourceLabels[key] ?? sourceLabels[key.replace(/'/g, '')] ?? key.split('/').pop() ?? key
    return { key, label }
  }
  return null
}

export function createPhase5Data(): Phase5Data {
  return { groups: [], sources: [], mediaPaths: [], media: [] }
}

export function consumePhase5Json(data: Phase5Data, sourcePath: string, value: unknown): void {
  const category = getPhase5Category(sourcePath)
  if (!category || !isRecord(value) && !Array.isArray(value)) return

  const normalizedPath = sourcePath.replace(/\\/g, '/')
  if (!data.sources.includes(normalizedPath)) data.sources.push(normalizedPath)
  let group = data.groups.find(item => item.key === category.key)
  if (!group) {
    group = { ...category, sourcePaths: [], records: [] }
    data.groups.push(group)
  }
  if (!group.sourcePaths.includes(normalizedPath)) group.sourcePaths.push(normalizedPath)

  getRecordList(value).forEach((item, index) => {
    const record = isRecord(item) ? item : { value: item }
    const mediaPaths = collectMediaPaths(record)
    for (const path of mediaPaths) {
      if (!data.mediaPaths.includes(path)) data.mediaPaths.push(path)
    }
    group?.records.push({
      id: `${normalizedPath}:${index}`,
      occurredAt: getRecordTimestamp(record),
      sourcePath: normalizedPath,
      details: collectRecordDetails(record),
      mediaPaths,
    })
  })

  data.groups.sort((left, right) => left.label.localeCompare(right.label, 'tr'))
}
