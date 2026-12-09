import { useEffect, useState } from 'react'
import { getLocale, t, useLanguage } from '../i18n'
import type { FollowPerson } from '../lib/phase1'
import {
  CHROME_WEB_STORE_URL,
  DELAY_PRESETS,
  openInstagramTab,
  pauseUnfollowJob,
  resetUnfollowJob,
  resumeUnfollowJob,
  startUnfollowJob,
  stopUnfollowJob,
  type DelayPresetKey,
  type UnfollowJobState,
  type UnfollowMode,
  type UnfollowSettings,
} from '../lib/unfollowExtension'

interface AutoUnfollowPanelProps {
  mode: UnfollowMode
  visiblePeople: FollowPerson[]
  pagePeople: FollowPerson[]
  pageOffset: number
  selectedUsernames: Set<string>
  unfollowedSet: Set<string>
  extensionConnected: boolean
  jobState: UnfollowJobState | null
  onSelectUsernames: (next: Set<string>) => void
  onRefreshConnection: () => void
  onStateUpdate: (state: UnfollowJobState) => void
}

const STATUS_LABELS: Record<string, string> = {
  idle: 'Hazır',
  running: 'Çalışıyor',
  paused: 'Duraklatıldı',
  cooling_down: 'Güvenlik molası',
  completed: 'Tamamlandı',
  stopped: 'Durduruldu',
  error: 'Hata',
}

export function AutoUnfollowPanel({
  mode,
  visiblePeople,
  pagePeople,
  pageOffset,
  selectedUsernames,
  unfollowedSet,
  extensionConnected,
  jobState,
  onSelectUsernames,
  onRefreshConnection,
  onStateUpdate,
}: AutoUnfollowPanelProps) {
  const language = useLanguage()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)

  const [preset, setPreset] = useState<DelayPresetKey | 'custom'>('balanced')
  const [settings, setSettings] = useState<UnfollowSettings>({ ...DELAY_PRESETS.balanced })
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [showLogs, setShowLogs] = useState(false)

  const isActive = jobState?.status === 'running'
    || jobState?.status === 'cooling_down'
    || jobState?.status === 'paused'

  useEffect(() => {
    if (!jobState?.nextActionAt) return
    const id = window.setInterval(() => setNowMs(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [jobState?.nextActionAt])

  function applyPreset(key: DelayPresetKey) {
    setPreset(key)
    setSettings({ ...DELAY_PRESETS[key] })
  }

  function updateSetting<K extends keyof UnfollowSettings>(key: K, value: number) {
    setPreset('custom')
    setSettings((prev) => ({
      ...prev,
      [key]: Number.isFinite(value) ? value : prev[key],
    }))
  }

  function selectCurrentPage() {
    const next = new Set<string>()
    for (const person of pagePeople) {
      if (unfollowedSet.has(person.username.toLowerCase())) continue
      next.add(person.username)
    }
    onSelectUsernames(next)
  }

  function selectFirstN(count: number) {
    const next = new Set<string>()
    for (let i = pageOffset; i < visiblePeople.length; i += 1) {
      const person = visiblePeople[i]
      if (unfollowedSet.has(person.username.toLowerCase())) continue
      next.add(person.username)
      if (next.size >= count) break
    }
    onSelectUsernames(next)
  }

  async function handleStart() {
    const usernames = Array.from(selectedUsernames).filter(
      (u) => !unfollowedSet.has(u.toLowerCase()),
    )
    if (!usernames.length) return

    setBusy(true)
    setActionError(null)
    const sanitized: UnfollowSettings = {
      minDelaySec: Math.max(2, Math.round(settings.minDelaySec)),
      maxDelaySec: Math.max(Math.max(2, Math.round(settings.minDelaySec)), Math.round(settings.maxDelaySec)),
      batchSize: Math.max(1, Math.min(50, Math.round(settings.batchSize))),
      batchPauseSec: Math.max(10, Math.min(600, Math.round(settings.batchPauseSec))),
    }

    const res = await startUnfollowJob(usernames, sanitized, mode)
    setBusy(false)
    if (res.state) onStateUpdate(res.state)
    if (!res.ok) {
      setActionError(res.error ?? tr('İşlem başlatılamadı.'))
    }
  }

  async function handlePauseResume() {
    if (!jobState) return
    setBusy(true)
    setActionError(null)
    const res = jobState.status === 'paused' ? await resumeUnfollowJob() : await pauseUnfollowJob()
    setBusy(false)
    if (res.state) onStateUpdate(res.state)
    if (!res.ok) setActionError(res.error ?? null)
  }

  async function handleStop() {
    setBusy(true)
    setActionError(null)
    const res = await stopUnfollowJob()
    setBusy(false)
    if (res.state) onStateUpdate(res.state)
    if (!res.ok) setActionError(res.error ?? null)
  }

  async function handleReset() {
    setBusy(true)
    setActionError(null)
    onSelectUsernames(new Set())
    const res = await resetUnfollowJob()
    setBusy(false)
    if (res.state) onStateUpdate(res.state)
  }

  async function handleOpenInstagram() {
    if (extensionConnected) {
      await openInstagramTab()
    } else {
      window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer')
    }
  }

  const remainingCountdownSec = jobState?.nextActionAt
    ? Math.max(0, Math.ceil((jobState.nextActionAt - nowMs) / 1000))
    : null

  const totalQueue = jobState?.queue.length ?? 0
  const doneQueue = jobState?.currentIndex ?? 0
  const progressPct = totalQueue > 0 ? Math.min(100, Math.round((doneQueue / totalQueue) * 100)) : 0
  const pendingSelectedCount = Array.from(selectedUsernames).filter(
    (u) => !unfollowedSet.has(u.toLowerCase()),
  ).length

  return (
    <section className="panel unfollow-panel" aria-labelledby="unfollow-panel-title">
      <div className="panel-heading unfollow-panel-head">
        <div>
          <h2 id="unfollow-panel-title">
            {mode === 'cancel-request'
              ? tr('Bekleyen takip isteklerini iptal et (Chrome eklentisi)')
              : tr('Otomatik takipten çıkarma (Chrome eklentisi)')}
          </h2>
          <p>
            {mode === 'cancel-request'
              ? tr('Seçili bekleyen takip isteklerini açık Instagram oturumun üzerinden rastgele gecikmelerle geri çeker.')
              : tr('Seçili hesapları açık Instagram oturumun üzerinden rastgele gecikmelerle çıkarır.')}
          </p>
        </div>
        <div className="unfollow-conn">
          <span className={`unfollow-badge ${extensionConnected ? 'connected' : 'disconnected'}`}>
            <span className="unfollow-dot" aria-hidden="true" />
            {extensionConnected ? tr('Eklenti bağlı') : tr('Eklenti algılanmadı')}
          </span>
          {!extensionConnected && CHROME_WEB_STORE_URL && (
            <a
              className="button primary unfollow-start-btn"
              href={CHROME_WEB_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              {tr('Chrome Web Store’dan yükle ↗')}
            </a>
          )}
          {!extensionConnected && (
            <a
              className={`button${CHROME_WEB_STORE_URL ? '' : ' primary unfollow-start-btn'}`}
              href="./insta-web-extension.zip"
              download="insta-web-extension.zip"
            >
              {tr('Eklentiyi indir (.zip)')}
            </a>
          )}
          {!extensionConnected && (
            <button type="button" className="button" onClick={onRefreshConnection}>
              {tr('Tekrar kontrol et')}
            </button>
          )}
          <button type="button" className="button" onClick={() => { void handleOpenInstagram() }}>
            {tr('Instagram’ı aç ↗')}
          </button>
        </div>
      </div>

      {!extensionConnected && (
        <details className="unfollow-guide">
          <summary>
            {CHROME_WEB_STORE_URL
              ? tr('Chrome eklentisi nasıl kurulur?')
              : tr('Chrome eklentisi nasıl kurulur? (4 adım)')}
          </summary>
          {CHROME_WEB_STORE_URL && (
            <ol>
              <li>{tr('Yukarıdaki "Chrome Web Store’dan yükle" butonuna bas ve mağaza sayfasında "Chrome’a ekle" de.')}</li>
              <li>{tr('Bir sekmede instagram.com’a giriş yap, ardından bu sayfayı yenile.')}</li>
            </ol>
          )}
          {CHROME_WEB_STORE_URL && <p>{tr('Alternatif: ZIP ile elle kurulum')}</p>}
          <ol>
            <li>{tr('Yukarıdaki "Eklentiyi indir (.zip)" butonuna bas ve indirilen ZIP dosyasını bir klasöre çıkar.')}</li>
            <li>{tr('Tarayıcıda chrome://extensions (Edge için edge://extensions) sayfasını aç ve sağ üstten Geliştirici modu’nu (Developer mode) aktif et.')}</li>
            <li>{tr('Paketsiz öğe yükle (Load unpacked) butonuna basıp çıkardığın klasörü seç.')}</li>
            <li>{tr('Bir sekmede instagram.com’a giriş yap, ardından bu sayfayı yenile.')}</li>
          </ol>
        </details>
      )}

      <div className="unfollow-body">
        <div className="unfollow-selection-row">
          <div className="unfollow-selection-actions">
            <button type="button" className="button" disabled={isActive || pagePeople.length === 0} onClick={selectCurrentPage}>
              {tr('Bu sayfayı seç')}
            </button>
            <button type="button" className="button" disabled={isActive || visiblePeople.length === 0} onClick={() => selectFirstN(20)}>
              {tr('İlk 20’yi seç')}
            </button>
            <button type="button" className="button" disabled={isActive || visiblePeople.length === 0} onClick={() => selectFirstN(50)}>
              {tr('İlk 50’yi seç')}
            </button>
            <button type="button" className="button" disabled={isActive || selectedUsernames.size === 0} onClick={() => onSelectUsernames(new Set())}>
              {tr('Seçimi temizle')}
            </button>
          </div>
          <span className="unfollow-selected-count">
            {pendingSelectedCount.toLocaleString(locale)} {tr('hesap seçili')}
          </span>
        </div>

        <div className="unfollow-settings">
          <div className="unfollow-presets" role="group" aria-label={tr('Gecikme profili')}>
            <button
              type="button"
              className={`unfollow-preset${preset === 'safe' ? ' active' : ''}`}
              disabled={isActive}
              onClick={() => applyPreset('safe')}
            >
              {tr('Güvenli (6–12 sn)')}
            </button>
            <button
              type="button"
              className={`unfollow-preset${preset === 'balanced' ? ' active' : ''}`}
              disabled={isActive}
              onClick={() => applyPreset('balanced')}
            >
              {tr('Dengeli (5–10 sn)')}
            </button>
            <button
              type="button"
              className={`unfollow-preset${preset === 'fast' ? ' active' : ''}`}
              disabled={isActive}
              onClick={() => applyPreset('fast')}
            >
              {tr('Hızlı (3–6 sn)')}
            </button>
          </div>

          <div className="unfollow-inputs">
            <label>
              <span>{tr('Min gecikme (sn)')}</span>
              <input
                type="number"
                min={2}
                max={120}
                disabled={isActive}
                value={settings.minDelaySec}
                onChange={(e) => updateSetting('minDelaySec', Number(e.target.value))}
              />
            </label>
            <label>
              <span>{tr('Max gecikme (sn)')}</span>
              <input
                type="number"
                min={2}
                max={180}
                disabled={isActive}
                value={settings.maxDelaySec}
                onChange={(e) => updateSetting('maxDelaySec', Number(e.target.value))}
              />
            </label>
            <label>
              <span>{tr('Mola aralığı (kişi)')}</span>
              <input
                type="number"
                min={1}
                max={50}
                disabled={isActive}
                value={settings.batchSize}
                onChange={(e) => updateSetting('batchSize', Number(e.target.value))}
              />
            </label>
            <label>
              <span>{tr('Mola süresi (sn)')}</span>
              <input
                type="number"
                min={10}
                max={600}
                disabled={isActive}
                value={settings.batchPauseSec}
                onChange={(e) => updateSetting('batchPauseSec', Number(e.target.value))}
              />
            </label>
          </div>
        </div>

        <div className="unfollow-cta-row">
          {!isActive ? (
            <>
              <button
                type="button"
                className="button primary unfollow-start-btn"
                disabled={!extensionConnected || pendingSelectedCount === 0 || busy}
                onClick={() => { void handleStart() }}
              >
                {mode === 'cancel-request'
                  ? tr('Seçilen istekleri iptal et')
                  : tr('Seçilenleri takipten çıkar')} ({pendingSelectedCount.toLocaleString(locale)})
              </button>
              {jobState && jobState.status !== 'idle' && (
                <button type="button" className="button" disabled={busy} onClick={() => { void handleReset() }}>
                  {tr('Özeti temizle')}
                </button>
              )}
            </>
          ) : (
            <>
              <button type="button" className="button" disabled={busy} onClick={() => { void handlePauseResume() }}>
                {jobState?.status === 'paused' ? tr('Devam et') : tr('Duraklat')}
              </button>
              <button type="button" className="button unfollow-danger-btn" disabled={busy} onClick={() => { void handleStop() }}>
                {tr('Durdur')}
              </button>
            </>
          )}
          <span className="unfollow-hint">
            {tr('Hız sınırı riskine karşı tek seferde 20–50 kişi önerilir; 429/engel algılanırsa otomatik durur.')}
          </span>
        </div>

        {(actionError || jobState?.lastError) && (
          <div className="unfollow-error" role="alert">
            {actionError ?? jobState?.lastError}
          </div>
        )}

        {jobState && jobState.status !== 'idle' && (
          <div className="unfollow-progress-card">
            <div className="unfollow-progress-head">
              <strong>
                {tr(STATUS_LABELS[jobState.status] ?? jobState.status)}
                {jobState.currentUsername ? ` · @${jobState.currentUsername}` : ''}
              </strong>
              <span>
                {remainingCountdownSec !== null && (
                  jobState.waitReason === 'cooldown'
                    ? `${tr('Güvenlik molası')}: ${remainingCountdownSec} sn`
                    : `${tr('Sonraki işlem')}: ${remainingCountdownSec} sn`
                )}
              </span>
            </div>
            <div className="unfollow-progress-track" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
              <div className="unfollow-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <div className="unfollow-progress-stats">
              <span>{doneQueue.toLocaleString(locale)} / {totalQueue.toLocaleString(locale)} ({progressPct}%)</span>
              <span>
                {tr('Çıkarıldı')}: <strong>{jobState.succeeded.length.toLocaleString(locale)}</strong>
                {' · '}
                {tr('Atlandı')}: <strong>{jobState.skipped.length.toLocaleString(locale)}</strong>
                {' · '}
                {tr('Hata')}: <strong>{jobState.failed.length.toLocaleString(locale)}</strong>
              </span>
              {jobState.logs.length > 0 && (
                <button type="button" className="unfollow-log-toggle" onClick={() => setShowLogs((v) => !v)}>
                  {showLogs ? tr('Kayıtları gizle') : tr('Canlı kayıtları göster')} ({jobState.logs.length})
                </button>
              )}
            </div>
            {showLogs && jobState.logs.length > 0 && (
              <ul className="unfollow-logs">
                {jobState.logs.slice(0, 25).map((entry) => (
                  <li key={entry.id} className={`log-${entry.level}`}>
                    <time>{new Date(entry.time).toLocaleTimeString(locale)}</time>
                    <span>{entry.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
