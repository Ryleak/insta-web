export type UnfollowStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'cooling_down'
  | 'completed'
  | 'stopped'
  | 'error'

export interface UnfollowSettings {
  minDelaySec: number
  maxDelaySec: number
  batchSize: number
  batchPauseSec: number
}

export interface UnfollowLogEntry {
  id: string
  time: number
  level: 'info' | 'success' | 'warn' | 'error'
  username: string | null
  message: string
}

export interface UnfollowSkippedItem {
  username: string
  reason: string
}

export type UnfollowMode = 'unfollow' | 'cancel-request'

export interface UnfollowJobState {
  status: UnfollowStatus
  mode?: UnfollowMode
  queue: string[]
  currentIndex: number
  currentUsername: string | null
  succeeded: string[]
  skipped: UnfollowSkippedItem[]
  failed: UnfollowSkippedItem[]
  nextActionAt: number | null
  waitReason: 'delay' | 'cooldown' | null
  settings: UnfollowSettings
  lastError: string | null
  startedAt: number | null
  finishedAt: number | null
  logs: UnfollowLogEntry[]
}

export type DelayPresetKey = 'safe' | 'balanced' | 'fast'

export const DELAY_PRESETS: Record<DelayPresetKey, UnfollowSettings> = {
  safe: { minDelaySec: 6, maxDelaySec: 12, batchSize: 8, batchPauseSec: 120 },
  balanced: { minDelaySec: 5, maxDelaySec: 10, batchSize: 10, batchPauseSec: 90 },
  fast: { minDelaySec: 3, maxDelaySec: 6, batchSize: 15, batchPauseSec: 60 },
}

export const CHROME_WEB_STORE_URL = 'https://chromewebstore.google.com/detail/insta-web-follow-manager/panpfkdoempckpegdfpdcgbglkgopkah'

const APP_SOURCE = 'insta-web-app'
const EXT_SOURCE = 'insta-web-extension'

export type SyncStatus = 'idle' | 'scanning' | 'completed' | 'stopped' | 'error'
export type SyncMode = 'fast' | 'full'

export interface LiveSyncUser {
  username: string
  fullName: string
  isPrivate: boolean
  isVerified: boolean
  followsViewer?: boolean
}

export interface LiveSyncState {
  status: SyncStatus
  mode: SyncMode
  phase: 'following' | 'followers' | null
  loadedFollowing: number
  loadedFollowers: number
  totalExpected: number | null
  following: LiveSyncUser[]
  followers: LiveSyncUser[] | null
  notFollowingBack: LiveSyncUser[]
  notFollowedBack?: LiveSyncUser[] | null
  mutual: LiveSyncUser[]
  syncedAt: number | null
  lastError: string | null
  message: string | null
}

interface CommandResponse {
  ok: boolean
  error?: string | null
  state?: UnfollowJobState | null
  syncState?: LiveSyncState | null
}

let reqSeq = 0

function sendExtensionCommand(type: string, payload?: unknown, timeoutMs = 4000): Promise<CommandResponse> {
  if (typeof window === 'undefined') {
    return Promise.resolve({ ok: false, error: 'Window unavailable' })
  }

  const requestId = `req-${Date.now()}-${++reqSeq}`

  return new Promise((resolve) => {
    let settled = false
    const timer = window.setTimeout(() => {
      if (settled) return
      settled = true
      window.removeEventListener('message', onMessage)
      resolve({ ok: false, error: 'Eklenti yanıt vermedi.' })
    }, timeoutMs)

    function onMessage(event: MessageEvent) {
      if (event.source !== window) return
      const data = event.data as Record<string, unknown> | null
      if (!data || data.source !== EXT_SOURCE) return
      if (data.requestId !== requestId) return
      if (data.type !== 'PONG' && data.type !== 'COMMAND_RESULT') return

      settled = true
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      resolve({
        ok: Boolean(data.ok),
        error: typeof data.error === 'string' ? data.error : null,
        state: (data.state as UnfollowJobState | null | undefined) ?? null,
        syncState: (data.syncState as LiveSyncState | null | undefined) ?? null,
      })
    }

    window.addEventListener('message', onMessage)
    window.postMessage(
      {
        source: APP_SOURCE,
        type,
        payload,
        requestId,
      },
      window.location.origin,
    )
  })
}

export function subscribeExtensionEvents(handlers: {
  onReady: () => void
  onState: (state: UnfollowJobState) => void
  onSyncState?: (syncState: LiveSyncState) => void
}): () => void {
  if (typeof window === 'undefined') return () => {}

  function onMessage(event: MessageEvent) {
    if (event.source !== window) return
    const data = event.data as Record<string, unknown> | null
    if (!data || data.source !== EXT_SOURCE) return

    if (data.type === 'EXTENSION_READY') {
      handlers.onReady()
      return
    }
    if (data.type === 'STATE' && data.state) {
      handlers.onState(data.state as UnfollowJobState)
      return
    }
    if (data.type === 'SYNC_STATE' && data.syncState && handlers.onSyncState) {
      handlers.onSyncState(data.syncState as LiveSyncState)
    }
  }

  window.addEventListener('message', onMessage)
  return () => window.removeEventListener('message', onMessage)
}

export function pingExtension(): Promise<CommandResponse> {
  return sendExtensionCommand('PING', undefined, 1500)
}

export function startUnfollowJob(
  usernames: string[],
  settings: UnfollowSettings,
  mode: UnfollowMode = 'unfollow',
): Promise<CommandResponse> {
  return sendExtensionCommand('START_UNFOLLOW', { usernames, settings, mode })
}

export function pauseUnfollowJob(): Promise<CommandResponse> {
  return sendExtensionCommand('PAUSE_UNFOLLOW')
}

export function resumeUnfollowJob(): Promise<CommandResponse> {
  return sendExtensionCommand('RESUME_UNFOLLOW')
}

export function stopUnfollowJob(): Promise<CommandResponse> {
  return sendExtensionCommand('STOP_UNFOLLOW')
}

export function resetUnfollowJob(): Promise<CommandResponse> {
  return sendExtensionCommand('RESET_STATE')
}

export function openInstagramTab(): Promise<CommandResponse> {
  return sendExtensionCommand('OPEN_INSTAGRAM')
}

export function startLiveSync(mode: SyncMode = 'fast'): Promise<CommandResponse> {
  return sendExtensionCommand('START_SYNC', { mode })
}

export function stopLiveSync(): Promise<CommandResponse> {
  return sendExtensionCommand('STOP_SYNC')
}
