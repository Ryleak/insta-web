import { useState } from 'react'
import { getLocale, t, useLanguage } from '../i18n'
import {
  startLiveSync,
  stopLiveSync,
  type LiveSyncState,
  type SyncMode,
} from '../lib/unfollowExtension'

interface LiveSyncBarProps {
  extensionConnected: boolean
  syncState: LiveSyncState | null
  dataSource: 'archive' | 'live'
  hasLiveData: boolean
  onSelectSource: (source: 'archive' | 'live') => void
  onSyncStateUpdate: (next: LiveSyncState) => void
}

export function LiveSyncBar({
  extensionConnected,
  syncState,
  dataSource,
  hasLiveData,
  onSelectSource,
  onSyncStateUpdate,
}: LiveSyncBarProps) {
  const language = useLanguage()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isScanning = syncState?.status === 'scanning'

  async function handleStart(mode: SyncMode) {
    setBusy(true)
    setError(null)
    const res = await startLiveSync(mode)
    setBusy(false)
    if (res.syncState) onSyncStateUpdate(res.syncState)
    if (!res.ok) {
      setError(res.error ?? tr('Canlı tarama başlatılamadı.'))
    }
  }

  async function handleStop() {
    setBusy(true)
    const res = await stopLiveSync()
    setBusy(false)
    if (res.syncState) onSyncStateUpdate(res.syncState)
  }

  const syncedTimeLabel = syncState?.syncedAt
    ? new Date(syncState.syncedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <section className="panel live-sync-panel" aria-labelledby="live-sync-title">
      <div className="panel-heading live-sync-head">
        <div>
          <h2 id="live-sync-title">{tr('Canlı Instagram taraması (güncel liste)')}</h2>
          <p>
            {tr('ZIP’i yeniden indirmeden güncel takip ettiklerini ve seni takip etmeyenleri eklentiyle anlık çek.')}
          </p>
        </div>

        <div className="live-sync-controls">
          {hasLiveData && (
            <div className="live-source-toggle" role="group" aria-label={tr('Veri kaynağı')}>
              <button
                type="button"
                className={dataSource === 'live' ? 'active' : ''}
                onClick={() => onSelectSource('live')}
              >
                {tr('Canlı Instagram')}{syncedTimeLabel ? ` (${syncedTimeLabel})` : ''}
              </button>
              <button
                type="button"
                className={dataSource === 'archive' ? 'active' : ''}
                onClick={() => onSelectSource('archive')}
              >
                {tr('ZIP Arşivi')}
              </button>
            </div>
          )}

          {!isScanning ? (
            <>
              <button
                type="button"
                className="button primary live-sync-btn"
                disabled={!extensionConnected || busy}
                onClick={() => { void handleStart('fast') }}
              >
                {tr('Güncel takip etmeyenleri tara')}
              </button>
              <button
                type="button"
                className="button"
                disabled={!extensionConnected || busy}
                onClick={() => { void handleStart('full') }}
              >
                {tr('Tam tarama (takipçiler dahil)')}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="button unfollow-danger-btn"
              disabled={busy}
              onClick={() => { void handleStop() }}
            >
              {tr('Taramayı durdur')}
            </button>
          )}
        </div>
      </div>

      {(isScanning || syncState?.message || syncState?.lastError || error) && (
        <div className="live-sync-status">
          {isScanning && <span className="live-spinner" aria-hidden="true" />}
          <span className={(error || syncState?.lastError) ? 'live-sync-error' : ''}>
            {error ?? syncState?.lastError ?? syncState?.message}
          </span>
        </div>
      )}

      <p className="live-sync-note">
        {tr('Not: Takip ettiklerin, takipçilerin, karşılıklı takip ve seni takip etmeyenler canlı çekilir. Bekleyen takip istekleri Instagram Web’de listelenmediği için ZIP arşivinden okunur.')}
      </p>
    </section>
  )
}
