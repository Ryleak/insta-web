// Insta Web — Auto Unfollow Bridge (Manifest V3 Service Worker)
// Navigates an Instagram tab through selected profiles and clicks Instagram's real
// "Following -> Unfollow" or "Requested -> Unfollow" buttons with randomized delays & cooldowns.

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

let syncState = createInitialSyncState()
let syncToken = 0
let syncStopRequested = false

function createInitialSyncState() {
  return {
    status: 'idle', // idle | scanning | completed | stopped | error
    mode: 'fast', // fast | full
    phase: null, // following | followers | null
    loadedFollowing: 0,
    loadedFollowers: 0,
    totalExpected: null,
    following: [],
    followers: null,
    notFollowingBack: [],
    notFollowedBack: null,
    mutual: [],
    syncedAt: null,
    lastError: null,
    message: null,
  }
}

function snapshotSyncState() {
  return {
    ...syncState,
    following: [...syncState.following],
    followers: syncState.followers ? [...syncState.followers] : null,
    notFollowingBack: [...syncState.notFollowingBack],
    notFollowedBack: syncState.notFollowedBack ? [...syncState.notFollowedBack] : null,
    mutual: [...syncState.mutual],
  }
}

async function broadcastSyncState() {
  const payload = { type: 'SYNC_STATE', syncState: snapshotSyncState() }
  try {
    await chrome.runtime.sendMessage(payload)
  } catch {
    // Popup not open.
  }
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

  try {
    await chrome.runtime.sendMessage(payload)
  } catch {
    // Popup not open.
  }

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
  return tabs.find((t) => !t.active && t.status === 'complete')
    ?? tabs.find((t) => t.status === 'complete')
    ?? tabs[0]
}

function navigateTabAndWait(tabId, url, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let settled = false

    const finish = (ok) => {
      if (settled) return
      settled = true
      chrome.tabs.onUpdated.removeListener(onUpdated)
      clearTimeout(timer)
      resolve(ok)
    }

    const onUpdated = (updatedTabId, changeInfo) => {
      if (updatedTabId !== tabId) return
      if (changeInfo.status === 'complete') {
        finish(true)
      }
    }

    const timer = setTimeout(() => finish(true), timeoutMs)
    chrome.tabs.onUpdated.addListener(onUpdated)

    chrome.tabs.update(tabId, { url }).catch(() => finish(false))
  })
}

// Executed inside the Instagram profile page (https://www.instagram.com/{username}/).
// Clicks Instagram's own UI buttons so Instagram's web app sends its real GraphQL mutation.
async function performDomUnfollowInTab(username, mode) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  function normalizeText(value) {
    return (value || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLocaleLowerCase('tr-TR')
  }

  function isVisible(el) {
    if (!el || !(el instanceof HTMLElement)) return false
    const style = window.getComputedStyle(el)
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
    const rect = el.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
  }

  function readCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`))
    return match ? decodeURIComponent(match[1]) : null
  }

  function detectBlockOrChallenge() {
    const path = window.location.pathname.toLowerCase()
    if (path.startsWith('/accounts/login') || document.querySelector('input[name="username"]')) {
      return {
        outcome: 'fatal',
        code: 'NOT_LOGGED_IN',
        reason: 'Instagram oturumu açık değil. instagram.com sekmesinde giriş yapıp tekrar dene.',
      }
    }
    if (path.includes('/challenge') || path.includes('/checkpoint')) {
      return {
        outcome: 'fatal',
        code: 'CHALLENGE_REQUIRED',
        reason: 'Instagram güvenlik doğrulaması (challenge) istedi. İşlem durduruldu.',
      }
    }
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'))
    for (const dialog of dialogs) {
      const txt = normalizeText(dialog.innerText)
      if (
        txt.includes('daha sonra tekrar dene')
        || txt.includes('try again later')
        || txt.includes('işlem engellendi')
        || txt.includes('action blocked')
        || txt.includes('topluluğumuzu korumak')
        || txt.includes('we restrict certain activity')
      ) {
        return {
          outcome: 'fatal',
          code: 'ACTION_BLOCKED',
          reason: 'Instagram geçici işlem engeli uyarısı gösterdi. Hesap güvenliği için işlem durduruldu.',
        }
      }
    }
    return null
  }

  function isProfileNotFound() {
    const mainText = normalizeText(document.body?.innerText || '')
    return (
      mainText.includes('üzgünüz, bu sayfaya ulaşılamıyor')
      || mainText.includes("sorry, this page isn't available")
      || mainText.includes('profil mevcut değil')
      || mainText.includes("profile isn't available")
      || mainText.includes('sayfa kaldırılmış olabilir')
    )
  }

  const FOLLOWING_LABELS = new Set(['takiptesin', 'following', 'takip ediliyor'])
  const REQUESTED_LABELS = new Set(['istek gönderildi', 'requested', 'istek yollandı'])
  const NOT_FOLLOWING_LABELS = new Set([
    'takip et',
    'follow',
    'geri takip et',
    'follow back',
    'sen de takip et',
  ])
  const CONFIRM_UNFOLLOW_LABELS = new Set([
    'takibi bırak',
    'unfollow',
    'isteği iptal et',
    'cancel request',
  ])

  function getActionButtonsInHeader() {
    const scope = document.querySelector('header') || document.querySelector('main') || document.body
    if (!scope) return []
    return Array.from(scope.querySelectorAll('button, [role="button"]')).filter(isVisible)
  }

  function findHeaderButtonByLabels(labelSet) {
    const buttons = getActionButtonsInHeader()
    for (const btn of buttons) {
      const text = normalizeText(btn.innerText)
      const firstLine = normalizeText((btn.innerText || '').split('\n')[0])
      if (labelSet.has(text) || labelSet.has(firstLine)) {
        return btn
      }
    }
    return null
  }

  function findConfirmUnfollowButton() {
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter(isVisible)
    for (const dialog of dialogs) {
      const candidates = Array.from(
        dialog.querySelectorAll('button, [role="button"], div[tabindex="0"], span'),
      ).filter(isVisible)
      for (const el of candidates) {
        const text = normalizeText(el.innerText)
        if (CONFIRM_UNFOLLOW_LABELS.has(text)) {
          return el.closest('button, [role="button"], div[tabindex="0"]') || el
        }
      }
    }
    return null
  }

  if (!readCookie('ds_user_id')) {
    return {
      outcome: 'fatal',
      code: 'NOT_LOGGED_IN',
      reason: 'Instagram oturumu bulunamadı. instagram.com sekmesinde giriş yapıp tekrar dene.',
    }
  }

  const targetLabels = mode === 'cancel-request' ? REQUESTED_LABELS : FOLLOWING_LABELS

  // Wait up to 9 seconds for the profile header buttons or not-found message to render
  let targetBtn = null
  const loadDeadline = Date.now() + 9000

  while (Date.now() < loadDeadline) {
    const fatal = detectBlockOrChallenge()
    if (fatal) return fatal

    if (isProfileNotFound()) {
      return {
        outcome: 'skipped',
        reason: 'Hesap bulunamadı (silinmiş veya kullanıcı adı değişmiş olabilir)',
      }
    }

    targetBtn = findHeaderButtonByLabels(targetLabels)
    if (targetBtn) break

    const notFollowingBtn = findHeaderButtonByLabels(NOT_FOLLOWING_LABELS)
    if (notFollowingBtn) {
      return {
        outcome: 'skipped',
        reason: mode === 'cancel-request' ? 'Bekleyen takip isteği yok' : 'Zaten takip edilmiyor',
      }
    }

    // If we're on 'unfollow' mode but button says 'Requested', or vice-versa:
    const otherBtn = findHeaderButtonByLabels(mode === 'cancel-request' ? FOLLOWING_LABELS : REQUESTED_LABELS)
    if (otherBtn) {
      return {
        outcome: 'skipped',
        reason: mode === 'cancel-request'
          ? 'İstek kabul edilmiş (şu an takiptesin)'
          : 'Takipte değil (bekleyen istek durumunda)',
      }
    }

    await sleep(300)
  }

  if (!targetBtn) {
    return {
      outcome: 'failed',
      reason: `@${username} profilinde beklenen buton bulunamadı (sayfa yüklenmemiş olabilir).`,
    }
  }

  // Click "Takiptesin" / "Following" or "İstek Gönderildi" / "Requested"
  targetBtn.click()
  await sleep(500)

  // Wait up to 5 seconds for confirmation dialog OR immediate state change
  const confirmDeadline = Date.now() + 5000
  let confirmClicked = false

  while (Date.now() < confirmDeadline) {
    const fatal = detectBlockOrChallenge()
    if (fatal) return fatal

    // Some Instagram layouts cancel pending request immediately on first click
    if (findHeaderButtonByLabels(NOT_FOLLOWING_LABELS)) {
      return { outcome: 'succeeded' }
    }

    const confirmBtn = findConfirmUnfollowButton()
    if (confirmBtn) {
      confirmBtn.click()
      confirmClicked = true
      break
    }

    await sleep(250)
  }

  if (!confirmClicked) {
    if (findHeaderButtonByLabels(NOT_FOLLOWING_LABELS)) {
      return { outcome: 'succeeded' }
    }
    return {
      outcome: 'failed',
      reason: 'Onay penceresinde "Takibi Bırak" butonu bulunamadı.',
    }
  }

  // Verify the button actually changed to "Takip Et" / "Follow" (up to 6 seconds)
  const verifyDeadline = Date.now() + 6000
  while (Date.now() < verifyDeadline) {
    await sleep(350)
    const fatal = detectBlockOrChallenge()
    if (fatal) return fatal

    if (findHeaderButtonByLabels(NOT_FOLLOWING_LABELS)) {
      return { outcome: 'succeeded' }
    }
  }

  // Final check: if target button is gone, treat as succeeded
  if (!findHeaderButtonByLabels(targetLabels)) {
    return { outcome: 'succeeded' }
  }

  return {
    outcome: 'failed',
    reason: 'Tıklandı ancak Instagram durumu güncellemedi (geçici kısıtlama olabilir).',
  }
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
      return interruptibleWait(remaining, activeRunToken, waitReason)
    }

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

    const profileUrl = `https://www.instagram.com/${encodeURIComponent(username)}/`
    const navigated = await navigateTabAndWait(tab.id, profileUrl, 15000)

    if (stopRequested || runToken !== activeRunToken) continue

    let result
    if (!navigated) {
      result = { outcome: 'failed', reason: 'Instagram sekmesi profil sayfasına yönlendirilemedi.' }
    } else {
      // Short settle delay for Instagram's React hydration
      await new Promise((r) => setTimeout(r, 1200))
      if (stopRequested || runToken !== activeRunToken) continue

      try {
        const injected = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          world: 'MAIN',
          func: performDomUnfollowInTab,
          args: [username, state.mode],
        })
        result = injected?.[0]?.result ?? { outcome: 'failed', reason: 'Sekmeden yanıt alınamadı.' }
      } catch (err) {
        result = {
          outcome: 'failed',
          reason: `Instagram sekmesine erişilemedi: ${err instanceof Error ? err.message : String(err)}`,
        }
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

// Page-level GraphQL fetcher for live following + follows_viewer (runs in instagram.com MAIN world)
async function fetchGraphqlFollowingPageInTab(afterCursor) {
  function readCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`))
    return match ? decodeURIComponent(match[1]) : null
  }

  const dsUserId = readCookie('ds_user_id')
  const csrfToken = readCookie('csrftoken')
  if (!dsUserId || !csrfToken) {
    return {
      ok: false,
      fatal: true,
      error: 'Instagram oturumu bulunamadı. instagram.com sekmesinde giriş yapıp tekrar dene.',
    }
  }

  const wwwClaim = (() => {
    try {
      return window.sessionStorage.getItem('www-claim-v2') || '0'
    } catch {
      return '0'
    }
  })()

  const variables = {
    id: dsUserId,
    include_reel: true,
    fetch_mutual: false,
    first: 50,
    ...(afterCursor ? { after: afterCursor } : {}),
  }

  const url = `https://www.instagram.com/graphql/query/?query_hash=3dec7e2c57367ef3da3d987d89f9dbc8&variables=${encodeURIComponent(JSON.stringify(variables))}`

  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: {
        'x-csrftoken': csrfToken,
        'x-ig-app-id': '936619743392459',
        'x-asbd-id': '129477',
        'x-ig-www-claim': wwwClaim,
        'x-requested-with': 'XMLHttpRequest',
      },
    })

    if (res.status === 429) {
      return { ok: false, fatal: true, error: 'Instagram hız sınırı (429) uyguladı. Birkaç dakika sonra tekrar dene.' }
    }
    if (res.status === 401) {
      return { ok: false, fatal: true, error: 'Instagram oturumu sonlanmış. Yeniden giriş yap.' }
    }

    const body = await res.json().catch(() => null)
    const edgeFollow = body?.data?.user?.edge_follow
    if (!res.ok || !edgeFollow || !Array.isArray(edgeFollow.edges)) {
      return { ok: false, fatal: false, fallback: true, error: `GraphQL HTTP ${res.status}` }
    }

    const users = []
    for (const edge of edgeFollow.edges) {
      const node = edge?.node
      if (!node?.username) continue
      users.push({
        username: String(node.username),
        fullName: typeof node.full_name === 'string' ? node.full_name : '',
        isPrivate: Boolean(node.is_private),
        isVerified: Boolean(node.is_verified),
        followsViewer: Boolean(node.follows_viewer),
      })
    }

    return {
      ok: true,
      users,
      totalCount: typeof edgeFollow.count === 'number' ? edgeFollow.count : null,
      hasNextPage: Boolean(edgeFollow.page_info?.has_next_page),
      endCursor: edgeFollow.page_info?.end_cursor || null,
    }
  } catch (err) {
    return {
      ok: false,
      fatal: false,
      fallback: true,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

// Page-level v1 friendships fetcher for live following/followers (runs in instagram.com MAIN world)
async function fetchV1FriendshipsPageInTab(kind, maxId) {
  function readCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`))
    return match ? decodeURIComponent(match[1]) : null
  }

  const dsUserId = readCookie('ds_user_id')
  const csrfToken = readCookie('csrftoken')
  if (!dsUserId || !csrfToken) {
    return {
      ok: false,
      fatal: true,
      error: 'Instagram oturumu bulunamadı. instagram.com sekmesinde giriş yapıp tekrar dene.',
    }
  }

  const wwwClaim = (() => {
    try {
      return window.sessionStorage.getItem('www-claim-v2') || '0'
    } catch {
      return '0'
    }
  })()

  const baseUrl = `https://www.instagram.com/api/v1/friendships/${encodeURIComponent(dsUserId)}/${kind}/?count=100`
  const url = maxId ? `${baseUrl}&max_id=${encodeURIComponent(maxId)}` : baseUrl

  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: {
        'x-csrftoken': csrfToken,
        'x-ig-app-id': '936619743392459',
        'x-asbd-id': '129477',
        'x-ig-www-claim': wwwClaim,
        'x-requested-with': 'XMLHttpRequest',
      },
    })

    if (res.status === 429) {
      return { ok: false, fatal: true, error: 'Instagram hız sınırı (429) uyguladı. Birkaç dakika sonra tekrar dene.' }
    }
    if (res.status === 401) {
      return { ok: false, fatal: true, error: 'Instagram oturumu sonlanmış. Yeniden giriş yap.' }
    }

    const body = await res.json().catch(() => null)
    if (!res.ok || !body || !Array.isArray(body.users)) {
      const msg = typeof body?.message === 'string' ? body.message : `HTTP ${res.status}`
      return { ok: false, fatal: true, error: `Liste alınamadı (${kind}): ${msg}` }
    }

    const users = []
    for (const u of body.users) {
      if (!u?.username) continue
      users.push({
        username: String(u.username),
        fullName: typeof u.full_name === 'string' ? u.full_name : '',
        isPrivate: Boolean(u.is_private),
        isVerified: Boolean(u.is_verified),
      })
    }

    return {
      ok: true,
      users,
      nextMaxId: body.next_max_id ? String(body.next_max_id) : null,
    }
  } catch (err) {
    return {
      ok: false,
      fatal: true,
      error: `İstek hatası (${kind}): ${err instanceof Error ? err.message : String(err)}`,
    }
  }
}

async function syncSleep(ms, activeSyncToken) {
  const endAt = Date.now() + ms
  while (Date.now() < endAt) {
    if (syncStopRequested || syncToken !== activeSyncToken) return false
    await new Promise((r) => setTimeout(r, 200))
  }
  return true
}

function dedupeSyncUsers(list) {
  const map = new Map()
  for (const item of list) {
    const key = item.username.toLowerCase()
    if (!map.has(key)) map.set(key, item)
  }
  return Array.from(map.values())
}

async function runLiveSync(activeSyncToken, requestedMode) {
  const tab = await findInstagramTab()
  if (!tab || typeof tab.id !== 'number') {
    syncState.status = 'error'
    syncState.lastError = 'Açık bir instagram.com sekmesi bulunamadı. Instagram’ı açıp giriş yap.'
    await broadcastSyncState()
    return
  }

  let useFullFallback = requestedMode === 'full'

  // Fast mode: GraphQL edge_follow returns following + follows_viewer in a few requests
  if (!useFullFallback) {
    const collected = []
    let cursor = null
    let pageNum = 0

    syncState.phase = 'following'
    syncState.message = 'Takip ettiklerin ve geri takip durumu taranıyor…'
    await broadcastSyncState()

    while (true) {
      if (syncStopRequested || syncToken !== activeSyncToken) {
        syncState.status = 'stopped'
        syncState.message = 'Tarama durduruldu.'
        await broadcastSyncState()
        return
      }

      let res
      try {
        const injected = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          world: 'MAIN',
          func: fetchGraphqlFollowingPageInTab,
          args: [cursor],
        })
        res = injected?.[0]?.result
      } catch (err) {
        res = { ok: false, fatal: true, error: `Instagram sekmesine erişilemedi: ${String(err)}` }
      }

      if (!res?.ok) {
        if (res?.fallback && pageNum === 0) {
          useFullFallback = true
          syncState.mode = 'full'
          syncState.message = 'Hızlı tarama yanıt vermedi, tam taramaya geçiliyor…'
          await broadcastSyncState()
          break
        }
        syncState.status = 'error'
        syncState.lastError = res?.error || 'Canlı tarama sırasında hata oluştu.'
        await broadcastSyncState()
        return
      }

      collected.push(...res.users)
      const deduped = dedupeSyncUsers(collected)
      syncState.loadedFollowing = deduped.length
      if (typeof res.totalCount === 'number') syncState.totalExpected = res.totalCount
      syncState.message = res.totalCount
        ? `Takip edilenler taranıyor: ${deduped.length} / ${res.totalCount}`
        : `Takip edilenler taranıyor: ${deduped.length}`
      await broadcastSyncState()

      pageNum += 1
      if (!res.hasNextPage || !res.endCursor) {
        syncState.following = deduped
        syncState.followers = null
        syncState.notFollowingBack = deduped.filter((u) => !u.followsViewer)
        syncState.mutual = deduped.filter((u) => u.followsViewer)
        syncState.status = 'completed'
        syncState.phase = null
        syncState.syncedAt = Date.now()
        syncState.message = `Güncel tarama tamamlandı: ${syncState.following.length} takip edilen, ${syncState.notFollowingBack.length} seni takip etmeyen.`
        await broadcastSyncState()
        return
      }

      cursor = res.endCursor
      const delayMs = pageNum % 6 === 0 ? 4500 + Math.random() * 1500 : 1100 + Math.random() * 900
      const ok = await syncSleep(delayMs, activeSyncToken)
      if (!ok) continue
    }
  }

  // Full mode (or fallback): fetch both /api/v1/friendships/following & followers
  const followingRaw = []
  let maxId = null
  let pageNum = 0

  syncState.phase = 'following'
  syncState.totalExpected = null
  syncState.message = 'Takip ettiklerin çekiliyor…'
  await broadcastSyncState()

  while (true) {
    if (syncStopRequested || syncToken !== activeSyncToken) {
      syncState.status = 'stopped'
      syncState.message = 'Tarama durduruldu.'
      await broadcastSyncState()
      return
    }

    let res
    try {
      const injected = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: fetchV1FriendshipsPageInTab,
        args: ['following', maxId],
      })
      res = injected?.[0]?.result
    } catch (err) {
      res = { ok: false, fatal: true, error: `Instagram sekmesine erişilemedi: ${String(err)}` }
    }

    if (!res?.ok) {
      syncState.status = 'error'
      syncState.lastError = res?.error || 'Takip edilenler alınamadı.'
      await broadcastSyncState()
      return
    }

    followingRaw.push(...res.users)
    const dedupedFollowing = dedupeSyncUsers(followingRaw)
    syncState.loadedFollowing = dedupedFollowing.length
    syncState.message = `Takip edilenler çekiliyor: ${dedupedFollowing.length}`
    await broadcastSyncState()

    pageNum += 1
    if (!res.nextMaxId || res.users.length === 0) {
      syncState.following = dedupedFollowing
      break
    }
    maxId = res.nextMaxId
    const delayMs = pageNum % 6 === 0 ? 4500 + Math.random() * 1500 : 1100 + Math.random() * 900
    const ok = await syncSleep(delayMs, activeSyncToken)
    if (!ok) continue
  }

  const followersRaw = []
  maxId = null
  pageNum = 0

  syncState.phase = 'followers'
  syncState.message = 'Takipçilerin çekiliyor…'
  await broadcastSyncState()

  while (true) {
    if (syncStopRequested || syncToken !== activeSyncToken) {
      syncState.status = 'stopped'
      syncState.message = 'Tarama durduruldu.'
      await broadcastSyncState()
      return
    }

    let res
    try {
      const injected = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: fetchV1FriendshipsPageInTab,
        args: ['followers', maxId],
      })
      res = injected?.[0]?.result
    } catch (err) {
      res = { ok: false, fatal: true, error: `Instagram sekmesine erişilemedi: ${String(err)}` }
    }

    if (!res?.ok) {
      syncState.status = 'error'
      syncState.lastError = res?.error || 'Takipçiler alınamadı.'
      await broadcastSyncState()
      return
    }

    followersRaw.push(...res.users)
    const dedupedFollowers = dedupeSyncUsers(followersRaw)
    syncState.loadedFollowers = dedupedFollowers.length
    syncState.message = `Takipçiler çekiliyor: ${dedupedFollowers.length}`
    await broadcastSyncState()

    pageNum += 1
    if (!res.nextMaxId || res.users.length === 0) {
      syncState.followers = dedupedFollowers
      break
    }
    maxId = res.nextMaxId
    const delayMs = pageNum % 6 === 0 ? 4500 + Math.random() * 1500 : 1100 + Math.random() * 900
    const ok = await syncSleep(delayMs, activeSyncToken)
    if (!ok) continue
  }

  const followerSet = new Set((syncState.followers || []).map((u) => u.username.toLowerCase()))
  const followingSet = new Set(syncState.following.map((u) => u.username.toLowerCase()))
  syncState.mutual = syncState.following.filter((u) => followerSet.has(u.username.toLowerCase()))
  syncState.notFollowingBack = syncState.following.filter((u) => !followerSet.has(u.username.toLowerCase()))
  syncState.notFollowedBack = (syncState.followers || []).filter((u) => !followingSet.has(u.username.toLowerCase()))
  syncState.status = 'completed'
  syncState.phase = null
  syncState.syncedAt = Date.now()
  syncState.message = `Tam tarama tamamlandı: ${syncState.followers.length} takipçi, ${syncState.following.length} takip edilen, ${syncState.notFollowingBack.length} seni takip etmeyen, ${syncState.notFollowedBack.length} senin takip etmediğin.`
  await broadcastSyncState()
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message?.type

  if (type === 'GET_STATE') {
    sendResponse({ ok: true, state: snapshotState(), syncState: snapshotSyncState() })
    return false
  }

  if (type === 'START_SYNC') {
    if (syncState.status === 'scanning') {
      sendResponse({ ok: false, error: 'Zaten devam eden bir canlı tarama var.', syncState: snapshotSyncState() })
      return false
    }
    const mode = message?.payload?.mode === 'full' ? 'full' : 'fast'
    findInstagramTab()
      .then((tab) => {
        if (!tab) {
          sendResponse({
            ok: false,
            error: 'Açık bir instagram.com sekmesi bulunamadı. Önce Instagram’ı açıp giriş yap.',
            syncState: snapshotSyncState(),
          })
          return
        }
        syncToken += 1
        syncStopRequested = false
        syncState = {
          ...createInitialSyncState(),
          status: 'scanning',
          mode,
          phase: 'following',
          message: 'Canlı Instagram taraması başlatılıyor…',
        }
        void broadcastSyncState()
        void runLiveSync(syncToken, mode)
        sendResponse({ ok: true, syncState: snapshotSyncState() })
      })
      .catch((err) => {
        sendResponse({ ok: false, error: String(err), syncState: snapshotSyncState() })
      })
    return true
  }

  if (type === 'STOP_SYNC') {
    if (syncState.status === 'scanning') {
      syncStopRequested = true
      sendResponse({ ok: true, syncState: snapshotSyncState() })
    } else {
      sendResponse({ ok: false, error: 'Durdurulacak tarama yok.', syncState: snapshotSyncState() })
    }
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
