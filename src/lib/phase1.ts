export interface FollowPerson {
  username: string
  profileUrl: string
  timestamp: number | null
}

export interface ActivityRecord {
  id: string
  occurredAt: number | null
  action: string
  summary: string
  category: string
  sourcePath: string
  interactionType?: string
  href?: string
}

export interface Phase1Data {
  followers: FollowPerson[] | null
  following: FollowPerson[] | null
  pendingRequests: FollowPerson[] | null
  recentRequests: FollowPerson[] | null
  recentlyUnfollowed: FollowPerson[] | null
  activities: ActivityRecord[]
  activitySources: string[]
}

export function createPhase1Data(): Phase1Data {
  return {
    followers: null,
    following: null,
    pendingRequests: null,
    recentRequests: null,
    recentlyUnfollowed: null,
    activities: [],
    activitySources: [],
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function recordsIn(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (!isRecord(value)) return []

  for (const nested of Object.values(value)) {
    if (Array.isArray(nested)) return nested
  }

  return []
}

function firstStringListEntry(record: Record<string, unknown>): Record<string, unknown> | null {
  const entries = record.string_list_data
  if (!Array.isArray(entries)) return null
  return entries.find(isRecord) ?? null
}

function getString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function safeInstagramProfile(username: string): string {
  return `https://www.instagram.com/${encodeURIComponent(username)}/`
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

function normalizeTimestamp(timestamp: number): number | null {
  if (!Number.isFinite(timestamp)) return null
  const milliseconds = timestamp < 1_000_000_000_000 ? timestamp * 1000 : timestamp
  return Math.abs(milliseconds) <= 8.64e15 ? milliseconds : null
}

function readPerson(record: unknown, fallbackTimestamp: number | null = null): FollowPerson | null {
  if (!isRecord(record)) return null
  const stringEntry = firstStringListEntry(record)
  const username = getString(record.title) ?? getString(stringEntry?.value)
  if (!username || !/^[a-zA-Z0-9._]{1,30}$/.test(username)) return null

  const timestamp = typeof stringEntry?.timestamp === 'number' ? stringEntry.timestamp : fallbackTimestamp
  return {
    username,
    profileUrl: safeInstagramProfile(username),
    timestamp: timestamp === null ? null : normalizeTimestamp(timestamp),
  }
}

function getLabelValues(record: Record<string, unknown>): Array<Record<string, unknown>> {
  return Array.isArray(record.label_values) ? record.label_values.filter(isRecord) : []
}

function normalizeLabel(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .toLowerCase()
}

function getLabelValue(record: Record<string, unknown>, pattern: RegExp): string | null {
  const item = getLabelValues(record).find(label => pattern.test(normalizeLabel(getString(label.label) ?? '')))
  return getString(item?.value)
}

function getRecordTimestamp(record: Record<string, unknown>): number | null {
  if (typeof record.timestamp === 'number') return normalizeTimestamp(record.timestamp)

  const stringEntry = firstStringListEntry(record)
  if (typeof stringEntry?.timestamp === 'number') return normalizeTimestamp(stringEntry.timestamp)

  const mapped = record.string_map_data
  if (isRecord(mapped)) {
    for (const value of Object.values(mapped)) {
      if (isRecord(value) && typeof value.timestamp === 'number') return normalizeTimestamp(value.timestamp)
    }
  }

  return null
}

function isFollowersPath(path: string): boolean {
  return /(?:^|\/)connections\/followers_and_following\/followers(?:_\d+)?\.json$/.test(path)
}

function isFollowingPath(path: string): boolean {
  return /(?:^|\/)connections\/followers_and_following\/following(?:_\d+)?\.json$/.test(path)
}

function getActivitySource(path: string): { action: string; category: string } | null {
  const normalized = path.toLowerCase().replace(/\\/g, '/')
  if (isFollowersPath(normalized)) {
    return { action: 'Seni takip etmeye başladı', category: 'connections' }
  }
  if (isFollowingPath(normalized)) {
    return { action: 'Takip etmeye başladı', category: 'connections' }
  }
  if (normalized.endsWith('/pending_follow_requests.json')) {
    return { action: 'Takip isteği gönderdi', category: 'connections' }
  }
  if (normalized.endsWith('/recent_follow_requests.json')) {
    return { action: 'Takip isteği gönderdi', category: 'connections' }
  }
  if (normalized.endsWith('/recently_unfollowed_profiles.json')) {
    return { action: 'Takibi bıraktı', category: 'connections' }
  }
  if (normalized.includes('/recent_searches/')) {
    return { action: 'Arama yaptı', category: 'logged_information' }
  }
  if (normalized.endsWith('/link_history.json')) {
    return { action: 'Bağlantıyı açtı', category: 'logged_information' }
  }
  return null
}

function collectActivityText(record: Record<string, unknown>): { summary: string; href?: string } {
  const texts: string[] = []
  let href: string | undefined

  function addText(value: unknown) {
    const text = getString(value)
    if (!text || /^https?:\/\//i.test(text) || texts.includes(text)) return
    texts.push(text)
  }

  for (const item of getLabelValues(record)) {
    const label = getString(item.label)?.toLowerCase() ?? ''
    const value = getString(item.value)
    if (!value) continue
    if (label.includes('url') || label.includes('bağlantı') || /^https?:\/\//i.test(value)) {
      href ??= safeExternalUrl(value)
    } else {
      addText(value)
    }
  }

  const stringMap = record.string_map_data
  if (isRecord(stringMap)) {
    for (const value of Object.values(stringMap)) {
      if (isRecord(value)) {
        addText(value.value)
      }
    }
  }

  const stringEntry = firstStringListEntry(record)
  addText(record.title)
  addText(stringEntry?.value)
  if (!href) {
    const entryHref = getString(stringEntry?.href)
    if (entryHref) href = safeExternalUrl(entryHref)
  }

  return {
    summary: texts.slice(0, 5).join(' · ') || 'Arşiv kaydı',
    ...(href ? { href } : {}),
  }
}

function getEventRecords(value: unknown): unknown[] {
  const direct = recordsIn(value)
  if (direct.length > 0) return direct
  return []
}

export function parsePendingRequestsJson(value: unknown): FollowPerson[] {
  const records = getEventRecords(value)
  const seen = new Set<string>()
  const people: FollowPerson[] = []

  for (const record of records) {
    if (!isRecord(record)) continue
    let person = readPerson(record)
    if (!person) {
      const timestamp = getRecordTimestamp(record)
      person = readPerson({
        title: getLabelValue(record, /username|user name|kullan.*ad/),
        string_list_data: [],
      }, timestamp === null ? null : timestamp / 1000)
    }
    if (!person) continue
    const key = person.username.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    people.push(person)
  }

  return people
}

export function consumePhase1Json(data: Phase1Data, sourcePath: string, value: unknown): void {
  const path = sourcePath.replace(/\\/g, '/')
  const normalized = path.toLowerCase()

  if (isFollowersPath(normalized)) {
    const newFollowers = getEventRecords(value)
      .map(record => readPerson(record))
      .filter((person): person is FollowPerson => person !== null)
    data.followers = [...(data.followers ?? []), ...newFollowers]
  } else if (isFollowingPath(normalized)) {
    const followingRecords = isRecord(value) ? value.relationships_following : value
    const newFollowing = getEventRecords(followingRecords)
      .map(record => readPerson(record))
      .filter((person): person is FollowPerson => person !== null)
    data.following = [...(data.following ?? []), ...newFollowing]
  } else if (normalized.endsWith('/pending_follow_requests.json')) {
    data.pendingRequests = getEventRecords(value)
      .map(record => {
        if (!isRecord(record)) return null
        const timestamp = getRecordTimestamp(record)
        const person = readPerson({
          title: getLabelValue(record, /username|user name|kullan.*ad/),
          string_list_data: [],
        }, timestamp === null ? null : timestamp / 1000)
        if (!person) return null
        return person
      })
      .filter((person): person is FollowPerson => person !== null)
  } else if (normalized.endsWith('/recent_follow_requests.json')) {
    data.recentRequests = getEventRecords(value)
      .map(record => {
        if (!isRecord(record)) return null
        const username = getLabelValue(record, /username|user name|kullan.*ad/)
        if (!username || !/^[a-zA-Z0-9._]{1,30}$/.test(username)) return null
        const timestamp = getRecordTimestamp(record)
        return {
          username,
          profileUrl: safeInstagramProfile(username),
          timestamp,
        }
      })
      .filter((person): person is FollowPerson => person !== null)
  } else if (normalized.endsWith('/recently_unfollowed_profiles.json')) {
    data.recentlyUnfollowed = getEventRecords(value)
      .map(record => {
        if (!isRecord(record)) return null
        const username = getLabelValue(record, /username|user name|kullan.*ad/)
        if (!username || !/^[a-zA-Z0-9._]{1,30}$/.test(username)) return null
        const timestamp = getRecordTimestamp(record)
        return {
          username,
          profileUrl: safeInstagramProfile(username),
          timestamp,
        }
      })
      .filter((person): person is FollowPerson => person !== null)
  }

  const source = getActivitySource(normalized)
  if (!source) return

  if (!data.activitySources.includes(path)) data.activitySources.push(path)
  const records = getEventRecords(value)
  records.forEach((item, index) => {
    if (!isRecord(item)) return
    const { summary, href } = collectActivityText(item)
    const timestamp = getRecordTimestamp(item)
    data.activities.push({
      id: `${path}:${index}`,
      occurredAt: timestamp,
      action: source.action,
      summary,
      category: source.category,
      sourcePath: path,
      ...(href ? { href } : {}),
    })
  })
}
