const statusPill = document.getElementById('status-pill')
const progressFill = document.getElementById('progress-fill')
const progressText = document.getElementById('progress-text')
const countdownText = document.getElementById('countdown-text')
const currentUser = document.getElementById('current-user')
const errorText = document.getElementById('error-text')
const btnPause = document.getElementById('btn-pause')
const btnStop = document.getElementById('btn-stop')
const btnOpenIg = document.getElementById('btn-open-ig')
const btnOpenApp = document.getElementById('btn-open-app')

const STATUS_LABELS = {
  idle: 'Hazır',
  running: 'Çalışıyor',
  paused: 'Duraklatıldı',
  cooling_down: 'Güvenlik Molası',
  completed: 'Tamamlandı',
  stopped: 'Durduruldu',
  error: 'Hata',
}

let currentState = null

function render(state) {
  currentState = state
  if (!state) return

  statusPill.textContent = STATUS_LABELS[state.status] || state.status
  statusPill.className = 'pill'
  if (state.status === 'completed') statusPill.classList.add('ok')
  if (state.status === 'error') statusPill.classList.add('err')

  const total = state.queue.length
  const done = state.currentIndex
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0
  progressFill.style.width = `${pct}%`
  progressText.textContent = `${done} / ${total} (✓ ${state.succeeded.length})`

  currentUser.textContent = state.currentUsername ? `İşleniyor: @${state.currentUsername}` : ''
  errorText.textContent = state.lastError || ''

  const active = state.status === 'running' || state.status === 'cooling_down' || state.status === 'paused'
  btnPause.disabled = !active
  btnStop.disabled = !active
  btnPause.textContent = state.status === 'paused' ? 'Devam Et' : 'Duraklat'

  updateCountdown()
}

function updateCountdown() {
  if (!currentState?.nextActionAt) {
    countdownText.textContent = ''
    return
  }
  const sec = Math.max(0, Math.ceil((currentState.nextActionAt - Date.now()) / 1000))
  countdownText.textContent = currentState.waitReason === 'cooldown'
    ? `Mola: ${sec} sn`
    : `Sonraki: ${sec} sn`
}

chrome.runtime.sendMessage({ type: 'GET_STATE' }, (res) => {
  if (res?.state) render(res.state)
})

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'UNFOLLOW_STATE') {
    render(message.state)
  }
})

setInterval(updateCountdown, 500)

btnPause.addEventListener('click', () => {
  if (!currentState) return
  const type = currentState.status === 'paused' ? 'RESUME_UNFOLLOW' : 'PAUSE_UNFOLLOW'
  chrome.runtime.sendMessage({ type }, (res) => {
    if (res?.state) render(res.state)
  })
})

btnStop.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'STOP_UNFOLLOW' }, (res) => {
    if (res?.state) render(res.state)
  })
})

btnOpenIg.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_INSTAGRAM' })
})

btnOpenApp.addEventListener('click', () => {
  chrome.tabs.create({ url: 'https://ryleak.github.io/insta-web/' })
})
