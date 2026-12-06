export type InteractionType =
  | 'liked-post'
  | 'liked-comment'
  | 'comment'
  | 'story-view'
  | 'story-like'
  | 'story-poll'
  | 'story-question'
  | 'story-quiz'
  | 'story-emoji-slider'
  | 'story-reaction'

export interface InteractionRecord {
  id: string
  occurredAt: number | null
  interactionType: InteractionType
  action: string
  summary: string
  category: string
  sourcePath: string
  href?: string
}

export interface Phase3Data {
  interactions: InteractionRecord[]
  interactionSources: string[]
}

interface InteractionSource {
  type: InteractionType
  action: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function repairUtf8Mojibake(value: string): string {
  if (!/[ÃÄÅ]/.test(value) || Array.from(value).some(character => character.charCodeAt(0) > 0xff)) return value
  const bytes = Uint8Array.from(Array.from(value, character => character.charCodeAt(0)))
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return value
  }
}

function normalizeLabel(value: string): string {
  return repairUtf8Mojibake(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .toLowerCase()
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

function getRecords(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (!isRecord(value)) return []
  for (const nested of Object.values(value)) {
    if (Array.isArray(nested)) return nested
  }
  return []
}

function getInteractionSource(path: string): InteractionSource | null {
  const normalized = path.toLowerCase().replace(/\\/g, '/')
  if (/(?:^|\/)your_instagram_activity\/likes\/liked_posts\.json$/.test(normalized)) {
    return { type: 'liked-post', action: 'Gönderiyi beğendi' }
  }
  if (/(?:^|\/)your_instagram_activity\/likes\/liked_comments\.json$/.test(normalized)) {
    return { type: 'liked-comment', action: 'Yorumu beğendi' }
  }
  if (/(?:^|\/)your_instagram_activity\/comments\/[^/]+\.json$/.test(normalized)) {
    return { type: 'comment', action: 'Yorum yaptı' }
  }

  const storyActions: Record<string, InteractionSource> = {
    'stories_viewed.json': { type: 'story-view', action: 'Hikayeyi görüntüledi' },
    'story_likes.json': { type: 'story-like', action: 'Hikayeyi beğendi' },
    'polls.json': { type: 'story-poll', action: 'Hikaye anketine yanıt verdi' },
    'questions.json': { type: 'story-question', action: 'Hikaye sorusuna yanıt verdi' },
    'quizzes.json': { type: 'story-quiz', action: 'Hikaye testine yanıt verdi' },
    'emoji_sliders.json': { type: 'story-emoji-slider', action: 'Hikaye emoji kaydırıcısına yanıt verdi' },
    'story_reaction_sticker_reactions.json': { type: 'story-reaction', action: 'Hikaye çıkartmasına tepki verdi' },
  }
  if (!/(?:^|\/)your_instagram_activity\/story_interactions\//.test(normalized)) return null
  const fileName = normalized.slice(normalized.lastIndexOf('/') + 1)
  return storyActions[fileName] ?? null
}

function getRecordTimestamp(record: Record<string, unknown>): number | null {
  const direct = normalizeTimestamp(record.timestamp)
  if (direct !== null) return direct

  const stringList = record.string_list_data
  if (Array.isArray(stringList)) {
    for (const item of stringList) {
      if (isRecord(item)) {
        const timestamp = normalizeTimestamp(item.timestamp)
        if (timestamp !== null) return timestamp
      }
    }
  }

  const stringMap = record.string_map_data
  if (isRecord(stringMap)) {
    for (const [label, item] of Object.entries(stringMap)) {
      if (!isRecord(item) || !/(time|date|tarih|zaman)/.test(normalizeLabel(label))) continue
      const timestamp = normalizeTimestamp(item.timestamp)
      if (timestamp !== null) return timestamp
      const textTimestamp = getString(item.value)
      if (textTimestamp) {
        const parsed = Date.parse(textTimestamp)
        if (Number.isFinite(parsed)) return parsed
      }
    }
  }

  return null
}

function collectInteractionText(record: Record<string, unknown>): { summary: string; href?: string } {
  const details: string[] = []
  let href: string | undefined

  function add(label: string, value: unknown, candidateHref?: unknown) {
    const text = getString(value)
    const target = getString(candidateHref)
    const normalizedLabel = normalizeLabel(label)
    if (target) href ??= safeExternalUrl(target)
    if (!text) return
    if (/url|internet|link|baglanti/.test(normalizedLabel) || /^https?:\/\//i.test(text)) {
      href ??= safeExternalUrl(target ?? text)
      return
    }
    const repairedLabel = repairUtf8Mojibake(label)
    const detail = `${repairedLabel}: ${text}`
    if (!details.includes(detail)) details.push(detail)
  }

  if (Array.isArray(record.label_values)) {
    for (const item of record.label_values) {
      if (isRecord(item)) add(getString(item.label) ?? 'Arşiv bilgisi', item.value, item.href)
    }
  }

  if (isRecord(record.string_map_data)) {
    for (const [label, item] of Object.entries(record.string_map_data)) {
      if (isRecord(item)) add(label, item.value, item.href)
    }
  }

  if (Array.isArray(record.string_list_data)) {
    for (const item of record.string_list_data) {
      if (isRecord(item)) add('Hesap veya içerik', item.value, item.href)
    }
  }

  add('Başlık', record.title)

  return {
    summary: details.slice(0, 5).join(' · ') || 'Bu etkileşim için ek ayrıntı arşivde bulunmuyor.',
    ...(href ? { href } : {}),
  }
}

export function createPhase3Data(): Phase3Data {
  return { interactions: [], interactionSources: [] }
}

export function consumePhase3Json(data: Phase3Data, sourcePath: string, value: unknown): void {
  const path = sourcePath.replace(/\\/g, '/')
  const source = getInteractionSource(path)
  if (!source) return
  if (!data.interactionSources.includes(path)) data.interactionSources.push(path)

  getRecords(value).forEach((item, index) => {
    if (!isRecord(item)) return
    const { summary, href } = collectInteractionText(item)
    data.interactions.push({
      id: `${path}:${index}`,
      occurredAt: getRecordTimestamp(item),
      interactionType: source.type,
      action: source.action,
      summary,
      category: 'your_instagram_activity',
      sourcePath: path,
      ...(href ? { href } : {}),
    })
  })
}
