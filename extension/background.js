// Insta Web — Auto Unfollow Bridge (Manifest V3 Service Worker)
// Manages the unfollow queue, randomized delays, batch cooldowns, and Instagram tab execution.

const DEFAULT_SETTINGS = {
  minDelaySec: 5,
  maxDelaySec: 10,
  batchSize: 10,
  batchPauseSec: 90,
}

const MAX_LOGS = 80
const INSTA_WEB_URLS = [
  'http://localhost/*',
  'http://127.0.0.1/*',
  'https://ryleak.github.io/insta-web/*',
]

let state = createInitialState()
let runToken = 0
let stopRequested = false
let pauseRequested = false

function createInitialState() {
  return {
    status: 'idle', // idle | running | paused | cooling_down | completed | stopped | error
    mode: 'unfollow', // unfollow | cancel-request
    queue: [],
    currentIndex: 0,
    currentUsername: null,
    succeeded: [],
    skipped: [],
    failed: [],
    nextActionAt: null,
    waitReason: null, // 'delay' | 'cooldown' | null
    settings: { ...DEFAULT_SETTINGS },
    lastError: null,
    startedAt: null,
    finishedAt: null,
    logs: [],
  }
}

function clampNumber(value, min, max, fallback) {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

function sanitizeSettings(raw) {
  const minDelaySec = clampNumber(raw?.minDelaySec, 2, 120, DEFAULT_SETTINGS.minDelaySec)
  const maxDelaySec = Math.max(
    minDelaySec,
    clampNumber(raw?.maxDelaySec, minDelaySec, 180, Math.max(minDelaySec, DEFAULT_SETTINGS.maxDelaySec)),
  )
  const batchSize = clampNumber(raw?.batchSize, 1, 50, DEFAULT_SETTINGS.batchSize)
  const batchPauseSec = clampNumber(raw?.batchPauseSec, 10, 600, DEFAULT_SETTINGS.batchPauseSec)
  return { minDelaySec, maxDelaySec, batchSize, batchPauseSec }
}

function sanitizeUsernames(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const clean = []
  for (const item of list) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    if (!/^[a-zA-Z0-9._]{1,30}$/.test(trimmed)) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    clean.push(trimmed)
  }
  return clean
}

function pushLog(level, message, username = null) {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    time: Date.now(),
    level, // info | success | warn | error
    username,
    message,
  }
  state.logs = [entry, ...state.logs].slice(0, MAX_LOGS)
}

function snapshotState() {
  return {
    ...state,
    queue: [...state.queue],
    succeeded: [...state.succeeded],
    skipped: [...state.skipped],
    failed: [...state.failed],
    settings: { ...state.settings },
    logs: [...state.logs],
  }
}

async function broadcastState() {
  const payload = { type: 'UNFOLLOW_STATE', state: snapshotState() }

  // Notify popup or other extension views (ignore if none open).
  try {
    await chrome.runtime.sendMessage(payload)
  } catch {
    // No extension UI page open.
  }

  // Notify all open Insta Web tabs.
  try {
    const tabs = await chrome.tabs.query({ url: INSTA_WEB_URLS })
    for (const tab of tabs) {
      if (typeof tab.id !== 'number') continue
      chrome.tabs.sendMessage(tab.id, payload).catch(() => {})
    }
  } catch {
    // Ignore tab query errors.
  }
}

async function findInstagramTab() {
  const tabs = await chrome.tabs.query({ url: 'https://www.instagram.com/*' })
  if (!tabs.length) return null
  return tabs.find((t) => t.active && t.status === 'complete')
    ?? tabs.find((t) => t.status === 'complete')
    ?? tabs[0]
}

// Executed in the MAIN world of an active https://www.instagram.com/* tab so
// same-origin cookies, CSRF token, and browser headers match Instagram's own web client.
async function executeUnfollowInInstagramTab(username, mode) {
  function readCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`))
    return match ? decodeURIComponent(match[1]) : null
  }

  const csrfToken = readCookie('csrftoken')
  const dsUserId = readCookie('ds_user_id')
  if (!csrfToken || !dsUserId) {
    return {
      outcome: 'fatal',
      code: 'NOT_LOGGED_IN',
      reason: 'Instagram oturumu bulunamadı. instagram.com sekmesinde giriş yapıp tekrar dene.',
    }
  }

  const baseHeaders = {
    'x-csrftoken': csrfToken,
    'x-ig-app-id': '936619743392459',
    'x-requested-with': 'XMLHttpRequest',
  }

  function classifyErrorResponse(status, body) {
    const msg = typeof body?.message === 'string' ? body.message.toLowerCase() : ''
    if (status === 429 || body?.spam === true || msg.includes('wait a few minutes') || msg.includes('rate')) {
      return {
        outcome: 'fatal',
        code: 'RATE_LIMITED',
        reason: 'Instagram hız sınırı (429 / spam uyarısı) tespit edildi. Hesap güvenliği için işlem durduruldu.',
      }
    }
    if (status === 401 || msg.includes('login_required')) {
      return {
        outcome: 'fatal',
        code: 'LOGIN_REQUIRED',
        reason: 'Instagram oturumu sonlanmış (login_required). Yeniden giriş yapmalısın.',
      }
    }
    if (msg.includes('checkpoint_required') || msg.includes('challenge_required') || body?.challenge) {
      return {
        outcome: 'fatal',
        code: 'CHALLENGE_REQUIRED',
        reason: 'Instagram güvenlik doğrulaması (challenge) istedi. İşlem durduruldu.',
      }
    }
    if (msg.includes('feedback_required') || body?.feedback_title) {
      return {
        outcome: 'fatal',
        code: 'ACTION_BLOCKED',
        reason: `Instagram geçici işlem engeli uyguladı (${body?.feedback_title || 'feedback_required'}). İşlem durduruldu.`,
      }
    }
    return null
  }

  async function safeJson(res) {
    try {
      return await res.json()
    } catch {
      return null
    }
  }

  // Step 1: Resolve username -> numeric userId
  let userId = null
  let alreadyNotFollowing = false

  try {
    const profileRes = await fetch(
      `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`,
      {
        method: 'GET',
        credentials: 'include',
        headers: baseHeaders,
      },
    )
    const profileBody = await safeJson(profileRes)
    const fatal = classifyErrorResponse(profileRes.status, profileBody)
    if (fatal) return fatal

    if (profileRes.ok && profileBody?.data?.user?.id) {
      const user = profileBody.data.user
      userId = String(user.id)
      if (user.followed_by_viewer === false && user.requested_by_viewer === false) {
        alreadyNotFollowing = true
      }
    }
  } catch (err) {
    return {
      outcome: 'failed',
      reason: `Profil bilgisi alınamadı: ${err instanceof Error ? err.message : String(err)}`,
    }
  }

  if (alreadyNotFollowing) {
    return {
      outcome: 'skipped',
      reason: mode === 'cancel-request' ? 'Bekleyen takip isteği yok' : 'Zaten takip edilmiyor',
    }
  }

  // Fallback lookup via topsearch if web_profile_info didn't return a user ID
  if (!userId) {
    try {
      const searchRes = await fetch(
        `https://www.instagram.com/api/v1/web/search/topsearch/?context=blended&query=${encodeURIComponent(username)}`,
        {
          method: 'GET',
          credentials: 'include',
          headers: baseHeaders,
        },
      )
      const searchBody = await safeJson(searchRes)
      const fatal = classifyErrorResponse(searchRes.status, searchBody)
      if (fatal) return fatal

      const users = Array.isArray(searchBody?.users) ? searchBody.users : []
      const exact = users.find(
        (entry) => entry?.user?.username && entry.user.username.toLowerCase() === username.toLowerCase(),
      )
      if (exact?.user?.pk) {
        userId = String(exact.user.pk)
      }
    } catch {
      // Ignore fallback error and report not found below.
    }
  }

  if (!userId) {
    return {
      outcome: 'skipped',
      reason: 'Hesap bulunamadı (silinmiş veya kullanıcı adı değişmiş olabilir)',
    }
  }

  // Step 2: Send unfollow POST request
  const endpoints = [
    `https://www.instagram.com/api/v1/friendships/destroy/${encodeURIComponent(userId)}/`,
    `https://www.instagram.com/web/friendships/${encodeURIComponent(userId)}/unfollow/`,
  ]

  for (let i = 0; i < endpoints.length; i += 1) {
    const endpoint = endpoints[i]
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...baseHeaders,
          'content-type': 'application/x-www-form-urlencoded',
        },
      })
      const body = await safeJson(res)
      const fatal = classifyErrorResponse(res.status, body)
      if (fatal) return fatal

      if (res.status === 404 && i === 0) {
        continue
      }

      if (
        res.ok && (
          body?.status === 'ok'
          || body?.friendship_status?.following === false
          || body?.friendship_status?.outgoing_request === false
        )
      ) {
        return { outcome: 'succeeded', userId }
      }

      return {
        outcome: 'failed',
        reason: body?.message ? `Instagram hatası: ${body.message}` : `HTTP ${res.status}`,
      }
    } catch (err) {
      if (i === 0) continue
      return {
        outcome: 'failed',
        reason: `İstek başarısız: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }

  return { outcome: 'failed', reason: 'Bilinmeyen hata' }
}

function randomDelayMs(minSec, maxSec) {
  const minMs = minSec * 1000
  const maxMs = maxSec * 1000
  return Math.round(minMs + Math.random() * (maxMs - minMs))
}

async function interruptibleWait(ms, activeRunToken, waitReason) {
  const endAt = Date.now() + ms
  state.nextActionAt = endAt
  state.waitReason = waitReason
  if (waitReason === 'cooldown') {
    state.status = 'cooling_down'
  }
  await broadcastState()

  let lastKeepAlive = Date.now()
  while (Date.now() < endAt) {
    if (stopRequested || runToken !== activeRunToken) {
      state.nextActionAt = null
      state.waitReason = null
      return false
    }

    if (pauseRequested) {
      const remaining = Math.max(0, endAt - Date.now())
      state.status = 'paused'
      state.nextActionAt = null
      await broadcastState()
      const resumed = await waitWhilePaused(activeRunToken)
      if (!resumed) return false
      // Resume remaining wait time cleanly
      return interruptibleWait(remaining, activeRunToken, waitReason)
    }

    // Keep MV3 service worker alive during long cooldowns
    if (Date.now() - lastKeepAlive >= 15000) {
      lastKeepAlive = Date.now()
      chrome.runtime.getPlatformInfo().catch(() => {})
    }

    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  state.nextActionAt = null
  state.waitReason = null
  if (state.status === 'cooling_down') {
    state.status = 'running'
  }
  return true
}

async function waitWhilePaused(activeRunToken) {
  let lastKeepAlive = Date.now()
  while (pauseRequested) {
    if (stopRequested || runToken !== activeRunToken) {
      return false
    }
    if (Date.now() - lastKeepAlive >= 15000) {
      lastKeepAlive = Date.now()
      chrome.runtime.getPlatformInfo().catch(() => {})
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  if (stopRequested || runToken !== activeRunToken) return false
  state.status = 'running'
  await broadcastState()
  return true
}

async function runQueue(activeRunToken) {
  let processedInBatch = 0

  while (state.currentIndex < state.queue.length) {
    if (stopRequested || runToken !== activeRunToken) {
      state.status = 'stopped'
      state.currentUsername = null
      state.nextActionAt = null
      state.waitReason = null
      state.finishedAt = Date.now()
      pushLog('warn', 'İşlem kullanıcı tarafından durduruldu.')
      await broadcastState()
      return
    }

    if (pauseRequested) {
      state.status = 'paused'
      state.nextActionAt = null
      await broadcastState()
      const resumed = await waitWhilePaused(activeRunToken)
      if (!resumed) continue
    }

    const tab = await findInstagramTab()
    if (!tab || typeof tab.id !== 'number') {
      state.status = 'error'
      state.lastError = 'Açık bir instagram.com sekmesi bulunamadı. Instagram’ı açıp giriş yaptıktan sonra tekrar dene.'
      state.currentUsername = null
      state.nextActionAt = null
      state.waitReason = null
      state.finishedAt = Date.now()
      pushLog('error', state.lastError)
      await broadcastState()
      return
    }

    const username = state.queue[state.currentIndex]
    state.currentUsername = username
    state.status = 'running'
    await broadcastState()

    let result
    try {
      const injected = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: executeUnfollowInInstagramTab,
        args: [username, state.mode],
      })
      result = injected?.[0]?.result ?? { outcome: 'failed', reason: 'Sekmeden yanıt alınamadı.' }
    } catch (err) {
      result = {
        outcome: 'failed',
        reason: `Instagram sekmesine erişilemedi: ${err instanceof Error ? err.message : String(err)}`,
      }
    }

    if (result.outcome === 'fatal') {
      state.status = 'error'
      state.lastError = result.reason
      state.currentUsername = null
      state.nextActionAt = null
      state.waitReason = null
      state.finishedAt = Date.now()
      pushLog('error', result.reason, username)
      await broadcastState()
      return
    }

    if (result.outcome === 'succeeded') {
      state.succeeded.push(username)
      processedInBatch += 1
      pushLog(
        'success',
        state.mode === 'cancel-request'
          ? `@${username} takip isteği iptal edildi.`
          : `@${username} takipten çıkarıldı.`,
        username,
      )
    } else if (result.outcome === 'skipped') {
      state.skipped.push({ username, reason: result.reason })
      pushLog('info', `@${username} atlandı: ${result.reason}`, username)
    } else {
      state.failed.push({ username, reason: result.reason })
      processedInBatch += 1
      pushLog('warn', `@${username} çıkarılamadı: ${result.reason}`, username)
    }

    state.currentIndex += 1
    await broadcastState()

    // Wait before next account if there are more items in the queue
    if (state.currentIndex < state.queue.length) {
      if (processedInBatch >= state.settings.batchSize) {
        processedInBatch = 0
        const jitterSec = Math.round(Math.random() * 5)
        const pauseSec = state.settings.batchPauseSec + jitterSec
        pushLog('info', `${state.settings.batchSize} işlem tamamlandı — ${pauseSec} sn güvenlik molası veriliyor.`)
        const ok = await interruptibleWait(pauseSec * 1000, activeRunToken, 'cooldown')
        if (!ok) continue
      } else {
        const delayMs = randomDelayMs(state.settings.minDelaySec, state.settings.maxDelaySec)
        const ok = await interruptibleWait(delayMs, activeRunToken, 'delay')
        if (!ok) continue
      }
    }
  }

  state.status = 'completed'
  state.currentUsername = null
  state.nextActionAt = null
  state.waitReason = null
  state.finishedAt = Date.now()
  pushLog(
    'success',
    `Tamamlandı: ${state.succeeded.length} çıkarıldı, ${state.skipped.length} atlandı, ${state.failed.length} hata.`,
  )
  await broadcastState()
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message?.type

  if (type === 'GET_STATE') {
    sendResponse({ ok: true, state: snapshotState() })
    return false
  }

  if (type === 'OPEN_INSTAGRAM') {
    findInstagramTab()
      .then((existing) => {
        if (existing && typeof existing.id === 'number') {
          return chrome.tabs.update(existing.id, { active: true })
        }
        return chrome.tabs.create({ url: 'https://www.instagram.com/' })
      })
      .then(() => sendResponse({ ok: true, state: snapshotState() }))
      .catch((err) => sendResponse({ ok: false, error: String(err), state: snapshotState() }))
    return true
  }

  if (type === 'START_UNFOLLOW') {
    if (state.status === 'running' || state.status === 'cooling_down' || state.status === 'paused') {
      sendResponse({ ok: false, error: 'Zaten devam eden bir işlem var.', state: snapshotState() })
      return false
    }

    const usernames = sanitizeUsernames(message?.payload?.usernames)
    if (!usernames.length) {
      sendResponse({ ok: false, error: 'Geçerli kullanıcı seçilmedi.', state: snapshotState() })
      return false
    }

    findInstagramTab()
      .then((tab) => {
        if (!tab) {
          sendResponse({
            ok: false,
            error: 'Açık bir instagram.com sekmesi bulunamadı. Önce Instagram’ı açıp giriş yap.',
            state: snapshotState(),
          })
          return
        }

        const settings = sanitizeSettings(message?.payload?.settings)
        const mode = message?.payload?.mode === 'cancel-request' ? 'cancel-request' : 'unfollow'
        runToken += 1
        stopRequested = false
        pauseRequested = false

        state = {
          ...createInitialState(),
          status: 'running',
          mode,
          queue: usernames,
          settings,
          startedAt: Date.now(),
        }
        pushLog(
          'info',
          `${usernames.length} hesap için ${mode === 'cancel-request' ? 'istek iptali' : 'takipten çıkarma'} başlatıldı (${settings.minDelaySec}–${settings.maxDelaySec} sn aralık, her ${settings.batchSize} kişide ${settings.batchPauseSec} sn mola).`,
        )

        void broadcastState()
        void runQueue(runToken)
        sendResponse({ ok: true, state: snapshotState() })
      })
      .catch((err) => {
        sendResponse({ ok: false, error: String(err), state: snapshotState() })
      })
    return true
  }

  if (type === 'PAUSE_UNFOLLOW') {
    if (state.status === 'running' || state.status === 'cooling_down') {
      pauseRequested = true
      pushLog('info', 'İşlem duraklatılıyor…')
      void broadcastState()
      sendResponse({ ok: true, state: snapshotState() })
    } else {
      sendResponse({ ok: false, error: 'Duraklatılacak aktif işlem yok.', state: snapshotState() })
    }
    return false
  }

  if (type === 'RESUME_UNFOLLOW') {
    if (state.status === 'paused') {
      pauseRequested = false
      pushLog('info', 'İşleme devam ediliyor.')
      void broadcastState()
      sendResponse({ ok: true, state: snapshotState() })
    } else {
      sendResponse({ ok: false, error: 'Duraklatılmış işlem yok.', state: snapshotState() })
    }
    return false
  }

  if (type === 'STOP_UNFOLLOW') {
    if (state.status === 'running' || state.status === 'cooling_down' || state.status === 'paused') {
      stopRequested = true
      pauseRequested = false
      sendResponse({ ok: true, state: snapshotState() })
    } else {
      sendResponse({ ok: false, error: 'Durdurulacak aktif işlem yok.', state: snapshotState() })
    }
    return false
  }

  if (type === 'RESET_STATE') {
    if (state.status === 'running' || state.status === 'cooling_down' || state.status === 'paused') {
      sendResponse({ ok: false, error: 'Önce aktif işlemi durdur.', state: snapshotState() })
      return false
    }
    state = createInitialState()
    void broadcastState()
    sendResponse({ ok: true, state: snapshotState() })
    return false
  }

  return false
})
