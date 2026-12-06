export interface Phase6Category {
  key: string
  label: string
}

export interface Phase6Detail {
  label: string
  value: string
  href?: string
}

export interface Phase6Record {
  id: string
  occurredAt: number | null
  sourcePath: string
  details: Phase6Detail[]
}

export interface Phase6Group extends Phase6Category {
  sourcePaths: string[]
  records: Phase6Record[]
}

export interface Phase6Data {
  groups: Phase6Group[]
  sources: string[]
}

const sourceLabels: Record<string, string> = {
  'connections/contacts/synced_contacts.json': 'Senkronize kişiler',
  'personal_information/autofill_information/autofill_information.json': 'Otomatik doldurma bilgileri',
  'personal_information/device_information/device_camera_effects_support.json': 'Cihaz ve kamera efektleri desteği',
  'personal_information/device_information/two-factor_authentication.json': 'İki faktörlü kimlik doğrulama',
  'personal_information/information_about_you/locations_of_interest.json': 'İlgi duyulan konumlar',
  'personal_information/information_about_you/profile_based_in.json': 'Profilde belirtilen konum',
  'personal_information/personal_information/instagram_friend_map.json': 'Instagram arkadaş haritası',
  'personal_information/personal_information/instagram_profile_information.json': 'Instagram profil bilgileri',
  'personal_information/personal_information/note_and_repost_interactions.json': 'Not ve yeniden paylaşım etkileşimleri',
  'personal_information/personal_information/personal_information.json': 'Kişisel bilgiler',
  'personal_information/personal_information/profile_changes.json': 'Profil değişiklikleri',
  'security_and_login_information/login_and_profile_creation/last_known_location.json': 'Son bilinen konum',
  'security_and_login_information/login_and_profile_creation/login_activity.json': 'Giriş etkinliği',
  'security_and_login_information/login_and_profile_creation/logout_activity.json': 'Çıkış etkinliği',
  'security_and_login_information/login_and_profile_creation/password_change_activity.json': 'Parola değişikliği etkinliği',
  'security_and_login_information/login_and_profile_creation/profile_activity.json': 'Profil etkinliği',
  'security_and_login_information/login_and_profile_creation/profile_privacy_changes.json': 'Gizlilik ayarları değişiklikleri',
  'security_and_login_information/login_and_profile_creation/profile_status_changes.json': 'Profil durumu değişiklikleri',
  'security_and_login_information/login_and_profile_creation/signup_details.json': 'Hesap oluşturma bilgileri',
}

const fieldLabels: Record<string, string> = {
  bio: 'Biyografi',
  'contact information': 'İletişim bilgisi',
  'cookie name': 'Çerez adı',
  'date of birth': 'Doğum tarihi',
  device: 'Cihaz',
  email: 'E-posta',
  'first name': 'Ad',
  gender: 'Cinsiyet',
  'ip address': 'IP adresi',
  'language code': 'Dil kodu',
  name: 'Ad',
  'new value': 'Yeni değer',
  'phone confirmation method': 'Telefon doğrulama yöntemi',
  'phone confirmed': 'Telefon doğrulandı',
  'phone number': 'Telefon numarası',
  port: 'Bağlantı noktası',
  'previous value': 'Önceki değer',
  time: 'Zaman',
  timestamp: 'Zaman',
  title: 'Kayıt',
  'user agent': 'Tarayıcı ve cihaz bilgisi',
  username: 'Kullanıcı adı',
  website: 'Web sitesi',
}

const omittedKeys = new Set([
  'camera_metadata',
  'cross_post_source',
  'dubbing_info',
  'media',
  'media_map_data',
  'media_metadata',
  'media_variants',
  'photo_metadata',
  'uri',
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

  for (const key of ['string_map_data', 'label_values', 'string_list_data']) {
    const values = record[key]
    if (Array.isArray(values)) {
      for (const item of values) {
        if (!isRecord(item)) continue
        const timestamp = normalizeTimestamp(item.timestamp) ?? normalizeTimestamp(item.value)
        if (timestamp !== null) return timestamp
      }
    } else if (isRecord(values)) {
      for (const [label, item] of Object.entries(values)) {
        if (!/(time|date|tarih|zaman)/i.test(label) || !isRecord(item)) continue
        const timestamp = normalizeTimestamp(item.timestamp) ?? normalizeTimestamp(item.value)
        if (timestamp !== null) return timestamp
      }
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

function humanizeLabel(value: string): string {
  const repaired = repairUtf8Mojibake(value.trim())
  const translated = fieldLabels[repaired.toLowerCase()]
  if (translated) return translated
  return repaired
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^./, character => character.toLocaleUpperCase('tr-TR'))
}

function safeExternalUrl(value: string): string | undefined {
  try {
    const url = new URL(value)
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url.href
  } catch {
    return undefined
  }
  return undefined
}

function collectRecordDetails(record: Record<string, unknown>): Phase6Detail[] {
  const details: Phase6Detail[] = []
  const visited = new WeakSet<object>()

  function add(label: string, value: unknown, hrefValue?: unknown) {
    if (details.length >= 24) return
    const text = summarizeValue(value)
    if (!text) return
    const hrefCandidate = getString(hrefValue) ?? (/^https?:\/\//i.test(text) ? text : null)
    const href = hrefCandidate ? safeExternalUrl(hrefCandidate) : undefined
    details.push({
      label: humanizeLabel(label),
      value: text.length > 500 ? `${text.slice(0, 497)}…` : text,
      ...(href ? { href } : {}),
    })
  }

  function visit(value: unknown, label: string, depth: number) {
    if (details.length >= 24 || depth > 4 || value === null || value === undefined) return
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      if (label && !/^(timestamp|creation_timestamp)$/i.test(label)) add(label, value)
      return
    }
    if (typeof value !== 'object' || visited.has(value)) return
    visited.add(value)

    if (Array.isArray(value)) {
      const summary = summarizeValue(value)
      if (summary && label) {
        add(label, summary)
        return
      }
      value.slice(0, 20).forEach((item, index) => visit(item, label ? `${label} ${index + 1}` : '', depth + 1))
      return
    }
    if (!isRecord(value)) return

    const itemLabel = getString(value.label)
    if (itemLabel && ('value' in value || 'vec' in value || 'dict' in value)) {
      const itemValue = value.value ?? value.vec ?? value.dict
      if (summarizeValue(itemValue)) add(itemLabel, itemValue, value.href)
      else visit(itemValue, itemLabel, depth + 1)
      return
    }

    for (const [key, nested] of Object.entries(value)) {
      const normalizedKey = key.toLowerCase()
      if (omittedKeys.has(normalizedKey) || normalizedKey === 'href' || normalizedKey === 'label') continue
      if (normalizedKey === 'timestamp' || normalizedKey === 'creation_timestamp') continue

      if (normalizedKey === 'string_map_data' && isRecord(nested)) {
        for (const [field, fieldValue] of Object.entries(nested)) {
          if (!isRecord(fieldValue)) {
            visit(fieldValue, field, depth + 1)
            continue
          }
          if (summarizeValue(fieldValue.value)) add(field, fieldValue.value, fieldValue.href)
          else visit(fieldValue, field, depth + 1)
        }
        continue
      }
      if (normalizedKey === 'label_values' && Array.isArray(nested)) {
        for (const item of nested.slice(0, 20)) {
          if (!isRecord(item)) continue
          const labelValue = getString(item.label) ?? 'Arşiv bilgisi'
          const itemValue = item.value ?? item.vec ?? item.dict
          if (summarizeValue(itemValue)) add(labelValue, itemValue, item.href)
          else visit(itemValue, labelValue, depth + 1)
        }
        continue
      }

      const nextLabel = normalizedKey === 'title'
        ? 'Kayıt'
        : label
          ? `${label} · ${humanizeLabel(key)}`
          : humanizeLabel(key)
      if (isRecord(nested) && summarizeValue(nested.value)) {
        add(nextLabel, nested.value, nested.href)
      } else {
        visit(nested, nextLabel, depth + 1)
      }
    }
  }

  visit(record, '', 0)
  return details
}

export function getPhase6Category(sourcePath: string): Phase6Category | null {
  const normalized = sourcePath.replace(/\\/g, '/').toLowerCase()
  for (const [key, label] of Object.entries(sourceLabels)) {
    if (normalized === key || normalized.endsWith(`/${key}`)) return { key, label }
  }
  return null
}

export function createPhase6Data(): Phase6Data {
  return { groups: [], sources: [] }
}

export function consumePhase6Json(data: Phase6Data, sourcePath: string, value: unknown): void {
  const category = getPhase6Category(sourcePath)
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
    group?.records.push({
      id: `${normalizedPath}:${index}`,
      occurredAt: getRecordTimestamp(record),
      sourcePath: normalizedPath,
      details: collectRecordDetails(record),
    })
  })

  data.groups.sort((left, right) => left.label.localeCompare(right.label, 'tr'))
}
