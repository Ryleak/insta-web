export type MessageCategory = 'inbox' | 'requests' | 'broadcast' | 'scheduled'
export type MessageAttachmentKind = 'photo' | 'video' | 'audio'

export interface MessageAttachment {
  id: string
  kind: MessageAttachmentKind
  path: string | null
  name: string | null
}

export interface SharedMessageContent {
  text: string
  href?: string
}

export interface DirectMessage {
  id: string
  sender: string | null
  timestamp: number | null
  content: string | null
  attachments: MessageAttachment[]
  sharedContent?: SharedMessageContent
}

export interface MessageThread {
  id: string
  category: MessageCategory
  title: string | null
  participants: string[]
  isPending: boolean
  sourcePaths: string[]
  messages: DirectMessage[]
  lastMessageAt: number | null
}

export interface Phase4Data {
  threads: MessageThread[]
  sources: string[]
  attachmentPaths: string[]
  attachments: MessageAttachmentFile[]
}

export interface MessageAttachmentFile {
  path: string
  blob: Blob
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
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

function getDisplayString(value: unknown): string | null {
  const text = getString(value)
  return text === null ? null : repairUtf8Mojibake(text)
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

function normalizeAttachmentPath(path: string): string | null {
  if (!path || path.includes('\0')) return null
  const normalized = path.replace(/\\/g, '/')
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return null
  const segments = normalized.split('/')
  if (segments.some(segment => segment === '..' || segment === '.')) return null
  return segments.filter(Boolean).join('/')
}

export function getMessageSourceCategory(path: string): MessageCategory | null {
  const normalized = path.replace(/\\/g, '/')
  if (/(?:^|\/)your_instagram_activity\/messages\/your_scheduled_chat_notifications\.json$/i.test(normalized)) {
    return 'scheduled'
  }
  const match = normalized.match(
    /(?:^|\/)your_instagram_activity\/messages\/(inbox|message_requests|broadcast|scheduled|scheduled_messages|scheduled_notifications)\/.+\/message_\d+\.json$/i,
  )
  if (!match) return null
  if (match[1].toLowerCase() === 'message_requests') return 'requests'
  if (match[1].toLowerCase().startsWith('scheduled')) return 'scheduled'
  if (match[1].toLowerCase() === 'broadcast') return 'broadcast'
  return 'inbox'
}

function getMessageAttachments(
  message: Record<string, unknown>,
  messageId: string,
): MessageAttachment[] {
  const attachments: MessageAttachment[] = []
  const fields: Array<{ key: string; kind: MessageAttachmentKind }> = [
    { key: 'photos', kind: 'photo' },
    { key: 'videos', kind: 'video' },
    { key: 'audio_files', kind: 'audio' },
  ]

  for (const { key, kind } of fields) {
    const values = message[key]
    if (!Array.isArray(values)) continue
    values.forEach((value, index) => {
      if (!isRecord(value)) return
      const uri = getString(value.uri)
      const path = uri ? normalizeAttachmentPath(uri) : null
      const name = uri ? repairUtf8Mojibake(uri.replace(/\\/g, '/').split('/').pop() || '') || null : null
      attachments.push({
        id: `${messageId}:${key}:${index}`,
        kind,
        path,
        name,
      })
    })
  }

  return attachments
}

function getSharedContent(message: Record<string, unknown>): SharedMessageContent | undefined {
  if (!isRecord(message.share)) return undefined
  const share = message.share
  const text = [
    getDisplayString(share.share_text),
    getDisplayString(share.profile_share_name),
    getDisplayString(share.profile_share_username),
    getDisplayString(share.original_content_owner),
  ].find((value): value is string => value !== null)
  const href = getString(share.link)
  const safeHref = href ? safeExternalUrl(href) : undefined
  if (!text && !safeHref) return undefined
  return {
    text: text ?? 'Paylaşılan içerik',
    ...(safeHref ? { href: safeHref } : {}),
  }
}

function getParticipants(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const participants = value.flatMap(item => {
    if (typeof item === 'string') return item.trim() ? [repairUtf8Mojibake(item.trim())] : []
    if (!isRecord(item)) return []
    const name = getDisplayString(item.username) ?? getDisplayString(item.name)
    return name ? [name.trim()] : []
  })
  return Array.from(new Set(participants))
}

export function createPhase4Data(): Phase4Data {
  return {
    threads: [],
    sources: [],
    attachmentPaths: [],
    attachments: [],
  }
}

export function consumePhase4Json(data: Phase4Data, sourcePath: string, value: unknown): void {
  const category = getMessageSourceCategory(sourcePath)
  if (!category || !isRecord(value)) return

  const normalizedPath = sourcePath.replace(/\\/g, '/')
  if (!data.sources.includes(normalizedPath)) data.sources.push(normalizedPath)
  const isScheduledNotification = /(?:^|\/)your_instagram_activity\/messages\/your_scheduled_chat_notifications\.json$/i.test(normalizedPath)
  const threadId = isScheduledNotification
    ? 'scheduled-notifications'
    : normalizedPath.slice(0, normalizedPath.lastIndexOf('/')).toLocaleLowerCase('en-US')
  let thread = data.threads.find(item => item.id === threadId)

  if (!thread) {
    thread = {
      id: threadId,
      category,
      title: isScheduledNotification ? 'Zamanlanmış bildirimler' : getDisplayString(value.title),
      participants: getParticipants(value.participants),
      isPending: value.is_pending === true,
      sourcePaths: [],
      messages: [],
      lastMessageAt: null,
    }
    data.threads.push(thread)
  } else {
    if (!thread.title) thread.title = getDisplayString(value.title)
    thread.participants = Array.from(new Set([...thread.participants, ...getParticipants(value.participants)]))
    thread.isPending ||= value.is_pending === true
  }

  const targetThread = thread
  if (!thread.sourcePaths.includes(normalizedPath)) thread.sourcePaths.push(normalizedPath)
  if (isScheduledNotification) {
    const labels = Array.isArray(value.label_values)
      ? value.label_values.flatMap(item => isRecord(item) ? [getDisplayString(item.title)] : []).filter((item): item is string => item !== null)
      : []
    const timestamp = normalizeTimestamp(value.timestamp)
    targetThread.messages.push({
      id: normalizedPath,
      sender: null,
      timestamp,
      content: labels.length > 0 ? labels.join(' · ') : null,
      attachments: [],
    })
    targetThread.lastMessageAt = timestamp
    return
  }

  if (!Array.isArray(value.messages)) return

  value.messages.forEach((item, index) => {
    if (!isRecord(item)) return
    const messageId = `${normalizedPath}:${index}`
    const attachments = getMessageAttachments(item, messageId)
    for (const attachment of attachments) {
      if (attachment.path && !data.attachmentPaths.includes(attachment.path)) {
        data.attachmentPaths.push(attachment.path)
      }
    }
    const timestamp = normalizeTimestamp(item.timestamp_ms)
    const sharedContent = getSharedContent(item)
    targetThread.messages.push({
      id: messageId,
      sender: getDisplayString(item.sender_name),
      timestamp,
      content: getDisplayString(item.content),
      attachments,
      ...(sharedContent ? { sharedContent } : {}),
    })
    if (timestamp !== null && (targetThread.lastMessageAt === null || timestamp > targetThread.lastMessageAt)) {
      targetThread.lastMessageAt = timestamp
    }
  })
}
