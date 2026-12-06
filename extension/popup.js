const subtitleText = document.getElementById('subtitle-text')
const statusLabel = document.getElementById('status-label')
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
const btnLangTr = document.getElementById('lang-tr')
const btnLangEn = document.getElementById('lang-en')

const I18N = {
  tr: {
    subtitle: 'Insta Web üzerinden canlı takip taraması ve gecikmeli çıkarma.',
    statusLabel: 'Durum',
    pause: 'Duraklat',
    resume: 'Devam Et',
    stop: 'Durdur',
    openIg: 'Instagram’ı Aç',
    openApp: 'Insta Web’i Aç',
    processing: 'İşleniyor',
    cooldown: 'Mola',
    next: 'Sonraki',
    sec: 'sn',
    statuses: {
      idle: 'Hazır',
      running: 'Çalışıyor',
      paused: 'Duraklatıldı',
      cooling_down: 'Güvenlik Molası',
      completed: 'Tamamlandı',
      stopped: 'Durduruldu',
      error: 'Hata',
    },
  },
  en: {
    subtitle: 'Live follow scan & safe delayed unfollowing with Insta Web.',
    statusLabel: 'Status',
    pause: 'Pause',
    resume: 'Resume',
    stop: 'Stop',
    openIg: 'Open Instagram',
    openApp: 'Open Insta Web',
    processing: 'Processing',
    cooldown: 'Cooldown',
    next: 'Next',
    sec: 's',
    statuses: {
      idle: 'Ready',
      running: 'Running',
      paused: 'Paused',
      cooling_down: 'Safety Cooldown',
      completed: 'Completed',
      stopped: 'Stopped',
      error: 'Error',
    },
  },
}

let lang = (navigator.language || '').toLowerCase().startsWith('tr') ? 'tr' : 'en'
let currentState = null

function applyStaticLabels() {
  const dict = I18N[lang]
  document.documentElement.lang = lang
  subtitleText.textContent = dict.subtitle
  statusLabel.textContent = dict.statusLabel
  btnStop.textContent = dict.stop
  btnOpenIg.textContent = dict.openIg
  btnOpenApp.textContent = dict.openApp
  btnLangTr.classList.toggle('active', lang === 'tr')
  btnLangEn.classList.toggle('active', lang === 'en')
  if (currentState) {
    render(currentState)
  } else {
    statusPill.textContent = dict.statuses.idle
    btnPause.textContent = dict.pause
  }
}

function setLanguage(nextLang) {
  lang = nextLang === 'en' ? 'en' : 'tr'
  chrome.storage.local.set({ popupLang: lang }).catch(() => {})
  applyStaticLabels()
}

function render(state) {
  currentState = state
  if (!state) return
  const dict = I18N[lang]

  statusPill.textContent = dict.statuses[state.status] || state.status
  statusPill.className = 'pill'
  if (state.status === 'completed') statusPill.classList.add('ok')
  if (state.status === 'error') statusPill.classList.add('err')

  const total = state.queue.length
  const done = state.currentIndex
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0
  progressFill.style.width = `${pct}%`
  progressText.textContent = `${done} / ${total} (✓ ${state.succeeded.length})`

  currentUser.textContent = state.currentUsername
    ? `${dict.processing}: @${state.currentUsername}`
    : ''
  errorText.textContent = state.lastError || ''

  const active = state.status === 'running' || state.status === 'cooling_down' || state.status === 'paused'
  btnPause.disabled = !active
  btnStop.disabled = !active
  btnPause.textContent = state.status === 'paused' ? dict.resume : dict.pause

  updateCountdown()
}

function updateCountdown() {
  if (!currentState?.nextActionAt) {
    countdownText.textContent = ''
    return
  }
  const dict = I18N[lang]
  const sec = Math.max(0, Math.ceil((currentState.nextActionAt - Date.now()) / 1000))
  countdownText.textContent = currentState.waitReason === 'cooldown'
    ? `${dict.cooldown}: ${sec} ${dict.sec}`
    : `${dict.next}: ${sec} ${dict.sec}`
}

btnLangTr.addEventListener('click', () => setLanguage('tr'))
btnLangEn.addEventListener('click', () => setLanguage('en'))

chrome.storage.local.get('popupLang', (res) => {
  if (res?.popupLang === 'tr' || res?.popupLang === 'en') {
    lang = res.popupLang
  }
  applyStaticLabels()
})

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
