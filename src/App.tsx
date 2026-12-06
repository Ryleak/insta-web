import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, FormEvent, ReactNode } from 'react'
import {
  buildScanResult,
  categoryLabels,
  getCategoryKey,
  type ArchiveScanResult,
  type InventoryEntry,
  type ScanProgress,
  type ScanRequest,
  type ScanResponse,
} from './lib/archive'
import { loadLastArchive, removeLastArchive, saveLastArchive } from './lib/archiveStorage'
import { parsePendingRequestsJson, type ActivityRecord, type FollowPerson, type Phase1Data } from './lib/phase1'
import {
  createSavedCategorySettings,
  exportSavedCategorySettings,
  isValidSavedCategoryName,
  importSavedCategorySettings,
  normalizeSavedCategoryName,
} from './lib/phase2'
import type { Phase2Data, SavedCategorySettings, SavedPost } from './lib/phase2'
import type { Phase3Data } from './lib/phase3'
import { getMessageSourceCategory } from './lib/phase4'
import type { DirectMessage, MessageAttachmentKind, MessageCategory, MessageThread, Phase4Data } from './lib/phase4'
import { getPhase5Category } from './lib/phase5'
import type { Phase5Data, Phase5Record } from './lib/phase5'
import { getPhase6Category } from './lib/phase6'
import type { Phase6Data, Phase6Record } from './lib/phase6'
import { getLocale, setLanguage, t, useLanguage, type Language } from './i18n'
import { toggleTheme, useTheme } from './theme'
import { AutoUnfollowPanel } from './components/AutoUnfollowPanel'
import { LiveSyncBar } from './components/LiveSyncBar'
import {
  pingExtension,
  subscribeExtensionEvents,
  type LiveSyncState,
  type LiveSyncUser,
  type UnfollowJobState,
} from './lib/unfollowExtension'
import './App.css'

const pageSize = 50

type ScanStatus = 'idle' | 'scanning' | 'complete' | 'error' | 'cancelled'
type InventoryFilter = 'all' | 'issues' | 'unsupported'
type Page = 'overview' | 'follows' | 'live-follows' | 'activity' | 'interactions' | 'search' | 'inventory' | 'category' | 'saved' | 'messages' | 'phase5' | 'phase6'
type FollowList = 'followers' | 'following' | 'mutual' | 'not-following-back' | 'not-followed-back' | 'pending' | 'recent' | 'unfollowed'
type MessageCategoryFilter = 'all' | MessageCategory

const interactionTypeLabels: Record<string, string> = {
  'liked-post': 'Gönderi beğenisi',
  'liked-comment': 'Yorum beğenisi',
  comment: 'Yorum',
  'story-view': 'Hikaye görüntüleme',
  'story-like': 'Hikaye beğenisi',
  'story-poll': 'Anket yanıtı',
  'story-question': 'Soru yanıtı',
  'story-quiz': 'Test yanıtı',
  'story-emoji-slider': 'Emoji kaydırıcısı yanıtı',
  'story-reaction': 'Çıkartma tepkisi',
}

const followLabels: Record<FollowList, string> = {
  followers: 'Takipçilerin',
  following: 'Takip ettiklerin',
  mutual: 'Karşılıklı takip',
  'not-following-back': 'Seni takip etmeyenler',
  'not-followed-back': 'Senin takip etmediklerin',
  pending: 'Bekleyen takip istekleri',
  recent: 'Son takip istekleri',
  unfollowed: 'Takibi bırakılanlar',
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unitIndex = 0

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex++
  }

  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`
}

function getStatusLabel(entry: InventoryEntry): string {
  switch (entry.status) {
    case 'parsed':
      return 'JSON okundu'
    case 'parse-error':
      return entry.message ?? 'JSON okunamadı'
    case 'unsafe-path':
      return 'Güvensiz ZIP yolu reddedildi'
    case 'unsupported':
      return entry.message ?? 'Desteklenmeyen dosya'
  }
}

function formatDate(timestamp: number | null, language: Language = 'tr'): string {
  if (timestamp === null || !Number.isFinite(timestamp)) return t('Tarih yok', language)
  return new Date(timestamp).toLocaleString(getLocale(language), {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function normalizeForSearch(value: string): string {
  return value.toLocaleLowerCase('tr-TR')
}

function getSavedSourceCounts(scanResult: ArchiveScanResult, fileName: string): { files: number; errors: number } {
  const matching = scanResult.entries.filter(entry =>
    new RegExp(`(?:^|/)your_instagram_activity/saved/${fileName}$`, 'i').test(entry.path.replace(/\\/g, '/')),
  )
  return {
    files: matching.length,
    errors: matching.filter(entry => entry.status !== 'parsed').length,
  }
}

function getPhase3SourceCounts(scanResult: ArchiveScanResult): { files: number; errors: number } {
  const matching = scanResult.entries.filter(entry =>
    /(?:^|\/)your_instagram_activity\/(?:likes\/liked_(?:posts|comments)\.json|comments\/[^/]+\.json|story_interactions\/(?:stories_viewed|story_likes|polls|questions|quizzes|emoji_sliders|story_reaction_sticker_reactions)\.json)$/i.test(entry.path.replace(/\\/g, '/')),
  )
  return {
    files: matching.length,
    errors: matching.filter(entry => entry.status !== 'parsed').length,
  }
}

function getMessageSourceCounts(scanResult: ArchiveScanResult): { files: number; errors: number } {
  const matching = scanResult.entries.filter(entry => getMessageSourceCategory(entry.path) !== null)
  return {
    files: matching.length,
    errors: matching.filter(entry => entry.status !== 'parsed').length,
  }
}

function App() {
  const language = useLanguage()
  const theme = useTheme()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)
  const zipInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const workerRef = useRef<Worker | null>(null)
  const messageAttachmentUrlsRef = useRef<Map<string, string>>(new Map())
  const phase5MediaUrlsRef = useRef<Map<string, string>>(new Map())
  const [folderSelectionSupported, setFolderSelectionSupported] = useState(false)
  const [scanStatus, setScanStatus] = useState<ScanStatus>('idle')
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null)
  const [scanResult, setScanResult] = useState<ArchiveScanResult | null>(null)
  const [phase1Data, setPhase1Data] = useState<Phase1Data | null>(null)
  const [phase2Data, setPhase2Data] = useState<Phase2Data | null>(null)
  const [phase3Data, setPhase3Data] = useState<Phase3Data | null>(null)
  const [phase4Data, setPhase4Data] = useState<Phase4Data | null>(null)
  const [phase5Data, setPhase5Data] = useState<Phase5Data | null>(null)
  const [phase6Data, setPhase6Data] = useState<Phase6Data | null>(null)
  const [messageAttachmentUrls, setMessageAttachmentUrls] = useState<Map<string, string>>(() => new Map())
  const [phase5MediaUrls, setPhase5MediaUrls] = useState<Map<string, string>>(() => new Map())
  const [savedArchiveName, setSavedArchiveName] = useState('')
  const [archiveStorageMessage, setArchiveStorageMessage] = useState('')
  const [archiveRestorePending, setArchiveRestorePending] = useState(true)
  const [savedSettings, setSavedSettings] = useState<SavedCategorySettings>(createSavedCategorySettings)
  const [errorMessage, setErrorMessage] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [page, setPage] = useState<Page>('overview')
  const [followList, setFollowList] = useState<FollowList>('not-following-back')
  const [query, setQuery] = useState('')
  const [followYear, setFollowYear] = useState('all')
  const [followMonth, setFollowMonth] = useState('all')
  const [followPage, setFollowPage] = useState(0)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest')
  const [followSort, setFollowSort] = useState<'username-asc' | 'username-desc' | 'recent'>('username-asc')
  const [liveSyncState, setLiveSyncState] = useState<LiveSyncState | null>(null)
  const [followDataSource, setFollowDataSource] = useState<'archive' | 'live'>('archive')
  const [uploadedPendingRequests, setUploadedPendingRequests] = useState<FollowPerson[] | null>(null)
  const [pendingUploadName, setPendingUploadName] = useState<string | null>(null)
  const [pendingUploadError, setPendingUploadError] = useState<string | null>(null)

  const handleUploadPendingJson = async (file: File) => {
    setPendingUploadError(null)
    try {
      const raw = await file.text()
      const parsed: unknown = JSON.parse(raw)
      const people = parsePendingRequestsJson(parsed)
      if (people.length === 0) {
        setPendingUploadError(tr('Bu JSON dosyasında bekleyen takip isteği kaydı bulunamadı. Lütfen pending_follow_requests.json dosyasını seç.'))
        return
      }
      setUploadedPendingRequests(people)
      setPendingUploadName(file.name)
      setFollowPage(0)
    } catch {
      setPendingUploadError(tr('Dosya geçerli bir JSON olarak okunamadı. Lütfen pending_follow_requests.json dosyasını seç.'))
    }
  }

  const handleClearPendingJson = () => {
    setUploadedPendingRequests(null)
    setPendingUploadName(null)
    setPendingUploadError(null)
    setFollowPage(0)
  }
  const [inventoryFilter, setInventoryFilter] = useState<InventoryFilter>('all')
  const [inventoryPage, setInventoryPage] = useState(0)
  const [resultPage, setResultPage] = useState(0)
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [savedQuery, setSavedQuery] = useState('')
  const [savedCategoryFilter, setSavedCategoryFilter] = useState('__all__')
  const [savedDateFrom, setSavedDateFrom] = useState('')
  const [savedDateTo, setSavedDateTo] = useState('')
  const [savedSortOrder, setSavedSortOrder] = useState<'newest' | 'oldest'>('newest')
  const [savedPage, setSavedPage] = useState(0)
  const [savedNotice, setSavedNotice] = useState('')
  const [savedNoticeError, setSavedNoticeError] = useState(false)
  const [messageQuery, setMessageQuery] = useState('')
  const [messageCategoryFilter, setMessageCategoryFilter] = useState<MessageCategoryFilter>('all')
  const [messageSortOrder, setMessageSortOrder] = useState<'newest' | 'oldest'>('newest')
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null)
  const [conversationPage, setConversationPage] = useState(0)
  const [messagePage, setMessagePage] = useState(0)
  const [phase5CategoryFilter, setPhase5CategoryFilter] = useState('all')
  const [phase6VisibleGroups, setPhase6VisibleGroups] = useState<Set<string>>(() => new Set())
  const [phase6CategoryFilter, setPhase6CategoryFilter] = useState('all')
  const [phase6Query, setPhase6Query] = useState('')
  const [phase6DateFrom, setPhase6DateFrom] = useState('')
  const [phase6DateTo, setPhase6DateTo] = useState('')
  const [phase6SortOrder, setPhase6SortOrder] = useState<'newest' | 'oldest'>('newest')
  const [phase6Page, setPhase6Page] = useState(0)
  const deferredMessageQuery = useDeferredValue(messageQuery.trim())

  useEffect(() => {
    const folderInput = folderInputRef.current
    if (folderInput) {
      folderInput.setAttribute('webkitdirectory', '')
      folderInput.setAttribute('directory', '')
      setFolderSelectionSupported('webkitdirectory' in folderInput)
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && isMenuOpen) {
        setIsMenuOpen(false)
        menuButtonRef.current?.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      workerRef.current?.terminate()
    }
  }, [isMenuOpen])

  useEffect(() => {
    let cancelled = false
    void loadLastArchive().then(file => {
      if (cancelled) return
      if (!file) {
        setArchiveRestorePending(false)
        return
      }
      setSavedArchiveName(file.name)
      startScan({ kind: 'zip', file })
    }).catch(error => {
      if (cancelled) return
      setArchiveStorageMessage(
        `Bu tarayıcıdaki saklanan arşiv açılamadı: ${error instanceof Error ? error.message : 'Bilinmeyen depolama hatası.'}`,
      )
      setArchiveRestorePending(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => () => {
    for (const url of messageAttachmentUrlsRef.current.values()) URL.revokeObjectURL(url)
    messageAttachmentUrlsRef.current.clear()
    for (const url of phase5MediaUrlsRef.current.values()) URL.revokeObjectURL(url)
    phase5MediaUrlsRef.current.clear()
  }, [])

  const followLists = useMemo(() => {
    const followers = phase1Data?.followers ?? null
    const following = phase1Data?.following ?? null
    const followerNames = new Set(followers?.map(person => normalizeForSearch(person.username)) ?? [])

    const hasLive = liveSyncState?.status === 'completed'
    if ((page === 'live-follows' || followDataSource === 'live') && hasLive && liveSyncState) {
      const archiveTimestamps = new Map<string, number>()
      for (const list of [following, followers]) {
        if (!list) continue
        for (const p of list) {
          if (p.timestamp !== null) archiveTimestamps.set(normalizeForSearch(p.username), p.timestamp)
        }
      }
      const toFollowPeople = (users: LiveSyncUser[]): FollowPerson[] =>
        users.map(u => ({
          username: u.username,
          profileUrl: `https://www.instagram.com/${encodeURIComponent(u.username)}/`,
          timestamp: archiveTimestamps.get(normalizeForSearch(u.username)) ?? null,
        }))

      const liveFollowers = liveSyncState.followers ? toFollowPeople(liveSyncState.followers) : (page === 'live-follows' ? null : followers)
      const liveFollowing = toFollowPeople(liveSyncState.following)
      const liveFollowingNames = new Set(liveFollowing.map(p => normalizeForSearch(p.username)))
      const liveNotFollowedBack = liveSyncState.notFollowedBack
        ? toFollowPeople(liveSyncState.notFollowedBack)
        : (liveFollowers ? liveFollowers.filter(p => !liveFollowingNames.has(normalizeForSearch(p.username))) : null)

      return {
        followers: liveFollowers,
        following: liveFollowing,
        mutual: toFollowPeople(liveSyncState.mutual),
        notFollowingBack: toFollowPeople(liveSyncState.notFollowingBack),
        notFollowedBack: liveNotFollowedBack,
        pending: uploadedPendingRequests ?? phase1Data?.pendingRequests ?? null,
        recent: phase1Data?.recentRequests ?? null,
        unfollowed: phase1Data?.recentlyUnfollowed ?? null,
      }
    }

    if (page === 'live-follows') {
      return {
        followers: null,
        following: null,
        mutual: null,
        notFollowingBack: null,
        notFollowedBack: null,
        pending: uploadedPendingRequests ?? phase1Data?.pendingRequests ?? null,
        recent: null,
        unfollowed: null,
      }
    }

    const followingNames = new Set(following?.map(person => normalizeForSearch(person.username)) ?? [])

    return {
      followers,
      following,
      mutual: followers && following
        ? following.filter(person => followerNames.has(normalizeForSearch(person.username)))
        : null,
      notFollowingBack: followers && following
        ? following.filter(person => !followerNames.has(normalizeForSearch(person.username)))
        : null,
      notFollowedBack: followers && following
        ? followers.filter(person => !followingNames.has(normalizeForSearch(person.username)))
        : null,
      pending: uploadedPendingRequests ?? phase1Data?.pendingRequests ?? null,
      recent: phase1Data?.recentRequests ?? null,
      unfollowed: phase1Data?.recentlyUnfollowed ?? null,
    }
  }, [followDataSource, liveSyncState, page, phase1Data, uploadedPendingRequests])

  const allActivities = useMemo(() => [
    ...(phase1Data?.activities ?? []),
    ...(phase3Data?.interactions ?? []),
  ], [phase1Data, phase3Data])

  const currentFollowList: FollowPerson[] | null = followList === 'not-following-back'
    ? followLists.notFollowingBack
    : followList === 'not-followed-back'
      ? followLists.notFollowedBack
      : followLists[followList]
  const visiblePeople = useMemo(() => {
    if (!currentFollowList) return []
    const normalizedQuery = normalizeForSearch(query.trim())
    return currentFollowList
      .filter(person => {
        if (normalizedQuery && !normalizeForSearch(person.username).includes(normalizedQuery)) return false
        if (followYear === 'unknown') return person.timestamp === null
        if (followYear !== 'all') {
          if (person.timestamp === null) return false
          const date = new Date(person.timestamp)
          if (date.getFullYear() !== Number(followYear)) return false
          if (followMonth !== 'all' && date.getMonth() !== Number(followMonth)) return false
        }
        return true
      })
      .sort((left, right) => {
        if (followSort === 'recent') return (right.timestamp ?? 0) - (left.timestamp ?? 0)
        const order = left.username.localeCompare(right.username, 'tr')
        return followSort === 'username-asc' ? order : -order
      })
  }, [currentFollowList, followMonth, followSort, followYear, query])

  const followYears = useMemo(() => {
    if (!currentFollowList) return []
    return Array.from(new Set(currentFollowList
      .flatMap(person => person.timestamp === null ? [] : [new Date(person.timestamp).getFullYear()])))
      .sort((left, right) => right - left)
  }, [currentFollowList])

  const followMonths = useMemo(() => {
    if (!currentFollowList || followYear === 'all' || followYear === 'unknown') return []
    return Array.from(new Set(currentFollowList
      .flatMap(person => {
        if (person.timestamp === null) return []
        const date = new Date(person.timestamp)
        return date.getFullYear() === Number(followYear) ? [date.getMonth()] : []
      })))
      .sort((left, right) => left - right)
  }, [currentFollowList, followYear])

  const followPageCount = Math.ceil(visiblePeople.length / pageSize)
  const pagePeople = visiblePeople.slice(followPage * pageSize, (followPage + 1) * pageSize)

  const visibleActivities = useMemo(() => {
    if (!phase1Data) return []
    const normalizedQuery = normalizeForSearch(query.trim())
    const start = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null
    const end = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null
    return allActivities
      .filter(activity => {
        if (page === 'interactions' && !activity.interactionType) return false
        if (page === 'category' && selectedCategory !== 'all' && activity.category !== selectedCategory) return false
        if ((page === 'search' || page === 'activity') && categoryFilter !== 'all' && activity.category !== categoryFilter) return false
        if (normalizedQuery) {
          const searchable = normalizeForSearch(`${activity.action} ${activity.summary} ${activity.sourcePath}`)
          if (!searchable.includes(normalizedQuery)) return false
        }
        if (start !== null && (activity.occurredAt === null || activity.occurredAt < start)) return false
        if (end !== null && (activity.occurredAt === null || activity.occurredAt > end)) return false
        return true
      })
      .sort((left, right) => {
        if (left.occurredAt === null) return right.occurredAt === null ? 0 : 1
        if (right.occurredAt === null) return -1
        const difference = left.occurredAt - right.occurredAt
        return sortOrder === 'newest' ? -difference : difference
      })
  }, [allActivities, categoryFilter, dateFrom, dateTo, page, phase1Data, query, selectedCategory, sortOrder])

  const searchedPeople = useMemo(() => {
    if (!phase1Data || !query.trim()) return []
    const normalizedQuery = normalizeForSearch(query.trim())
    const people = [
      ...(phase1Data.followers ?? []),
      ...(phase1Data.following ?? []),
      ...(phase1Data.pendingRequests ?? []),
      ...(phase1Data.recentRequests ?? []),
      ...(phase1Data.recentlyUnfollowed ?? []),
    ]
    const unique = new Map<string, FollowPerson>()
    for (const person of people) {
      if (normalizeForSearch(person.username).includes(normalizedQuery)) {
        unique.set(normalizeForSearch(person.username), person)
      }
    }
    return Array.from(unique.values()).slice(0, pageSize)
  }, [phase1Data, query])

  const visibleSavedPosts = useMemo(() => {
    if (!phase2Data) return []
    const normalizedQuery = normalizeForSearch(savedQuery.trim())
    const start = savedDateFrom ? new Date(`${savedDateFrom}T00:00:00`).getTime() : null
    const end = savedDateTo ? new Date(`${savedDateTo}T23:59:59.999`).getTime() : null
    return phase2Data.savedPosts
      .filter(post => {
        const categories = savedSettings.assignments[post.id] ?? []
        if (savedCategoryFilter === '__uncategorized__' && categories.length > 0) return false
        if (savedCategoryFilter.startsWith('category:') && !categories.includes(savedCategoryFilter.slice('category:'.length))) return false
        if (normalizedQuery) {
          const searchable = normalizeForSearch([
            post.title,
            post.description,
            post.account,
            post.urlText,
            ...post.details.flatMap(field => [field.label, field.value]),
            ...post.media.flatMap(field => [field.label, field.value]),
          ].filter(Boolean).join(' '))
          if (!searchable.includes(normalizedQuery)) return false
        }
        if (start !== null && (post.timestamp === null || post.timestamp < start)) return false
        if (end !== null && (post.timestamp === null || post.timestamp > end)) return false
        return true
      })
      .sort((left, right) => {
        if (left.timestamp === null) return right.timestamp === null ? 0 : 1
        if (right.timestamp === null) return -1
        const difference = left.timestamp - right.timestamp
        return savedSortOrder === 'newest' ? -difference : difference
      })
  }, [phase2Data, savedCategoryFilter, savedDateFrom, savedDateTo, savedQuery, savedSettings, savedSortOrder])

  const visibleThreads = useMemo(() => {
    if (!phase4Data) return []
    const normalizedQuery = normalizeForSearch(deferredMessageQuery)
    return phase4Data.threads
      .filter(thread => {
        if (messageCategoryFilter !== 'all' && thread.category !== messageCategoryFilter) return false
        if (!normalizedQuery) return true
        if (normalizeForSearch(`${thread.title ?? ''} ${thread.participants.join(' ')}`).includes(normalizedQuery)) return true
        return thread.messages.some(message => normalizeForSearch([
          message.sender ?? '',
          message.content ?? '',
          message.sharedContent?.text ?? '',
        ].join(' ')).includes(normalizedQuery))
      })
      .sort((left, right) => {
        if (left.lastMessageAt === null) return right.lastMessageAt === null ? 0 : 1
        if (right.lastMessageAt === null) return -1
        const difference = left.lastMessageAt - right.lastMessageAt
        return messageSortOrder === 'newest' ? -difference : difference
      })
  }, [deferredMessageQuery, messageCategoryFilter, messageSortOrder, phase4Data])

  const phase5SourceOptions = useMemo(() => {
    if (!scanResult) return []
    const options = new Map<string, { key: string; label: string; files: number; errors: number; records: number }>()
    for (const entry of scanResult.entries) {
      const category = getPhase5Category(entry.path)
      if (!category) continue
      const option = options.get(category.key) ?? { ...category, files: 0, errors: 0, records: 0 }
      option.files++
      if (entry.status !== 'parsed') option.errors++
      options.set(category.key, option)
    }
    for (const group of phase5Data?.groups ?? []) {
      const option = options.get(group.key)
      if (option) option.records = group.records.length
    }
    return Array.from(options.values()).sort((left, right) => left.label.localeCompare(right.label, 'tr'))
  }, [phase5Data, scanResult])

  const visiblePhase5Records = useMemo(() => {
    const normalizedQuery = normalizeForSearch(query.trim())
    const start = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null
    const end = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null
    return (phase5Data?.groups ?? [])
      .filter(group => phase5CategoryFilter === 'all' || group.key === phase5CategoryFilter)
      .flatMap(group => group.records)
      .filter(record => {
        if (normalizedQuery && !normalizeForSearch([
          ...record.details.flatMap(detail => [detail.label, detail.value]),
          record.sourcePath,
        ].join(' ')).includes(normalizedQuery)) return false
        if (start !== null && (record.occurredAt === null || record.occurredAt < start)) return false
        if (end !== null && (record.occurredAt === null || record.occurredAt > end)) return false
        return true
      })
      .sort((left, right) => {
        if (left.occurredAt === null) return right.occurredAt === null ? 0 : 1
        if (right.occurredAt === null) return -1
        const difference = left.occurredAt - right.occurredAt
        return sortOrder === 'newest' ? -difference : difference
      })
  }, [dateFrom, dateTo, phase5CategoryFilter, phase5Data, query, sortOrder])

  const phase6SourceOptions = useMemo(() => {
    if (!scanResult) return []
    const options = new Map<string, { key: string; label: string; files: number; errors: number; records: number }>()
    for (const entry of scanResult.entries) {
      const category = getPhase6Category(entry.path)
      if (!category) continue
      const option = options.get(category.key) ?? { ...category, files: 0, errors: 0, records: 0 }
      option.files++
      if (entry.status !== 'parsed') option.errors++
      options.set(category.key, option)
    }
    for (const group of phase6Data?.groups ?? []) {
      const option = options.get(group.key)
      if (option) option.records = group.records.length
    }
    return Array.from(options.values()).sort((left, right) => left.label.localeCompare(right.label, 'tr'))
  }, [phase6Data, scanResult])

  const visiblePhase6Records = useMemo(() => {
    const normalizedQuery = normalizeForSearch(phase6Query.trim())
    const start = phase6DateFrom ? new Date(`${phase6DateFrom}T00:00:00`).getTime() : null
    const end = phase6DateTo ? new Date(`${phase6DateTo}T23:59:59.999`).getTime() : null
    return (phase6Data?.groups ?? [])
      .filter(group => phase6VisibleGroups.has(group.key))
      .filter(group => phase6CategoryFilter === 'all' || group.key === phase6CategoryFilter)
      .flatMap(group => group.records)
      .filter(record => {
        if (normalizedQuery && !normalizeForSearch([
          ...record.details.flatMap(detail => [detail.label, detail.value]),
          record.sourcePath,
        ].join(' ')).includes(normalizedQuery)) return false
        if (start !== null && (record.occurredAt === null || record.occurredAt < start)) return false
        if (end !== null && (record.occurredAt === null || record.occurredAt > end)) return false
        return true
      })
      .sort((left, right) => {
        if (left.occurredAt === null) return right.occurredAt === null ? 0 : 1
        if (right.occurredAt === null) return -1
        const difference = left.occurredAt - right.occurredAt
        return phase6SortOrder === 'newest' ? -difference : difference
      })
  }, [phase6CategoryFilter, phase6DateFrom, phase6DateTo, phase6Data, phase6Query, phase6SortOrder, phase6VisibleGroups])

  const conversationPageCount = Math.ceil(visibleThreads.length / pageSize)
  const pageThreads = visibleThreads.slice(conversationPage * pageSize, (conversationPage + 1) * pageSize)
  const selectedThread = visibleThreads.find(thread => thread.id === selectedThreadId) ?? visibleThreads[0] ?? null
  const orderedMessages = useMemo(() => {
    if (!selectedThread) return []
    return [...selectedThread.messages].sort((left, right) => {
      if (left.timestamp === null) return right.timestamp === null ? 0 : 1
      if (right.timestamp === null) return -1
      const difference = left.timestamp - right.timestamp
      return messageSortOrder === 'newest' ? -difference : difference
    })
  }, [messageSortOrder, selectedThread])
  const messagePageCount = Math.ceil(orderedMessages.length / pageSize)
  const pageMessages = orderedMessages.slice(messagePage * pageSize, (messagePage + 1) * pageSize)
  const phase5PageCount = Math.ceil(visiblePhase5Records.length / pageSize)
  const pagePhase5Records = visiblePhase5Records.slice(resultPage * pageSize, (resultPage + 1) * pageSize)
  const phase6PageCount = Math.ceil(visiblePhase6Records.length / pageSize)
  const pagePhase6Records = visiblePhase6Records.slice(phase6Page * pageSize, (phase6Page + 1) * pageSize)
  const pageCount = Math.ceil(visibleActivities.length / pageSize)
  const pageActivities = visibleActivities.slice(resultPage * pageSize, (resultPage + 1) * pageSize)
  const savedPageCount = Math.ceil(visibleSavedPosts.length / pageSize)
  const pageSavedPosts = visibleSavedPosts.slice(savedPage * pageSize, (savedPage + 1) * pageSize)
  const savedPostSourceCounts = scanResult ? getSavedSourceCounts(scanResult, 'saved_posts.json') : { files: 0, errors: 0 }
  const savedCollectionSourceCounts = scanResult ? getSavedSourceCounts(scanResult, 'saved_collections.json') : { files: 0, errors: 0 }

  const visibleEntries = useMemo(() => {
    if (!scanResult) return []
    if (inventoryFilter === 'issues') {
      return scanResult.entries.filter(entry => entry.status === 'parse-error' || entry.status === 'unsafe-path')
    }
    if (inventoryFilter === 'unsupported') return scanResult.entries.filter(entry => entry.status === 'unsupported')
    return scanResult.entries
  }, [inventoryFilter, scanResult])
  const inventoryPageCount = Math.ceil(visibleEntries.length / pageSize)
  const inventoryPageEntries = visibleEntries.slice(inventoryPage * pageSize, (inventoryPage + 1) * pageSize)

  function startScan(request: ScanRequest) {
    workerRef.current?.terminate()
    clearMessageAttachmentUrls()
    clearPhase5MediaUrls()
    setScanResult(null)
    setPhase1Data(null)
    setPhase2Data(null)
    setPhase3Data(null)
    setPhase4Data(null)
    setPhase5Data(null)
    setPhase6Data(null)
    setPhase6VisibleGroups(new Set())
    setSavedSettings(createSavedCategorySettings())
    setSavedQuery('')
    setSavedCategoryFilter('__all__')
    setSavedDateFrom('')
    setSavedDateTo('')
    setSavedPage(0)
    setSavedNotice('')
    setSavedNoticeError(false)
    setMessageQuery('')
    setMessageCategoryFilter('all')
    setMessageSortOrder('newest')
    setSelectedThreadId(null)
    setConversationPage(0)
    setMessagePage(0)
    setPhase5CategoryFilter('all')
    setPhase6CategoryFilter('all')
    setPhase6Query('')
    setPhase6DateFrom('')
    setPhase6DateTo('')
    setPhase6SortOrder('newest')
    setPhase6Page(0)
    setFollowYear('all')
    setFollowMonth('all')
    setFollowPage(0)
    setPage('overview')
    const totalBytes = request.kind === 'zip'
      ? request.file.size
      : request.files.reduce((total, item) => total + item.file.size, 0)
    setScanProgress({
      processedFiles: 0,
      processedBytes: 0,
      totalFiles: request.kind === 'folder' ? request.files.length : undefined,
      totalBytes,
    })
    setErrorMessage('')
    setScanStatus('scanning')

    try {
      const worker = new Worker(new URL('./workers/archive.worker.ts', import.meta.url), { type: 'module' })
      workerRef.current = worker
      worker.onmessage = (event: MessageEvent<ScanResponse>) => {
        const response = event.data
        if (response.type === 'progress') {
          setScanProgress(response.progress)
          return
        }

        worker.terminate()
        workerRef.current = null
        if (response.type === 'error') {
          setArchiveRestorePending(false)
          setErrorMessage(response.message)
          setScanStatus('error')
          return
        }

        setScanResult(buildScanResult(response.source, response.entries, response.archiveBytes, response.jsonBytes))
        setPhase1Data(response.phase1Data)
        setPhase2Data(response.phase2Data)
        setPhase3Data(response.phase3Data)
        clearMessageAttachmentUrls()
        const attachmentUrls = new Map(response.phase4Data.attachments.map(attachment => [
          attachment.path,
          URL.createObjectURL(attachment.blob),
        ]))
        messageAttachmentUrlsRef.current = attachmentUrls
        setMessageAttachmentUrls(attachmentUrls)
        setPhase4Data(response.phase4Data)
        const phase5Urls = new Map(response.phase5Data.media.map(media => [
          media.path,
          URL.createObjectURL(media.blob),
        ]))
        phase5MediaUrlsRef.current = phase5Urls
        setPhase5MediaUrls(phase5Urls)
        setPhase5Data(response.phase5Data)
        setPhase6Data(response.phase6Data)
        setPhase6VisibleGroups(new Set())
        setSavedSettings(createSavedCategorySettings())
        setArchiveRestorePending(false)
        setScanStatus('complete')

        if (request.kind === 'zip') {
          setArchiveStorageMessage('Tarama tamamlandı. ZIP bu tarayıcıda saklanıyor…')
          void saveLastArchive(request.file).then(persistent => {
            setSavedArchiveName(request.file.name)
            setArchiveStorageMessage(persistent
              ? ''
              : 'ZIP bu tarayıcıda saklandı; tarayıcı depolama alanını temizlemek arşivi silebilir.')
          }).catch(error => {
            setArchiveStorageMessage(
              `Tarama tamamlandı ancak ZIP bu tarayıcıya kaydedilemedi: ${error instanceof Error ? error.message : 'Tarayıcı alanı yetersiz olabilir.'}`,
            )
          })
        } else {
          void removeLastArchive().then(() => {
            setSavedArchiveName('')
            setArchiveStorageMessage('Seçilen klasör yalnızca bu sekmede kullanılır; yenilemeden sonra yeniden seçilmelidir.')
          }).catch(error => {
            setArchiveStorageMessage(
              `Klasör tarandı ancak önceki saklanan ZIP silinemedi: ${error instanceof Error ? error.message : 'Bilinmeyen depolama hatası.'}`,
            )
          })
        }
      }

      worker.onerror = () => {
        worker.terminate()
        workerRef.current = null
        setArchiveRestorePending(false)
        setErrorMessage('Arşiv tarayıcısı durdu. Dosya bozuk veya tarayıcı tarafından okunamıyor olabilir.')
        setScanStatus('error')
      }
      worker.postMessage(request)
    } catch {
      workerRef.current?.terminate()
      workerRef.current = null
      setArchiveRestorePending(false)
      setErrorMessage('Tarayıcı arşiv işçisini başlatamadı. Sayfayı yenileyip tekrar dene.')
      setScanStatus('error')
    }
  }

  async function clearSavedArchive() {
    if (!window.confirm(tr('Bu tarayıcıda saklanan Instagram ZIP arşivi ve açık kayıtlar silinsin mi?'))) return
    try {
      await removeLastArchive()
      workerRef.current?.terminate()
      workerRef.current = null
      clearMessageAttachmentUrls()
      clearPhase5MediaUrls()
      setScanResult(null)
      setPhase1Data(null)
      setPhase2Data(null)
      setPhase3Data(null)
      setPhase4Data(null)
      setPhase5Data(null)
      setPhase6Data(null)
      setPhase6VisibleGroups(new Set())
      setSavedSettings(createSavedCategorySettings())
      setScanProgress(null)
      setScanStatus('idle')
      setErrorMessage('')
      setQuery('')
      setFollowList('not-following-back')
      setFollowYear('all')
      setFollowMonth('all')
      setFollowPage(0)
      setCategoryFilter('all')
      setDateFrom('')
      setDateTo('')
      setSortOrder('newest')
      setFollowSort('username-asc')
      setInventoryFilter('all')
      setInventoryPage(0)
      setResultPage(0)
      setSelectedCategory('all')
      setSavedQuery('')
      setSavedCategoryFilter('__all__')
      setSavedDateFrom('')
      setSavedDateTo('')
      setSavedSortOrder('newest')
      setSavedPage(0)
      setSavedNotice('')
      setSavedNoticeError(false)
      setMessageQuery('')
      setMessageCategoryFilter('all')
      setMessageSortOrder('newest')
      setSelectedThreadId(null)
      setConversationPage(0)
      setMessagePage(0)
      setPhase5CategoryFilter('all')
      setPhase6CategoryFilter('all')
      setPhase6Query('')
      setPhase6DateFrom('')
      setPhase6DateTo('')
      setPhase6SortOrder('newest')
      setPhase6Page(0)
      setSavedArchiveName('')
      setArchiveStorageMessage('')
      setPage('overview')
    } catch (error) {
      setArchiveStorageMessage(
        `Arşiv bu tarayıcıdan silinemedi: ${error instanceof Error ? error.message : 'Bilinmeyen depolama hatası.'}`,
      )
    }
  }

  function selectZip(file?: File) {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.zip')) {
      workerRef.current?.terminate()
      workerRef.current = null
      setScanProgress(null)
      setErrorMessage('Lütfen .zip uzantılı bir Instagram dışa aktarım dosyası seç.')
      setScanStatus('error')
      setScanResult(null)
      setPhase1Data(null)
      setPhase2Data(null)
      setPhase3Data(null)
      setPhase4Data(null)
      setPhase5Data(null)
      setPhase6Data(null)
      setPhase6VisibleGroups(new Set())
      clearMessageAttachmentUrls()
      clearPhase5MediaUrls()
      setSavedSettings(createSavedCategorySettings())
      return
    }
    startScan({ kind: 'zip', file })
  }

  function handleZipChange(event: ChangeEvent<HTMLInputElement>) {
    selectZip(event.currentTarget.files?.[0])
    event.currentTarget.value = ''
  }

  function handleFolderChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (files.length === 0) {
      workerRef.current?.terminate()
      workerRef.current = null
      setScanProgress(null)
      setErrorMessage('Seçilen klasörde okunabilir dosya bulunamadı.')
      setScanStatus('error')
      setScanResult(null)
      setPhase1Data(null)
      setPhase2Data(null)
      setPhase3Data(null)
      setPhase4Data(null)
      setPhase5Data(null)
      setPhase6Data(null)
      setPhase6VisibleGroups(new Set())
      clearMessageAttachmentUrls()
      clearPhase5MediaUrls()
      setSavedSettings(createSavedCategorySettings())
      return
    }
    startScan({
      kind: 'folder',
      files: files.map(file => ({ file, path: file.webkitRelativePath || file.name })),
    })
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setIsDragging(false)
    selectZip(event.dataTransfer.files[0])
  }

  function cancelScan() {
    workerRef.current?.terminate()
    workerRef.current = null
    setArchiveRestorePending(false)
    setScanProgress(null)
    setScanStatus('cancelled')
  }

  function clearMessageAttachmentUrls() {
    for (const url of messageAttachmentUrlsRef.current.values()) URL.revokeObjectURL(url)
    messageAttachmentUrlsRef.current.clear()
    setMessageAttachmentUrls(new Map())
  }

  function clearPhase5MediaUrls() {
    for (const url of phase5MediaUrlsRef.current.values()) URL.revokeObjectURL(url)
    phase5MediaUrlsRef.current.clear()
    setPhase5MediaUrls(new Map())
  }

  function navigate(nextPage: Page, nextCategory = 'all') {
    setPage(nextPage)
    setSelectedCategory(nextCategory)
    setResultPage(0)
    setIsMenuOpen(false)
  }

  function runSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCategoryFilter('all')
    navigate('search')
  }

  function addSavedCategory(name: string): boolean {
    const trimmed = name.trim()
    if (!trimmed) return false
    if (!isValidSavedCategoryName(trimmed)) {
      setSavedNotice('Kategori adı 1–60 karakter olmalı ve kontrol karakteri içermemelidir.')
      setSavedNoticeError(true)
      return false
    }
    if (savedSettings.categories.some(category => normalizeSavedCategoryName(category) === normalizeSavedCategoryName(trimmed))) {
      setSavedNotice('Bu kategori zaten var.')
      setSavedNoticeError(true)
      return false
    }
    if (savedSettings.categories.length >= 100) {
      setSavedNotice('En fazla 100 kategori oluşturabilirsin.')
      setSavedNoticeError(true)
      return false
    }
    setSavedSettings(current => ({ ...current, categories: [...current.categories, trimmed] }))
    setSavedNotice('Kategori oluşturuldu. Ayarlar bu oturumda tutuluyor.')
    setSavedNoticeError(false)
    return true
  }

  function removeSavedCategory(name: string) {
    setSavedSettings(current => {
      const assignments: Record<string, string[]> = {}
      for (const [postId, categories] of Object.entries(current.assignments)) {
        const remaining = categories.filter(category => category !== name)
        if (remaining.length > 0) assignments[postId] = remaining
      }
      return { categories: current.categories.filter(category => category !== name), assignments }
    })
    if (savedCategoryFilter === `category:${name}`) setSavedCategoryFilter('__all__')
    setSavedNotice(`“${name}” kategorisi ve atamaları kaldırıldı.`)
    setSavedNoticeError(false)
  }

  function toggleSavedPostCategory(post: SavedPost, category: string, checked: boolean) {
    setSavedSettings(current => {
      const existing = current.assignments[post.id] ?? []
      const categories = checked
        ? Array.from(new Set([...existing, category]))
        : existing.filter(value => value !== category)
      const assignments = { ...current.assignments }
      if (categories.length > 0) assignments[post.id] = categories
      else delete assignments[post.id]
      return { ...current, assignments }
    })
    setSavedNotice('')
  }

  function handleExportSavedSettings() {
    if (!phase2Data) return
    const file = new Blob([exportSavedCategorySettings(phase2Data, savedSettings)], { type: 'application/json' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = 'instagram-kategori-ayarlari.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
    setSavedNotice('Kategori ayarları JSON olarak indirildi; arşiv içeriği dışa aktarılmadı.')
    setSavedNoticeError(false)
  }

  async function handleImportSavedSettings(file?: File) {
    if (!file || !phase2Data) return
    if (file.size > 10 * 1024 * 1024) {
      setSavedNotice('Kategori ayarları dosyası 10 MB sınırını aşıyor.')
      setSavedNoticeError(true)
      return
    }
    try {
      const imported = importSavedCategorySettings(JSON.parse(await file.text()) as unknown, phase2Data)
      setSavedSettings(imported.settings)
      setSavedCategoryFilter('__all__')
      setSavedPage(0)
      setSavedNotice(
        `${imported.matchedCount} kayda kategori atandı.` +
        (imported.unmatchedCount > 0 ? ` ${imported.unmatchedCount} kayıt bu arşivde bulunamadı ve atlandı.` : ''),
      )
      setSavedNoticeError(false)
    } catch (error) {
      setSavedNotice(error instanceof Error ? error.message : 'Kategori ayarları içe aktarılamadı.')
      setSavedNoticeError(true)
    }
  }

  const progressValue = scanProgress
    ? scanProgress.totalBytes
      ? Math.min(100, (scanProgress.processedBytes / scanProgress.totalBytes) * 100)
      : scanProgress.totalFiles
        ? Math.min(100, (scanProgress.processedFiles / scanProgress.totalFiles) * 100)
        : 0
    : 0

  const categoryKeys = scanResult?.categories.map(category => category.key) ?? []
  const activeTitle = page === 'category'
    ? categoryLabels[selectedCategory] ?? 'Kategori'
    : page === 'overview'
      ? 'Genel bakış'
      : page === 'live-follows'
        ? 'Canlı Instagram taraması'
      : page === 'follows'
        ? 'Takip ilişkileri'
        : page === 'messages'
          ? 'Mesajlar'
          : page === 'phase5'
            ? 'Medya ve diğer hareketler'
            : page === 'phase6'
              ? 'Kişisel bilgiler ve güvenlik'
        : page === 'activity'
          ? 'Etkinlik akışı'
          : page === 'interactions'
            ? 'Beğeni ve hikaye etkileşimleri'
          : page === 'search'
            ? 'Arşivde ara'
            : page === 'saved'
              ? 'Kaydedilenler'
              : 'Dosya envanteri'
  const activeActivityCategory = page === 'category'
    ? selectedCategory
    : page === 'search' || page === 'activity'
      ? categoryFilter
      : 'all'
  const supportedActivitySources = [...(phase1Data?.activitySources ?? []), ...(phase3Data?.interactionSources ?? [])]
  const categoryHasActivitySource = activeActivityCategory === 'all' ||
    supportedActivitySources.some(source => getCategoryKey(source) === activeActivityCategory)
  const phase3SourceCounts = scanResult ? getPhase3SourceCounts(scanResult) : { files: 0, errors: 0 }
  const phase4SourceCounts = scanResult ? getMessageSourceCounts(scanResult) : { files: 0, errors: 0 }
  const messageCount = phase4Data?.threads.reduce((total, thread) => total + thread.messages.length, 0) ?? 0
  const phase5RecordCount = phase5Data?.groups.reduce((total, group) => total + group.records.length, 0) ?? 0
  const phase5SourceFiles = phase5SourceOptions.reduce((total, group) => total + group.files, 0)
  const phase5SourceErrors = phase5SourceOptions.reduce((total, group) => total + group.errors, 0)
  const phase6RecordCount = phase6Data?.groups.reduce((total, group) => total + group.records.length, 0) ?? 0
  const phase6SourceFiles = phase6SourceOptions.reduce((total, group) => total + group.files, 0)
  const phase6SourceErrors = phase6SourceOptions.reduce((total, group) => total + group.errors, 0)
  const phase6VisibleGroupCount = phase6SourceOptions.filter(group => phase6VisibleGroups.has(group.key)).length
  const phase6SelectedGroupHidden = phase6CategoryFilter !== 'all' && !phase6VisibleGroups.has(phase6CategoryFilter)
  const phase6EmptyMessage = phase6SourceFiles === 0
    ? 'Bu arşivde kişisel bilgi veya güvenlik kaynağı bulunmuyor. Bu, ilgili bilgilerin hesapta hiç olmadığı anlamına gelmez.'
    : phase6Data?.sources.length === 0
      ? 'Kişisel bilgi ve güvenlik dosyaları envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.'
      : phase6SelectedGroupHidden || phase6VisibleGroupCount === 0
        ? 'Kayıtlar başlangıçta gizlidir. İncelemek istediğin kategori için Görüntüle düğmesini seç.'
        : phase6RecordCount === 0
          ? 'Okunan kişisel bilgi ve güvenlik dosyalarında kayıt bulunmuyor.'
          : phase6SourceErrors > 0
            ? `Bu filtrelerle eşleşen kayıt yok. ${phase6SourceErrors} dosya okunamadığından sonuçlar eksik olabilir.`
            : 'Bu filtrelerle eşleşen kayıt yok.'
  const phase5EmptyMessage = phase5SourceFiles === 0
    ? 'Bu arşivde Faz 5 kaynak dosyası bulunmuyor. Bu, ilgili etkinliklerin hiç olmadığı anlamına gelmez.'
    : phase5Data?.sources.length === 0
      ? 'Faz 5 dosyaları envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.'
      : phase5RecordCount === 0
        ? 'Okunan Faz 5 dosyalarında kayıt bulunmuyor.'
        : phase5SourceErrors > 0
          ? `Bu filtrelerle eşleşen kayıt yok. ${phase5SourceErrors} dosya okunamadığından sonuçlar eksik olabilir.`
          : 'Bu filtrelerle eşleşen kayıt yok.'
  const messageSubtitle = phase4SourceCounts.files === 0
    ? tr('Bu dışa aktarımda mesaj dosyası bulunmuyor; mesaj sayısı belirlenemiyor.')
    : language === 'en'
      ? `${messageCount.toLocaleString(locale)} readable messages · ${phase4Data?.threads.length ?? 0} conversations · ${phase4SourceCounts.files} files${phase4SourceCounts.errors > 0 ? ` · ${phase4SourceCounts.errors} files unreadable; results may be incomplete` : ''} · export snapshot`
      : `${messageCount.toLocaleString(locale)} okunabilen mesaj · ${phase4Data?.threads.length ?? 0} konuşma · ${phase4SourceCounts.files} dosya${phase4SourceCounts.errors > 0 ? ` · ${phase4SourceCounts.errors} dosya okunamadı; sonuçlar eksik olabilir` : ''} · dışa aktarım anlık görüntüsü`
  const messageEmptyMessage = phase4SourceCounts.files === 0
    ? 'Bu arşivde mesaj dosyası bulunmuyor. Bu, hiç mesaj olmadığı anlamına gelmez.'
    : phase4Data?.sources.length === 0
      ? 'Mesaj dosyaları envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.'
      : messageCount === 0
        ? 'Okunan mesaj dosyalarında konuşma kaydı bulunmuyor.'
        : 'Bu filtrelerle eşleşen konuşma yok.'
  const interactionEmptyMessage = phase3SourceCounts.files === 0
    ? 'Bu arşivde beğeni, yorum veya hikaye etkileşimi dosyası bulunmuyor. Bu, hiç etkileşim olmadığı anlamına gelmez.'
    : phase3Data?.interactionSources.length === 0
      ? 'Etkileşim dosyası envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.'
      : (phase3Data?.interactions.length ?? 0) === 0
        ? 'Okunan etkileşim dosyalarında kayıt bulunmuyor.'
        : phase3SourceCounts.errors > 0
          ? `Bu filtrelerle eşleşen etkileşim yok. ${phase3SourceCounts.errors} dosya okunamadığından sonuçlar eksik olabilir.`
          : 'Bu filtrelerle eşleşen etkileşim yok.'
  const interactionCountKnown = phase3SourceCounts.files > 0 &&
    phase3SourceCounts.errors === 0 &&
    (phase3Data?.interactionSources.length ?? 0) > 0
  const activityCountKnown = page === 'interactions'
    ? interactionCountKnown
    : activeActivityCategory === 'all'
      ? supportedActivitySources.length > 0
      : categoryHasActivitySource
  const activityEmptyMessage = page === 'interactions'
    ? interactionEmptyMessage
    : allActivities.length === 0
      ? 'Desteklenen etkinlik kaynağı yok. Kısmi dışa aktarımda bulunmayan dosyalar sıfır etkinlik olarak değerlendirilmez.'
      : !categoryHasActivitySource
        ? 'Bu kategori için desteklenen etkinlik dosyası yok. Dosyaların durumunu envanterden inceleyebilirsin.'
        : 'Bu filtrelerle eşleşen etkinlik yok.'
  const activitySubtitle = page === 'interactions'
    ? phase3SourceCounts.files === 0
      ? tr('Bu dışa aktarımda etkileşim dosyası bulunmuyor; kayıt sayısı belirlenemiyor.')
      : language === 'en'
        ? `${(phase3Data?.interactions.length ?? 0).toLocaleString(locale)} readable interactions · ${phase3SourceCounts.files} files${phase3SourceCounts.errors > 0 ? ` · ${phase3SourceCounts.errors} files unreadable; results may be incomplete` : ''} · export snapshot`
        : `${(phase3Data?.interactions.length ?? 0).toLocaleString(locale)} okunabilen etkileşim kaydı · ${phase3SourceCounts.files} dosya${phase3SourceCounts.errors > 0 ? ` · ${phase3SourceCounts.errors} dosya okunamadı; sonuçlar eksik olabilir` : ''} · dışa aktarım anlık görüntüsü`
    : allActivities.length === 0
      ? tr('Bu dışa aktarımda desteklenen etkinlik dosyası bulunmuyor.')
      : !categoryHasActivitySource
        ? tr('Bu kategori için desteklenen etkinlik dosyası yok; envanterdeki dosya sayısı etkinlik sayısı değildir.')
        : tr(`${visibleActivities.length.toLocaleString(locale)} kayıt · dışa aktarım anlık görüntüsü`)

  return (
    <div className="app-shell">
      <header className="topbar">
        {scanResult && (
          <button
            ref={menuButtonRef}
            className="menu-button"
            type="button"
            aria-label={tr('Ana menüyü aç')}
            aria-expanded={isMenuOpen}
            aria-controls="app-navigation"
            onClick={() => setIsMenuOpen(open => !open)}
          >☰</button>
        )}
        <a className="brand" href="./" aria-label={tr('Insta Web ana sayfa')} onClick={event => {
          event.preventDefault()
          navigate('overview')
        }}>
          <img className="brand-mark-img" src="./logo.png" alt="" aria-hidden="true" width={34} height={34} />
          <span>
            <span className="brand-name">Insta Web</span>
            <span className="brand-sub">{tr('Takip Yöneticisi & Arşiv')}</span>
          </span>
        </a>
        <div className="topbar-mode-nav" role="navigation" aria-label={tr('Hızlı geçiş')}>
          <button
            type="button"
            className={`topbar-mode-btn${page === 'live-follows' ? ' active' : ''}`}
            onClick={() => {
              if (followList === 'recent' || followList === 'unfollowed') {
                setFollowList('not-following-back')
              }
              setFollowPage(0)
              navigate('live-follows')
            }}
          >
            <span aria-hidden="true">⚡</span> {tr('Canlı tarama')}
          </button>
          {!scanResult && page === 'live-follows' && (
            <button
              type="button"
              className="topbar-mode-btn"
              onClick={() => navigate('overview')}
            >
              <span aria-hidden="true">↥</span> {tr('ZIP arşivi')}
            </button>
          )}
        </div>
        {scanResult && (
          <form className="global-search" role="search" onSubmit={runSearch}>
            <label className="visually-hidden" htmlFor="global-query">{tr('Tüm arşivde ara')}</label>
            <input id="global-query" value={query} onChange={event => setQuery(event.target.value)} placeholder={tr('Arşivde ara: hesap, yorum, etkinlik…')} />
            <button className="button" type="submit">{tr('Ara')}</button>
          </form>
        )}
        <div className="topbar-spacer" />
        {scanResult && <span className="crumb">{tr('Arşivim')} <span aria-hidden="true">/</span> <strong>{tr(activeTitle)}</strong></span>}
        <span className="privacy-pill"><span aria-hidden="true">●</span> {tr('Yalnızca bu tarayıcıda')}</span>
        <div className="topbar-controls">
          <div className="lang-switch" role="group" aria-label={tr('Dil seç')}>
            <button type="button" className={language === 'tr' ? 'active' : ''} aria-pressed={language === 'tr'} onClick={() => setLanguage('tr')}>TR</button>
            <button type="button" className={language === 'en' ? 'active' : ''} aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>EN</button>
          </div>
          <button
            className="theme-toggle"
            type="button"
            aria-label={theme === 'dark' ? tr('Açık temaya geç') : tr('Koyu temaya geç')}
            aria-pressed={theme === 'dark'}
            title={theme === 'dark' ? tr('Açık tema') : tr('Koyu tema')}
            onClick={toggleTheme}
          >
            <span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
          </button>
        </div>
        {savedArchiveName && (
          <button className="text-button storage-delete" type="button" disabled={scanStatus === 'scanning'} onClick={() => void clearSavedArchive()}>
            {tr("Saklanan ZIP'i sil")}
          </button>
        )}
      </header>

      {scanResult && isMenuOpen && (
        <>
          <button className="drawer-scrim" type="button" aria-label={tr('Menüyü kapat')} onClick={() => setIsMenuOpen(false)} />
          <aside className="navigation-drawer" id="app-navigation" aria-label={tr('Ana menü')}>
            <div className="drawer-heading">
              <div><strong>{tr('Çalışma alanı')}</strong><span>{tr('Bu oturumda açık arşiv')}</span></div>
              <button className="drawer-close" type="button" aria-label={tr('Menüyü kapat')} onClick={() => {
                setIsMenuOpen(false)
                menuButtonRef.current?.focus()
              }}>×</button>
            </div>
            <nav className="drawer-nav" aria-label={tr('Ana sayfalar')}>
              <NavButton active={page === 'live-follows'} onClick={() => {
                if (followList === 'recent' || followList === 'unfollowed') {
                  setFollowList('not-following-back')
                }
                setFollowPage(0)
                navigate('live-follows')
              }} icon="⚡">{tr('Canlı Instagram taraması')}</NavButton>
              <NavButton active={page === 'overview'} onClick={() => navigate('overview')} icon="⌂">{tr('Genel bakış')}</NavButton>
              <NavButton active={page === 'follows'} onClick={() => navigate('follows')} icon="♧">{tr('Takip ilişkileri')}</NavButton>
              <NavButton active={page === 'activity'} onClick={() => navigate('activity')} icon="◷">{tr('Etkinlik akışı')}</NavButton>
              <NavButton active={page === 'interactions'} onClick={() => navigate('interactions')} icon="♡" count={phase3Data?.interactions.length}>{tr('Beğeni ve hikaye etkileşimleri')}</NavButton>
              <NavButton active={page === 'messages'} onClick={() => navigate('messages')} icon="✉" count={messageCount}>{tr('Mesajlar')}</NavButton>
              <NavButton active={page === 'phase5'} onClick={() => navigate('phase5')} icon="▧" count={phase5RecordCount}>{tr('Medya ve diğer hareketler')}</NavButton>
              <NavButton active={page === 'phase6'} onClick={() => navigate('phase6')} icon="⌑">{tr('Kişisel bilgiler ve güvenlik')}</NavButton>
              <NavButton active={page === 'search'} onClick={() => navigate('search')} icon="⌕">{tr('Arşivde ara')}</NavButton>
              <NavButton active={page === 'saved'} onClick={() => navigate('saved')} icon="☆" count={phase2Data?.savedPosts.length}>{tr('Kaydedilenler')}</NavButton>
              <NavButton active={page === 'inventory'} onClick={() => navigate('inventory')} icon="▣">{tr('Dosya envanteri')}</NavButton>
            </nav>
            <p className="drawer-label">{tr('Arşiv kategorileri')}</p>
            <nav className="drawer-nav" aria-label={tr('Arşiv kategorileri')}>
              {categoryKeys.map(key => (
                <NavButton
                  active={page === 'category' && selectedCategory === key}
                  key={key}
                  onClick={() => navigate('category', key)}
                  count={allActivities.filter(activity => activity.category === key).length}
                  icon="◈"
                >{tr(categoryLabels[key] ?? categoryLabels.other)}</NavButton>
              ))}
            </nav>
            <p className="drawer-privacy">{tr('🔒 Açık ZIP bu tarayıcıda saklanır; buradan silebilirsin. Arşiv sunucuya gönderilmez.')}</p>
          </aside>
        </>
      )}

      <main className="content">
        {!scanResult && page === 'live-follows' && (
          <section className="workspace" aria-label={tr('Canlı Instagram taraması')}>
            <FollowView
              liveOnly
              selected={followList === 'recent' || followList === 'unfollowed' ? 'not-following-back' : followList}
              people={pagePeople}
              visiblePeople={visiblePeople}
              sourcePeople={currentFollowList}
              resultCount={visiblePeople.length}
              page={followPage}
              pageCount={followPageCount}
              years={followYears}
              months={followMonths}
              year={followYear}
              month={followMonth}
              query={query}
              sort={followSort}
              syncState={liveSyncState}
              dataSource="live"
              pendingUploadName={pendingUploadName}
              pendingUploadError={pendingUploadError}
              onUploadPendingJson={file => { void handleUploadPendingJson(file) }}
              onClearPendingJson={handleClearPendingJson}
              onSelectSource={source => { setFollowDataSource(source); setFollowPage(0) }}
              onSyncStateUpdate={next => {
                setLiveSyncState(prev => {
                  if (next.status === 'completed' && prev?.status !== 'completed') {
                    setFollowDataSource('live')
                    setFollowPage(0)
                  }
                  return next
                })
              }}
              onSelect={list => {
                setFollowList(list)
                setFollowYear('all')
                setFollowMonth('all')
                setFollowPage(0)
              }}
              onQuery={value => { setQuery(value); setFollowPage(0) }}
              onSort={value => { setFollowSort(value); setFollowPage(0) }}
              onYear={value => { setFollowYear(value); setFollowMonth('all'); setFollowPage(0) }}
              onMonth={value => { setFollowMonth(value); setFollowPage(0) }}
              onPage={setFollowPage}
            />
          </section>
        )}

        {!scanResult && page !== 'live-follows' && archiveRestorePending && scanStatus !== 'scanning' && (
          <section className="status-card" role="status" aria-live="polite">
            <strong>{tr('Bu tarayıcıdaki arşiv kontrol ediliyor…')}</strong>
            <p>{tr('ZIP seçme ekranı, kayıtlı arşiv kontrol edildikten sonra açılır.')}</p>
          </section>
        )}

        {!scanResult && page !== 'live-follows' && !archiveRestorePending && scanStatus !== 'scanning' && (
          <>
            <div className="page-heading">
              <div>
                <p className="eyebrow">{tr('INSTAGRAM VERİ ARŞİVİ · YEREL OKUYUCU')}</p>
                <h1>{tr('Arşivini aç')}</h1>
                <p className="subtitle">{tr('Instagram ZIP dosyanı veya dışa aktarılmış klasörü seç. İçerik tarayıcıdan çıkmaz.')}</p>
              </div>
            </div>
            <section className="live-entry-card" aria-labelledby="live-entry-title">
              <div>
                <span className="live-entry-badge">⚡ {tr('ZIP gerekmez')}</span>
                <h2 id="live-entry-title">{tr('Canlı Instagram taraması ve otomatik çıkarma')}</h2>
                <p>{tr('ZIP indirmeden Chrome eklentisiyle güncel takip etmeyenleri anında listele ve gecikmeli olarak takipten çıkar.')}</p>
              </div>
              <button
                type="button"
                className="button primary live-entry-cta"
                onClick={() => {
                  setFollowList('not-following-back')
                  setFollowPage(0)
                  navigate('live-follows')
                }}
              >
                {tr('Canlı taramayı aç →')}
              </button>
            </section>
            <section className="import-card" aria-labelledby="import-title">
              <div className="import-icon" aria-hidden="true">↥</div>
              <h2 id="import-title">{tr('Instagram arşivini ekle')}</h2>
              <p className="import-copy">{tr('ZIP dosyanı seç veya bilgisayarından çıkarılmış klasörü aç.')}</p>
              <details className="download-guide">
                <summary>{tr('Instagram arşivimi nereden indirebilirim?')}</summary>
                <div className="download-guide-content">
                  {language === 'en' ? (
                    <>
                      <p>Create an export in Instagram’s <strong>Accounts Center</strong>:</p>
                      <ol>
                        <li>Open <strong>Accounts Center</strong> from your profile menu.</li>
                        <li>Go to <strong>Your information and permissions</strong> → <strong>Download your information</strong> and request an export.</li>
                        <li>Select your Instagram profile and choose <strong>Download to device</strong> in JSON format. You can also select only specific data groups.</li>
                        <li>When ready, download the ZIP file and select it above.</li>
                      </ol>
                      <p className="download-guide-note">Menu labels may vary by app version and language. Partial exports are supported; only included data groups are shown.</p>
                    </>
                  ) : (
                    <>
                      <p>Instagram'da <strong>Hesaplar Merkezi</strong> içinden dışa aktarım oluştur:</p>
                      <ol>
                        <li>Profil menüsünden <strong>Hesaplar Merkezi</strong>'ni aç.</li>
                        <li><strong>Bilgilerin ve izinlerin</strong> bölümünde <strong>Bilgilerini dışa aktar</strong> seçeneğine git ve dışa aktarım oluştur.</li>
                        <li>Instagram profilini ve <strong>Cihaza aktar</strong> seçeneğini belirle. Yalnızca bazı bilgileri indirme seçeneği varsa, istediğin veri gruplarını seçebilirsin.</li>
                        <li>İndirme hazır olduğunda ZIP dosyasını indir ve yukarıdan seç.</li>
                      </ol>
                      <p className="download-guide-note">Menü adları uygulama dili ve sürümüne göre değişebilir. Kısmi dışa aktarım seçtiysen uygulama yalnızca bulunan verileri gösterir.</p>
                    </>
                  )}
                  <a href="https://help.instagram.com/181231772500920" target="_blank" rel="noopener noreferrer">{tr("Instagram'ın resmi dışa aktarım yardımını aç")}</a>
                </div>
              </details>
              <div
                className={`drop-zone${isDragging ? ' is-dragging' : ''}`}
                onDragEnter={event => { event.preventDefault(); setIsDragging(true) }}
                onDragOver={event => event.preventDefault()}
                onDragLeave={event => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false)
                }}
                onDrop={handleDrop}
              >
                <span className="drop-icon" aria-hidden="true">▣</span>
                <strong>{tr('ZIP arşivini buraya bırak')}</strong>
                <span>{tr('veya bilgisayarından seç')}</span>
                <button className="button primary" type="button" onClick={() => zipInputRef.current?.click()}>{tr('ZIP dosyası seç')}</button>
                <input ref={zipInputRef} className="visually-hidden" type="file" accept=".zip,application/zip" aria-label={tr('Instagram ZIP arşivi seç')} onChange={handleZipChange} />
              </div>
              <div className="folder-row">
                <div>
                  <strong>{tr('ZIP yerine klasör mü kullanıyorsun?')}</strong>
                  <span>{folderSelectionSupported ? tr('Çıkarılmış Instagram klasörünü seçebilirsin.') : tr('Bu tarayıcı klasör seçimini desteklemiyor.')}</span>
                </div>
                <button className="button" type="button" disabled={!folderSelectionSupported} onClick={() => folderInputRef.current?.click()}>{tr('Klasör seç')}</button>
                <input ref={folderInputRef} className="visually-hidden" type="file" multiple aria-label={tr('Çıkarılmış Instagram arşiv klasörü seç')} onChange={handleFolderChange} />
              </div>
              <div className="privacy-note">
                <span aria-hidden="true">🔒</span>
                {language === 'en' ? (
                  <p><strong>Your privacy is protected.</strong> The ZIP is parsed in a browser Web Worker and stored locally in this browser after a successful scan; it is never sent to a server. Local storage is not encrypted. You can delete it anytime from the top bar. Selected folders are not stored.</p>
                ) : (
                  <p><strong>Gizliliğin korunur.</strong> ZIP tarayıcıdaki Web Worker'da okunur ve başarılı taramadan sonra yalnızca bu tarayıcıda saklanır; sunucuya gönderilmez. Saklama şifreli değildir. İstediğinde üst menüden silebilirsin. Seçilen klasör saklanmaz.</p>
                )}
              </div>
            </section>
          </>
        )}

        {scanStatus === 'scanning' && scanProgress && (
          <section className="status-card" aria-live="polite">
            <div className="status-heading">
              <strong>{tr('Arşiv taranıyor…')}</strong>
              <button className="text-button" type="button" onClick={cancelScan}>{tr('İptal et')}</button>
            </div>
            <progress max={100} value={progressValue} aria-label={tr('Arşiv tarama ilerlemesi')} />
            <p>{scanProgress.totalBytes
              ? tr(`${formatBytes(scanProgress.processedBytes)} / ${formatBytes(scanProgress.totalBytes)} okundu`)
              : tr(`${scanProgress.processedFiles} / ${scanProgress.totalFiles ?? 0} dosya tarandı`)}</p>
          </section>
        )}
        {scanStatus === 'error' && <div className="notice error-notice" role="alert">{tr(errorMessage)}</div>}
        {scanStatus === 'cancelled' && <div className="notice" role="status">{tr('Tarama iptal edildi. Dosyalar saklanmadı.')}</div>}
        {archiveStorageMessage && <div className="notice" role="status">{tr(archiveStorageMessage)}</div>}

        {scanResult && phase1Data && phase2Data && phase3Data && phase4Data && phase5Data && phase6Data && (
          <section className="workspace" aria-live="polite">
            {page === 'overview' && (
              <Overview
                scanResult={scanResult}
                phase1Data={phase1Data}
                phase3Data={phase3Data}
                activities={allActivities}
                followers={followLists.followers}
                following={followLists.following}
                notFollowingBack={followLists.notFollowingBack}
                onNavigate={navigate}
                onChooseArchive={() => zipInputRef.current?.click()}
                onSetFollowList={setFollowList}
              />
            )}
            {page === 'messages' && (
              <MessageView
                threads={pageThreads}
                totalThreads={visibleThreads.length}
                threadPage={conversationPage}
                threadPageCount={conversationPageCount}
                selectedThread={selectedThread}
                messages={pageMessages}
                totalMessages={orderedMessages.length}
                messagePage={messagePage}
                messagePageCount={messagePageCount}
                query={messageQuery}
                categoryFilter={messageCategoryFilter}
                sortOrder={messageSortOrder}
                attachmentUrls={messageAttachmentUrls}
                sourceFiles={phase4SourceCounts.files}
                sourceErrors={phase4SourceCounts.errors}
                readableSources={phase4Data.sources.length}
                readableMessageCount={messageCount}
                subtitle={messageSubtitle}
                emptyMessage={messageEmptyMessage}
                onQuery={value => {
                  setMessageQuery(value)
                  setConversationPage(0)
                  setMessagePage(0)
                }}
                onCategory={value => {
                  setMessageCategoryFilter(value)
                  setConversationPage(0)
                  setMessagePage(0)
                }}
                onSort={value => {
                  setMessageSortOrder(value)
                  setConversationPage(0)
                  setMessagePage(0)
                }}
                onSelectThread={thread => {
                  setSelectedThreadId(thread.id)
                  setMessagePage(0)
                }}
                onThreadPage={setConversationPage}
                onMessagePage={setMessagePage}
              />
            )}
            {page === 'phase5' && (
              <Phase5View
                groups={phase5SourceOptions}
                records={pagePhase5Records}
                totalCount={visiblePhase5Records.length}
                allRecords={phase5RecordCount}
                sourceFiles={phase5SourceFiles}
                sourceErrors={phase5SourceErrors}
                readableSources={phase5Data.sources.length}
                categoryFilter={phase5CategoryFilter}
                query={query}
                dateFrom={dateFrom}
                dateTo={dateTo}
                sortOrder={sortOrder}
                page={resultPage}
                pageCount={phase5PageCount}
                mediaUrls={phase5MediaUrls}
                emptyMessage={phase5EmptyMessage}
                onCategory={value => { setPhase5CategoryFilter(value); setResultPage(0) }}
                onQuery={value => { setQuery(value); setResultPage(0) }}
                onDateFrom={value => { setDateFrom(value); setResultPage(0) }}
                onDateTo={value => { setDateTo(value); setResultPage(0) }}
                onSort={value => { setSortOrder(value); setResultPage(0) }}
                onPage={setResultPage}
              />
            )}
            {page === 'phase6' && (
              <Phase6View
                groups={phase6SourceOptions}
                visibleGroups={phase6VisibleGroups}
                records={pagePhase6Records}
                totalCount={visiblePhase6Records.length}
                sourceFiles={phase6SourceFiles}
                sourceErrors={phase6SourceErrors}
                readableSources={phase6Data.sources.length}
                categoryFilter={phase6CategoryFilter}
                query={phase6Query}
                dateFrom={phase6DateFrom}
                dateTo={phase6DateTo}
                sortOrder={phase6SortOrder}
                page={phase6Page}
                pageCount={phase6PageCount}
                emptyMessage={phase6EmptyMessage}
                onToggleGroup={key => {
                  setPhase6Page(0)
                  setPhase6VisibleGroups(current => {
                    const next = new Set(current)
                    if (next.has(key)) next.delete(key)
                    else next.add(key)
                    return next
                  })
                }}
                onCategory={value => { setPhase6CategoryFilter(value); setPhase6Page(0) }}
                onQuery={value => { setPhase6Query(value); setPhase6Page(0) }}
                onDateFrom={value => { setPhase6DateFrom(value); setPhase6Page(0) }}
                onDateTo={value => { setPhase6DateTo(value); setPhase6Page(0) }}
                onSort={value => { setPhase6SortOrder(value); setPhase6Page(0) }}
                onPage={setPhase6Page}
              />
            )}
            {(page === 'follows' || page === 'live-follows') && (
              <FollowView
                liveOnly={page === 'live-follows'}
                selected={page === 'live-follows' && (followList === 'recent' || followList === 'unfollowed') ? 'not-following-back' : followList}
                people={pagePeople}
                visiblePeople={visiblePeople}
                sourcePeople={currentFollowList}
                resultCount={visiblePeople.length}
                page={followPage}
                pageCount={followPageCount}
                years={followYears}
                months={followMonths}
                year={followYear}
                month={followMonth}
                query={query}
                sort={followSort}
                syncState={liveSyncState}
                dataSource={followDataSource}
                pendingUploadName={pendingUploadName}
                pendingUploadError={pendingUploadError}
                onUploadPendingJson={file => { void handleUploadPendingJson(file) }}
                onClearPendingJson={handleClearPendingJson}
                onSelectSource={source => { setFollowDataSource(source); setFollowPage(0) }}
                onSyncStateUpdate={next => {
                  setLiveSyncState(prev => {
                    if (next.status === 'completed' && prev?.status !== 'completed') {
                      setFollowDataSource('live')
                      setFollowPage(0)
                    }
                    return next
                  })
                }}
                onSelect={list => {
                  setFollowList(list)
                  setFollowYear('all')
                  setFollowMonth('all')
                  setFollowPage(0)
                }}
                onQuery={value => { setQuery(value); setFollowPage(0) }}
                onSort={value => { setFollowSort(value); setFollowPage(0) }}
                onYear={value => { setFollowYear(value); setFollowMonth('all'); setFollowPage(0) }}
                onMonth={value => { setFollowMonth(value); setFollowPage(0) }}
                onPage={setFollowPage}
              />
            )}
            {(page === 'activity' || page === 'interactions' || page === 'search' || page === 'category') && (
              <ActivityView
                title={page === 'category' ? (categoryLabels[selectedCategory] ?? 'Kategori') : page === 'search' ? 'Arşivde ara' : page === 'interactions' ? 'Beğeni ve hikaye etkileşimleri' : 'Etkinlik akışı'}
                subtitle={activitySubtitle}
                activities={pageActivities}
                totalCount={activityCountKnown ? visibleActivities.length : null}
                page={resultPage}
                pageCount={pageCount}
                query={query}
                categoryFilter={page === 'category' ? selectedCategory : categoryFilter}
                categoryOptions={scanResult.categories}
                dateFrom={dateFrom}
                dateTo={dateTo}
                sortOrder={sortOrder}
                showCategoryFilter={page !== 'category' && page !== 'interactions'}
                onQuery={setQuery}
                onCategory={setCategoryFilter}
                onDateFrom={setDateFrom}
                onDateTo={setDateTo}
                onSort={setSortOrder}
                onPage={setResultPage}
                people={page === 'search' ? searchedPeople : []}
                emptyMessage={activityEmptyMessage}
              />
            )}
            {page === 'inventory' && (
              <InventoryView
                scanResult={scanResult}
                entries={inventoryPageEntries}
                visibleCount={visibleEntries.length}
                filter={inventoryFilter}
                page={inventoryPage}
                pageCount={inventoryPageCount}
                onFilter={value => { setInventoryFilter(value); setInventoryPage(0) }}
                onPage={setInventoryPage}
                onChooseArchive={() => zipInputRef.current?.click()}
              />
            )}
            {page === 'saved' && (
              <SavedView
                data={phase2Data}
                settings={savedSettings}
                postFiles={savedPostSourceCounts.files}
                postFileErrors={savedPostSourceCounts.errors}
                collectionFiles={savedCollectionSourceCounts.files}
                collectionFileErrors={savedCollectionSourceCounts.errors}
                posts={pageSavedPosts}
                totalCount={visibleSavedPosts.length}
                page={savedPage}
                pageCount={savedPageCount}
                query={savedQuery}
                categoryFilter={savedCategoryFilter}
                dateFrom={savedDateFrom}
                dateTo={savedDateTo}
                sortOrder={savedSortOrder}
                notice={savedNotice}
                noticeIsError={savedNoticeError}
                onQuery={value => { setSavedQuery(value); setSavedPage(0) }}
                onCategoryFilter={value => { setSavedCategoryFilter(value); setSavedPage(0) }}
                onDateFrom={value => { setSavedDateFrom(value); setSavedPage(0) }}
                onDateTo={value => { setSavedDateTo(value); setSavedPage(0) }}
                onSortOrder={setSavedSortOrder}
                onPage={setSavedPage}
                onAddCategory={addSavedCategory}
                onRemoveCategory={removeSavedCategory}
                onToggleCategory={toggleSavedPostCategory}
                onExportSettings={handleExportSavedSettings}
                onImportSettings={file => { void handleImportSavedSettings(file) }}
              />
            )}
            <input ref={zipInputRef} className="visually-hidden" type="file" accept=".zip,application/zip" aria-label={tr('Instagram ZIP arşivi seç')} onChange={handleZipChange} />
          </section>
        )}
      </main>
      <footer className="footer">{tr("Arşiv yalnızca seçtiğin dosyayı inceler. Bu uygulamadan Instagram'da işlem yapılamaz.")}</footer>
    </div>
  )
}

function NavButton({ active, children, icon, count, onClick }: {
  active: boolean
  children: ReactNode
  icon: string
  count?: number
  onClick: () => void
}) {
  const language = useLanguage()
  const locale = getLocale(language)
  return (
    <button className={`nav-item${active ? ' active' : ''}`} type="button" aria-current={active ? 'page' : undefined} onClick={onClick}>
      <span className="nav-icon" aria-hidden="true">{icon}</span>
      <span className="nav-text">{children}</span>
      {count !== undefined && count > 0 && <span className="nav-count">{count.toLocaleString(locale)}</span>}
    </button>
  )
}

function Overview({ scanResult, phase1Data, phase3Data, activities, followers, following, notFollowingBack, onNavigate, onChooseArchive, onSetFollowList }: {
  scanResult: ArchiveScanResult
  phase1Data: Phase1Data
  phase3Data: Phase3Data
  activities: ActivityRecord[]
  followers: FollowPerson[] | null
  following: FollowPerson[] | null
  notFollowingBack: FollowPerson[] | null
  onNavigate: (page: Page, category?: string) => void
  onChooseArchive: () => void
  onSetFollowList: (list: FollowList) => void
}) {
  const language = useLanguage()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)
  const recentActivities = [...activities]
    .sort((left, right) => (right.occurredAt ?? 0) - (left.occurredAt ?? 0))
    .slice(0, 6)

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{tr(scanResult.source === 'zip' ? 'GENEL BAKIŞ · ZIP ARŞİVİ' : 'GENEL BAKIŞ · ÇIKARILMIŞ KLASÖR')}</p>
          <h1>{tr('Arşivindeki kayıtlar')}</h1>
          <p className="subtitle">{tr('Yüklenen arşiv, oluşturulduğu tarihteki verilerin anlık görüntüsüdür; güncel Instagram durumunu göstermez.')}</p>
        </div>
        <button className="button" type="button" onClick={onChooseArchive}>{tr('Başka arşiv seç')}</button>
      </div>
      <div className="summary-grid">
        <SummaryCard label={tr('Takipçi')} value={followers?.length ?? null} note={tr(followers ? 'Arşivdeki liste' : 'Dosya dışa aktarımda yok')} />
        <SummaryCard label={tr('Takip edilen')} value={following?.length ?? null} note={tr(following ? 'Arşivdeki liste' : 'Dosya dışa aktarımda yok')} />
        <SummaryCard label={tr('Seni takip etmeyenler')} value={notFollowingBack?.length ?? null} note={tr(notFollowingBack ? 'Takip edilenler arasından' : 'İki liste de gerekli')} tone="warning" />
        <SummaryCard label={tr('Etkinlik kaydı')} value={activities.length > 0 || phase1Data.activitySources.length > 0 || phase3Data.interactionSources.length > 0 ? activities.length : null} note={tr(activities.length > 0 ? 'Faz 1 ve 3 kaynaklarından' : 'Etkinlik dosyası yok')} />
      </div>

      <div className="dashboard-grid">
        <section className="panel" aria-labelledby="home-activity-heading">
          <div className="panel-heading">
            <div><h2 id="home-activity-heading">{tr('Arşivdeki son etkinlikler')}</h2><p>{tr('Desteklenen kaynak dosyalardaki tarihli kayıtlar')}</p></div>
            <button className="text-button" type="button" onClick={() => onNavigate('activity')}>{tr('Tüm akışı gör →')}</button>
          </div>
          {recentActivities.length > 0 ? <ActivityList activities={recentActivities} /> : (
            <p className="empty-state">{tr('Bu arşivde gösterilebilecek etkinlik kaydı yok. Eksik dosyalar sıfır etkinlik anlamına gelmez.')}</p>
          )}
        </section>
        <section className="panel" aria-labelledby="quick-follows-heading">
          <div className="panel-heading">
            <div><h2 id="quick-follows-heading">{tr('Takip özeti')}</h2><p>{tr('Yalnızca arşivde bulunan listeler kullanılır')}</p></div>
            <button className="text-button" type="button" onClick={() => onNavigate('follows')}>{tr('Tüm ilişkiler →')}</button>
          </div>
          <div className="quick-stats">
            <button type="button" onClick={() => { onSetFollowList('following'); onNavigate('follows') }}>
              <span>{tr('Takip ettiklerin')}</span><strong>{following?.length.toLocaleString(locale) ?? '—'}</strong>
            </button>
            <button type="button" onClick={() => { onSetFollowList('followers'); onNavigate('follows') }}>
              <span>{tr('Takipçilerin')}</span><strong>{followers?.length.toLocaleString(locale) ?? '—'}</strong>
            </button>
            <button className="not-following-card" type="button" onClick={() => { onSetFollowList('not-following-back'); onNavigate('follows') }}>
              <span>{tr('Seni takip etmeyenler')}</span><strong>{notFollowingBack?.length.toLocaleString(locale) ?? '—'}</strong>
            </button>
          </div>
        </section>
      </div>

      <section className="panel archive-summary">
        <div className="panel-heading">
          <div>
            <h2>{tr('Arşiv özeti')}</h2>
            <p>{language === 'en'
              ? `${formatBytes(scanResult.archiveBytes)} · ${scanResult.totalFiles.toLocaleString(locale)} files · ${scanResult.parsedJsonFiles.toLocaleString(locale)} JSON parsed`
              : `${formatBytes(scanResult.archiveBytes)} · ${scanResult.totalFiles.toLocaleString(locale)} dosya · ${scanResult.parsedJsonFiles.toLocaleString(locale)} JSON okundu`}</p>
          </div>
          <button className="text-button" type="button" onClick={() => onNavigate('inventory')}>{tr('Dosya envanterini aç →')}</button>
        </div>
        <div className="category-grid">
          {scanResult.categories.filter(category => category.fileCount > 0).slice(0, 8).map(category => (
            <div className="category-row" key={category.key}>
              <span className="category-dot" aria-hidden="true" />
              <span className="category-name">{tr(category.label)}</span>
              <span className="category-count">{tr(`${category.fileCount.toLocaleString(locale)} dosya`)}</span>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}

function FollowView({
  liveOnly = false,
  selected,
  people,
  visiblePeople,
  sourcePeople,
  resultCount,
  page,
  pageCount,
  years,
  months,
  year,
  month,
  query,
  sort,
  syncState,
  dataSource,
  pendingUploadName,
  pendingUploadError,
  onUploadPendingJson,
  onClearPendingJson,
  onSelectSource,
  onSyncStateUpdate,
  onSelect,
  onQuery,
  onSort,
  onYear,
  onMonth,
  onPage,
}: {
  liveOnly?: boolean
  selected: FollowList
  people: FollowPerson[]
  visiblePeople: FollowPerson[]
  sourcePeople: FollowPerson[] | null
  resultCount: number
  page: number
  pageCount: number
  years: number[]
  months: number[]
  year: string
  month: string
  query: string
  sort: 'username-asc' | 'username-desc' | 'recent'
  syncState: LiveSyncState | null
  dataSource: 'archive' | 'live'
  pendingUploadName: string | null
  pendingUploadError: string | null
  onUploadPendingJson: (file: File) => void
  onClearPendingJson: () => void
  onSelectSource: (source: 'archive' | 'live') => void
  onSyncStateUpdate: (next: LiveSyncState) => void
  onSelect: (list: FollowList) => void
  onQuery: (value: string) => void
  onSort: (value: 'username-asc' | 'username-desc' | 'recent') => void
  onYear: (value: string) => void
  onMonth: (value: string) => void
  onPage: (value: number) => void
}) {
  const language = useLanguage()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)
  const options: FollowList[] = liveOnly
    ? ['not-following-back', 'not-followed-back', 'following', 'followers', 'mutual', 'pending']
    : ['following', 'followers', 'mutual', 'not-following-back', 'not-followed-back', 'pending', 'recent', 'unfollowed']
  const canAutoUnfollow = selected === 'not-following-back' || selected === 'following' || selected === 'pending'
  const unfollowMode = selected === 'pending' ? 'cancel-request' : 'unfollow'
  const pendingJsonInputRef = useRef<HTMLInputElement | null>(null)

  const [extensionConnected, setExtensionConnected] = useState(false)
  const [jobState, setJobState] = useState<UnfollowJobState | null>(null)
  const [selectedUsernames, setSelectedUsernames] = useState<Set<string>>(() => new Set())
  const [sessionUnfollowed, setSessionUnfollowed] = useState<Set<string>>(() => new Set())

  const onSyncStateUpdateRef = useRef(onSyncStateUpdate)
  useEffect(() => {
    onSyncStateUpdateRef.current = onSyncStateUpdate
  }, [onSyncStateUpdate])

  const mergeSucceeded = (state: UnfollowJobState | null) => {
    if (!state) return
    const doneNames = [
      ...state.succeeded,
      ...state.skipped.map((item) => item.username),
    ]
    const failedNames = state.failed.map((item) => item.username)

    if (doneNames.length > 0) {
      const doneLower = new Set(doneNames.map((u) => u.toLowerCase()))
      setSessionUnfollowed((prev) => {
        let changed = false
        const next = new Set(prev)
        for (const key of doneLower) {
          if (!next.has(key)) {
            next.add(key)
            changed = true
          }
        }
        return changed ? next : prev
      })
    }

    const toUnselect = [...doneNames, ...failedNames]
    if (toUnselect.length > 0) {
      const clearLower = new Set(toUnselect.map((u) => u.toLowerCase()))
      setSelectedUsernames((prev) => {
        let changed = false
        const next = new Set(prev)
        for (const username of prev) {
          if (clearLower.has(username.toLowerCase())) {
            next.delete(username)
            changed = true
          }
        }
        return changed ? next : prev
      })
    }
  }

  const checkExtension = () => {
    void pingExtension().then((res) => {
      if (res.ok) {
        setExtensionConnected(true)
        if (res.state) {
          setJobState(res.state)
          mergeSucceeded(res.state)
        }
        if (res.syncState) {
          onSyncStateUpdateRef.current(res.syncState)
        }
      } else {
        setExtensionConnected(false)
      }
    })
  }

  useEffect(() => {
    const syncNow = () => {
      void pingExtension().then((res) => {
        if (res.ok) {
          setExtensionConnected(true)
          if (res.state) {
            setJobState(res.state)
            mergeSucceeded(res.state)
          }
          if (res.syncState) {
            onSyncStateUpdateRef.current(res.syncState)
          }
        } else {
          setExtensionConnected(false)
        }
      })
    }

    const unsubscribe = subscribeExtensionEvents({
      onReady: () => {
        setExtensionConnected(true)
        syncNow()
      },
      onState: (nextState) => {
        setExtensionConnected(true)
        setJobState(nextState)
        mergeSucceeded(nextState)
      },
      onSyncState: (nextSync) => {
        setExtensionConnected(true)
        onSyncStateUpdateRef.current(nextSync)
      },
    })
    syncNow()
    return unsubscribe
  }, [])

  const isJobActive = jobState?.status === 'running'
    || jobState?.status === 'cooling_down'
    || jobState?.status === 'paused'

  const toggleSelectPerson = (username: string) => {
    if (isJobActive) return
    setSelectedUsernames((prev) => {
      const next = new Set(prev)
      if (next.has(username)) next.delete(username)
      else next.add(username)
      return next
    })
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            {liveOnly
              ? tr('CANLI INSTAGRAM · ZIP GEREKMEZ')
              : tr('BAĞLANTILAR · DIŞA AKTARIM ANLIK GÖRÜNTÜSÜ')}
          </p>
          <h1>{liveOnly ? tr('Canlı Instagram taraması') : tr('Takip ilişkileri')}</h1>
          <p className="subtitle">
            {liveOnly
              ? tr('ZIP indirmeden Chrome eklentisiyle güncel takip ilişkilerini tara ve seçtiklerini güvenle takipten çıkar.')
              : tr('Karşılaştırma yalnızca dışa aktarımdaki takipçi ve takip edilen listeleri kullanır.')}
          </p>
        </div>
      </div>
      <div className="follow-tabs" aria-label={tr('Takip listesi')}>
        {options.map(option => (
          <button type="button" key={option} className={selected === option ? 'selected' : ''} aria-pressed={selected === option} onClick={() => { setSelectedUsernames(new Set()); onSelect(option) }}>
            {tr(followLabels[option])}
          </button>
        ))}
      </div>
      <section className="follow-highlight">
        <div>
          <strong>{tr(followLabels[selected])}</strong>
          <span>
            {sourcePeople
              ? ((liveOnly || dataSource === 'live') && syncState?.status === 'completed' && selected !== 'pending' && selected !== 'recent' && selected !== 'unfollowed'
                ? `${sourcePeople.length.toLocaleString(locale)} ${tr('kayıt · canlı Instagram taraması')}`
                : tr(`${sourcePeople.length.toLocaleString(locale)} kayıt · anlık görüntü`))
              : (liveOnly
                ? tr('Henüz canlı tarama yapılmadı. Yukarıdan taramayı başlatabilirsin.')
                : tr('Gerekli dosya dışa aktarımda yok; sayı hesaplanamıyor.'))}
          </span>
        </div>
        <strong className="follow-number">{sourcePeople?.length.toLocaleString(locale) ?? '—'}</strong>
      </section>
      {selected === 'pending' ? (
        <section className="panel pending-json-panel" aria-labelledby="pending-json-title">
          <div className="panel-heading live-sync-head">
            <div>
              <h2 id="pending-json-title">{tr('Bekleyen takip istekleri JSON yükle')}</h2>
              <p>{tr('Instagram Web bekleyen istekleri canlı listelemediği için sadece pending_follow_requests.json dosyasını seçebilirsin — tüm ZIP gerekmez.')}</p>
            </div>
            <div className="live-sync-controls">
              <button
                type="button"
                className="button primary live-sync-btn"
                onClick={() => pendingJsonInputRef.current?.click()}
              >
                {tr('pending_follow_requests.json seç')}
              </button>
              {pendingUploadName && (
                <button type="button" className="button" onClick={onClearPendingJson}>
                  {tr('Yüklenen JSON’u kaldır')}
                </button>
              )}
              <input
                ref={pendingJsonInputRef}
                type="file"
                accept=".json,application/json"
                className="visually-hidden"
                aria-label={tr('pending_follow_requests.json seç')}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) onUploadPendingJson(file)
                  event.target.value = ''
                }}
              />
            </div>
          </div>
          {pendingUploadName && (
            <div className="live-sync-status">
              <span>✓ <strong>{pendingUploadName}</strong> ({sourcePeople?.length.toLocaleString(locale) ?? 0} {tr('kayıt yüklendi')})</span>
            </div>
          )}
          {pendingUploadError && (
            <div className="live-sync-status">
              <span className="live-sync-error">{pendingUploadError}</span>
            </div>
          )}
        </section>
      ) : (
        <LiveSyncBar
          extensionConnected={extensionConnected}
          syncState={syncState}
          dataSource={liveOnly ? 'live' : dataSource}
          hasLiveData={!liveOnly && syncState?.status === 'completed'}
          onSelectSource={onSelectSource}
          onSyncStateUpdate={onSyncStateUpdate}
        />
      )}
      {canAutoUnfollow && (liveOnly || sourcePeople !== null) && (
        <AutoUnfollowPanel
          mode={unfollowMode}
          visiblePeople={visiblePeople}
          pagePeople={people}
          pageOffset={page * pageSize}
          selectedUsernames={selectedUsernames}
          unfollowedSet={sessionUnfollowed}
          extensionConnected={extensionConnected}
          jobState={jobState}
          onSelectUsernames={setSelectedUsernames}
          onRefreshConnection={checkExtension}
          onStateUpdate={(nextState) => {
            setJobState(nextState)
            mergeSucceeded(nextState)
          }}
        />
      )}
      <section className="panel" aria-labelledby="follow-list-title">
        <div className="panel-heading follow-toolbar">
          <div><h2 id="follow-list-title">{tr(followLabels[selected])}</h2><p>{tr('Arama, tarih filtreleri ve sıralama yalnızca bu oturumda uygulanır.')}</p></div>
          <div className="toolbar">
            <label className="visually-hidden" htmlFor="follow-query">{tr('Kullanıcı adında ara')}</label>
            <input id="follow-query" className="search-input" value={query} onChange={event => onQuery(event.target.value)} placeholder={tr('Kullanıcı adı ara…')} />
            <label className="visually-hidden" htmlFor="follow-year">{tr('Takip yılına göre filtrele')}</label>
            <select id="follow-year" value={year} onChange={event => onYear(event.target.value)}>
              <option value="all">{tr('Tüm yıllar')}</option>
              {years.map(value => <option key={value} value={value}>{value}</option>)}
              <option value="unknown">{tr('Tarihi olmayanlar')}</option>
            </select>
            <label className="visually-hidden" htmlFor="follow-month">{tr('Takip ayına göre filtrele')}</label>
            <select id="follow-month" value={month} disabled={year === 'all' || year === 'unknown'} onChange={event => onMonth(event.target.value)}>
              <option value="all">{tr('Tüm aylar')}</option>
              {months.map(value => (
                <option key={value} value={value}>
                  {new Date(2020, value).toLocaleString(locale, { month: 'long' })}
                </option>
              ))}
            </select>
            <label className="visually-hidden" htmlFor="follow-sort">{tr('Takip listesini sırala')}</label>
            <select id="follow-sort" value={sort} onChange={event => onSort(event.target.value as typeof sort)}>
              <option value="username-asc">{tr('Kullanıcı adı (A–Z)')}</option>
              <option value="username-desc">{tr('Kullanıcı adı (Z–A)')}</option>
              <option value="recent">{tr('Tarih (en yeni)')}</option>
            </select>
          </div>
        </div>
        {sourcePeople === null ? (
          <p className="empty-state">
            {selected === 'pending'
              ? tr('Yukarıdaki "pending_follow_requests.json seç" butonundan sadece bekleyen istekler JSON dosyasını yükleyip tek tıkla iptal edebilirsin.')
              : liveOnly
                ? ((selected === 'followers' || selected === 'not-followed-back') && syncState?.status === 'completed'
                  ? tr('Takipçi listesi hızlı taramada çekilmedi. Yukarıdan "Tam tarama (takipçiler dahil)" butonuna basabilirsin.')
                  : tr('Henüz canlı tarama yapılmadı. Yukarıdan "Güncel takip etmeyenleri tara" butonuna basarak ZIP yüklemeden listeni çekebilirsin.'))
                : tr('Bu listeyi oluşturmak için gereken veri dosyası dışa aktarımda yok. Bu, listede hiç kayıt olmadığı anlamına gelmez.')}
          </p>
        ) : people.length === 0 ? (
          <p className="empty-state">{tr(resultCount === 0 && query ? 'Aramayla veya seçili filtrelerle eşleşen kullanıcı bulunamadı.' : resultCount === 0 ? 'Bu listede kayıt bulunmuyor.' : 'Bu sayfada gösterilecek kayıt yok.')}</p>
        ) : (
          <div className="people-list">
            {people.map(person => (
              <PersonRow
                key={person.username}
                person={person}
                selectable={canAutoUnfollow}
                checked={selectedUsernames.has(person.username)}
                unfollowed={sessionUnfollowed.has(person.username.toLowerCase())}
                doneLabel={unfollowMode === 'cancel-request' ? 'İptal edildi ✓' : 'Çıkarıldı ✓'}
                disabled={isJobActive}
                onToggle={() => toggleSelectPerson(person.username)}
              />
            ))}
          </div>
        )}
        {sourcePeople !== null && resultCount > 0 && (
          <nav className="pagination follow-pagination" aria-label={tr('Takip listesi sayfaları')}>
            <span>{(page * pageSize + 1).toLocaleString(locale)}–{Math.min((page + 1) * pageSize, resultCount).toLocaleString(locale)} / {resultCount.toLocaleString(locale)} {language === 'en' ? 'accounts' : 'hesap'}</span>
            <div>
              <button className="button" type="button" disabled={page === 0} onClick={() => onPage(page - 1)}>{tr('Önceki')}</button>
              <span className="page-indicator">{page + 1} / {pageCount}</span>
              <button className="button" type="button" disabled={page + 1 >= pageCount} onClick={() => onPage(page + 1)}>{tr('Sonraki')}</button>
            </div>
          </nav>
        )}
        <p className="snapshot-note">
          {canAutoUnfollow
            ? tr('Otomatik çıkarma yalnızca Chrome eklentisi yüklüyse ve açık Instagram oturumun varsa çalışır.')
            : tr("Takipten çıkarma işlemi yapılmaz. Profili Instagram'da açıp işlemi kendin gerçekleştirebilirsin.")}
        </p>
      </section>
    </>
  )
}

function PersonRow({
  person,
  selectable = false,
  checked = false,
  unfollowed = false,
  doneLabel = 'Çıkarıldı ✓',
  disabled = false,
  onToggle,
}: {
  person: FollowPerson
  selectable?: boolean
  checked?: boolean
  unfollowed?: boolean
  doneLabel?: string
  disabled?: boolean
  onToggle?: () => void
}) {
  const language = useLanguage()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)
  return (
    <div className={`person-row${unfollowed ? ' person-row-unfollowed' : ''}`}>
      {selectable && (
        <input
          type="checkbox"
          className="person-checkbox"
          checked={checked && !unfollowed}
          disabled={disabled || unfollowed}
          aria-label={`@${person.username}`}
          onChange={onToggle}
        />
      )}
      <span className="person-avatar" aria-hidden="true">{person.username.slice(0, 1).toLocaleUpperCase(locale)}</span>
      <div className="person-copy">
        <strong>
          {person.username}
          {unfollowed && <span className="person-done-badge">{tr(doneLabel)}</span>}
        </strong>
        <small>{person.timestamp === null ? tr('Tarih yok') : formatDate(person.timestamp, language)}</small>
      </div>
      <a className="profile-link" href={person.profileUrl} target="_blank" rel="noopener noreferrer">{tr('Instagram’da profili aç ↗')}</a>
    </div>
  )
}

function SavedView({
  data,
  settings,
  postFiles,
  postFileErrors,
  collectionFiles,
  collectionFileErrors,
  posts,
  totalCount,
  page,
  pageCount,
  query,
  categoryFilter,
  dateFrom,
  dateTo,
  sortOrder,
  notice,
  noticeIsError,
  onQuery,
  onCategoryFilter,
  onDateFrom,
  onDateTo,
  onSortOrder,
  onPage,
  onAddCategory,
  onRemoveCategory,
  onToggleCategory,
  onExportSettings,
  onImportSettings,
}: {
  data: Phase2Data
  settings: SavedCategorySettings
  postFiles: number
  postFileErrors: number
  collectionFiles: number
  collectionFileErrors: number
  posts: SavedPost[]
  totalCount: number | null
  page: number
  pageCount: number
  query: string
  categoryFilter: string
  dateFrom: string
  dateTo: string
  sortOrder: 'newest' | 'oldest'
  notice: string
  noticeIsError: boolean
  onQuery: (value: string) => void
  onCategoryFilter: (value: string) => void
  onDateFrom: (value: string) => void
  onDateTo: (value: string) => void
  onSortOrder: (value: 'newest' | 'oldest') => void
  onPage: (value: number | ((current: number) => number)) => void
  onAddCategory: (name: string) => boolean
  onRemoveCategory: (name: string) => void
  onToggleCategory: (post: SavedPost, category: string, checked: boolean) => void
  onExportSettings: () => void
  onImportSettings: (file?: File) => void
}) {
  const language = useLanguage()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)
  const [categoryDraft, setCategoryDraft] = useState('')
  const importInputRef = useRef<HTMLInputElement>(null)

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{tr('KAYDEDİLENLER · DIŞA AKTARIM ANLIK GÖRÜNTÜSÜ')}</p>
          <h1>{tr('Kaydedilen gönderiler')}</h1>
          <p className="subtitle">{tr('Gönderi bilgileri yalnızca seçtiğin arşivden okunur. Kategoriler bu oturumda tutulur; kalıcı olması için ayar JSON’unu indir.')}</p>
        </div>
      </div>

      <section className="saved-toolbar panel" aria-labelledby="saved-settings-title">
        <div className="panel-heading">
          <div><h2 id="saved-settings-title">{tr('Koleksiyon kategorileri')}</h2><p>{tr('Kendi kategorilerini oluştur, gönderilere ata ve ayarlarını isteğe bağlı aktar.')}</p></div>
          <div className="toolbar">
            <button className="button" type="button" onClick={onExportSettings}>{tr('Ayarları JSON indir')}</button>
            <button className="button" type="button" onClick={() => importInputRef.current?.click()}>{tr('Ayarları içe aktar')}</button>
            <input
              ref={importInputRef}
              className="visually-hidden"
              type="file"
              accept=".json,application/json"
              aria-label={tr('Kategori ayarları JSON dosyası seç')}
              onChange={event => {
                onImportSettings(event.currentTarget.files?.[0])
                event.currentTarget.value = ''
              }}
            />
          </div>
        </div>
        <div className="saved-category-manager">
          <form className="saved-category-form" onSubmit={event => {
            event.preventDefault()
            if (onAddCategory(categoryDraft)) setCategoryDraft('')
          }}>
            <label htmlFor="saved-category-name">{tr('Yeni kategori')}</label>
            <div>
              <input
                id="saved-category-name"
                value={categoryDraft}
                maxLength={60}
                onChange={event => setCategoryDraft(event.target.value)}
                placeholder={tr('Örn. Daha sonra bak')}
              />
              <button className="button primary" type="submit" disabled={!categoryDraft.trim() || settings.categories.length >= 100}>{tr('Oluştur')}</button>
            </div>
          </form>
          {settings.categories.length > 0 ? (
            <div className="saved-category-chips" aria-label={tr('Kullanıcı kategorileri')}>
              {settings.categories.map(category => (
                <span className="saved-category-chip" key={category}>
                  {category}
                  <button type="button" aria-label={tr(`${category} kategorisini kaldır`)} onClick={() => onRemoveCategory(category)}>×</button>
                </span>
              ))}
            </div>
          ) : <p className="saved-help">{tr('Henüz kullanıcı kategorisi yok. Instagram’dan gelen koleksiyonlar aşağıda ayrıca listelenir.')}</p>}
        </div>
        {notice && <p className={`saved-notice${noticeIsError ? ' is-error' : ''}`} role={noticeIsError ? 'alert' : 'status'}>{tr(notice)}</p>}
      </section>

      <section className="panel saved-collections" aria-labelledby="saved-collections-title">
        <div className="panel-heading">
          <div><h2 id="saved-collections-title">{tr('Dışa aktarım koleksiyonları')}</h2><p>{collectionFiles > 0
            ? tr(`${data.collections.length.toLocaleString(locale)} koleksiyon kaydı${collectionFileErrors > 0 ? ` · ${collectionFileErrors} dosya okunamadı` : ''}`)
            : tr('Koleksiyon dosyası dışa aktarımda bulunamadı')}</p></div>
        </div>
        {collectionFileErrors > 0 && <p className="saved-file-warning" role="status">{tr('Bazı koleksiyon dosyaları okunamadı. Hata ayrıntısı için dosya envanterini incele.')}</p>}
        {data.collections.length > 0 ? (
          <div className="saved-collection-grid">
            {data.collections.map(collection => (
              <article className="saved-collection" key={collection.id}>
                <strong>{collection.name}</strong>
                <small>{formatDate(collection.timestamp, language)}</small>
                {collection.details.map((field, index) => <SavedFieldRow key={`${field.label}-${index}`} field={field} />)}
              </article>
            ))}
          </div>
        ) : (
          <p className="empty-state">{tr(collectionFiles === 0
            ? 'Koleksiyon dosyası yok; bu, Instagram’da hiç koleksiyon olmadığı anlamına gelmez.'
            : data.collectionSources.length === 0
              ? 'Koleksiyon dosyası envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.'
              : 'Bu dışa aktarım koleksiyon kaydı içermiyor.')}
          </p>
        )}
      </section>

      <section className="panel saved-posts-panel" aria-labelledby="saved-posts-title">
        <div className="panel-heading">
          <div><h2 id="saved-posts-title">{tr('Kaydedilen gönderiler')}</h2><p>{postFiles > 0
            ? language === 'en'
              ? `${totalCount === null ? 'Count unavailable' : totalCount.toLocaleString(locale)} / ${data.savedPosts.length.toLocaleString(locale)} records shown${postFileErrors > 0 ? ` · ${postFileErrors} files unreadable` : ''}`
              : `${totalCount === null ? 'Sayı belirlenemiyor' : totalCount.toLocaleString(locale)} / ${data.savedPosts.length.toLocaleString(locale)} kayıt gösteriliyor${postFileErrors > 0 ? ` · ${postFileErrors} dosya okunamadı` : ''}`
            : tr('Kaydedilen gönderi dosyası dışa aktarımda bulunamadı')}</p></div>
        </div>
        {postFileErrors > 0 && <p className="saved-file-warning" role="status">{tr('Bazı kaydedilen gönderi dosyaları okunamadı. Hata ayrıntısı için dosya envanterini incele.')}</p>}
        <div className="saved-filters">
          <label className="saved-search">{tr('Ara')}
            <input value={query} onChange={event => onQuery(event.target.value)} placeholder={tr('Başlık, açıklama, hesap veya URL…')} />
          </label>
          <label>{tr('Kategori')}
            <select value={categoryFilter} onChange={event => onCategoryFilter(event.target.value)}>
              <option value="__all__">{tr('Tüm gönderiler')}</option>
              <option value="__uncategorized__">{tr('Kategorisiz')}</option>
              {settings.categories.map(category => <option value={`category:${category}`} key={category}>{category}</option>)}
            </select>
          </label>
          <label>{tr('Başlangıç tarihi')}<input type="date" value={dateFrom} onChange={event => onDateFrom(event.target.value)} /></label>
          <label>{tr('Bitiş tarihi')}<input type="date" value={dateTo} onChange={event => onDateTo(event.target.value)} /></label>
          <label>{tr('Sıralama')}
            <select value={sortOrder} onChange={event => onSortOrder(event.target.value as typeof sortOrder)}>
              <option value="newest">{tr('En yeni')}</option>
              <option value="oldest">{tr('En eski')}</option>
            </select>
          </label>
        </div>
        {posts.length > 0 ? (
          <div className="saved-post-list">
            {posts.map(post => (
              <article className="saved-post" key={post.id}>
                <div className="saved-post-heading">
                  <div>
                    <h3>{post.title ?? post.description ?? post.account ?? tr('Kaydedilen gönderi')}</h3>
                    {post.account && <p>{post.account}</p>}
                  </div>
                  <time>{formatDate(post.timestamp, language)}</time>
                </div>
                {post.details.map((field, index) => <SavedFieldRow key={`${field.label}-${index}`} field={field} />)}
                {post.urlText && (
                  <p className="saved-url">
                    <strong>URL:</strong>{' '}
                    {post.href
                      ? <a href={post.href} target="_blank" rel="noopener noreferrer">{post.urlText} ↗</a>
                      : <span>{post.urlText}</span>}
                  </p>
                )}
                {post.media.length > 0 && (
                  <div className="saved-media">
                    <strong>{tr('Medya bilgisi')}</strong>
                    {post.media.map((field, index) => <SavedFieldRow key={`${field.label}-${index}`} field={field} />)}
                  </div>
                )}
                <fieldset className="saved-assignment">
                  <legend>{tr('Kullanıcı kategorileri')}</legend>
                  {settings.categories.length > 0 ? settings.categories.map(category => (
                    <label key={category}>
                      <input
                        type="checkbox"
                        checked={(settings.assignments[post.id] ?? []).includes(category)}
                        onChange={event => onToggleCategory(post, category, event.target.checked)}
                      />
                      {category}
                    </label>
                  )) : <span>{tr('Önce bir kategori oluştur.')}</span>}
                </fieldset>
                <small className="saved-source" title={post.sourcePath}>{language === 'en' ? 'Source:' : 'Kaynak:'} {post.sourcePath}</small>
              </article>
            ))}
          </div>
        ) : (
          <p className="empty-state">{tr(postFiles === 0
            ? 'Kaydedilen gönderi dosyası yok; bu, hiç gönderi kaydedilmediği anlamına gelmez.'
            : data.savedPostSources.length === 0
              ? 'Kaydedilen gönderi dosyası envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.'
              : data.savedPosts.length === 0
                ? 'Bu dışa aktarımda kaydedilmiş gönderi kaydı yok.'
                : 'Bu filtrelerle eşleşen gönderi yok.')}</p>
        )}
        {pageCount > 1 && <div className="pagination">
          <span>{tr(`Sayfa ${page + 1} / ${pageCount}`)}</span>
          <div>
            <button className="button" type="button" disabled={page === 0} onClick={() => onPage(current => current - 1)}>{tr('Önceki')}</button>
            <button className="button" type="button" disabled={page >= pageCount - 1} onClick={() => onPage(current => current + 1)}>{tr('Sonraki')}</button>
          </div>
        </div>}
      </section>
    </>
  )
}

function SavedFieldRow({ field }: { field: { label: string; value: string; href?: string } }) {
  return (
    <p className="saved-field">
      <strong>{field.label}:</strong>{' '}
      {field.href
        ? <a href={field.href} target="_blank" rel="noopener noreferrer">{field.value} ↗</a>
        : <span>{field.value}</span>}
    </p>
  )
}

function Phase5View({
  groups,
  records,
  totalCount,
  allRecords,
  sourceFiles,
  sourceErrors,
  readableSources,
  categoryFilter,
  query,
  dateFrom,
  dateTo,
  sortOrder,
  page,
  pageCount,
  mediaUrls,
  emptyMessage,
  onCategory,
  onQuery,
  onDateFrom,
  onDateTo,
  onSort,
  onPage,
}: {
  groups: Array<{ key: string; label: string; files: number; errors: number; records: number }>
  records: Phase5Record[]
  totalCount: number
  allRecords: number
  sourceFiles: number
  sourceErrors: number
  readableSources: number
  categoryFilter: string
  query: string
  dateFrom: string
  dateTo: string
  sortOrder: 'newest' | 'oldest'
  page: number
  pageCount: number
  mediaUrls: Map<string, string>
  emptyMessage: string
  onCategory: (category: string) => void
  onQuery: (query: string) => void
  onDateFrom: (date: string) => void
  onDateTo: (date: string) => void
  onSort: (sort: 'newest' | 'oldest') => void
  onPage: (page: number | ((current: number) => number)) => void
}) {
  const language = useLanguage()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)
  const visibleGroup = groups.find(group => group.key === categoryFilter)
  return (
    <>
      <div className="results-heading">
        <div>
          <p className="eyebrow">{tr('FAZ 5 · MEDYA VE DİĞER HAREKETLER')}</p>
          <h1>{tr('Medya ve diğer hareketler')}</h1>
          <p className="subtitle">{tr('Arama, reklam, Threads, alışveriş, istatistik ve medya kayıtları yalnızca seçilen arşivden okunur.')}</p>
        </div>
      </div>
      <div className="summary-grid">
        <SummaryCard label={tr('Bulunan kaynak dosya')} value={sourceFiles} note={tr('Tanınan Faz 5 JSON grupları')} />
        <SummaryCard
          label={tr('Okunabilen kayıt')}
          value={readableSources > 0 ? allRecords : null}
          note={tr(sourceFiles === 0
            ? 'Kaynak dosya yok; kayıt sayısı bilinmiyor'
            : readableSources === 0
              ? 'Kaynak dosyalar okunamadı; sayı bilinmiyor'
              : sourceErrors > 0
                ? 'Eksik sonuç; bazı dosyalar okunamadı'
                : 'Dışa aktarım anlık görüntüsü')}
          tone={sourceErrors > 0 ? 'warning' : 'normal'}
        />
        <SummaryCard label={tr('Medya önizlemesi')} value={mediaUrls.size} note={tr('Arşivde bulunan dosyalar')} />
        <SummaryCard label={tr('Okuma hatası')} value={sourceErrors} note={tr(`${readableSources} kaynak dosya okundu`)} tone={sourceErrors > 0 ? 'warning' : 'normal'} />
      </div>
      {sourceFiles === 0 && <div className="notice"><strong>{tr('Bu arşivde bulunmuyor:')}</strong> {tr('Faz 5 kaynak JSON dosyaları. Bu, ilgili etkinliklerin hiç olmadığı anlamına gelmez.')}</div>}
      {sourceErrors > 0 && <div className="notice"><strong>{tr('Eksik sonuç:')}</strong> {language === 'en' ? `${sourceErrors} media/activity source files could not be read. Check the file inventory for details.` : `${sourceErrors} Faz 5 kaynak dosyası okunamadı. Ayrıntı için dosya envanterini incele.`}</div>}
      <section className="panel phase5-filters" aria-label={tr('Faz 5 kayıt filtreleri')}>
        <label>
          {tr('Kayıt grubu')}
          <select value={categoryFilter} onChange={event => onCategory(event.target.value)}>
            <option value="all">{tr('Tüm Faz 5 grupları')}</option>
            {groups.map(group => <option value={group.key} key={group.key}>{tr(group.label)} · {group.records.toLocaleString(locale)}</option>)}
          </select>
        </label>
        <label>
          {tr('Ara')}
          <input value={query} onChange={event => onQuery(event.target.value)} placeholder={tr('Kayıt ayrıntılarında ara')} />
        </label>
        <label>
          {tr('Başlangıç tarihi')}
          <input type="date" value={dateFrom} onChange={event => onDateFrom(event.target.value)} />
        </label>
        <label>
          {tr('Bitiş tarihi')}
          <input type="date" value={dateTo} onChange={event => onDateTo(event.target.value)} />
        </label>
        <label>
          {tr('Sıralama')}
          <select value={sortOrder} onChange={event => onSort(event.target.value as 'newest' | 'oldest')}>
            <option value="newest">{tr('En yeni')}</option>
            <option value="oldest">{tr('En eski')}</option>
          </select>
        </label>
      </section>
      <section className="panel phase5-panel" aria-label={tr('Faz 5 kayıtları')}>
        <div className="panel-heading">
          <div>
            <h2>{visibleGroup ? tr(visibleGroup.label) : tr('Arşiv kayıtları')}</h2>
            <p>{tr(`${totalCount.toLocaleString(locale)} eşleşen kayıt · ${sourceFiles} dosya · tarih ve kaynak yolu gösterilir`)}</p>
          </div>
        </div>
        {records.length > 0 ? (
          <>
            <div className="phase5-record-list">
              {records.map(record => (
                <article className="phase5-record" key={record.id}>
                  <header className="phase5-record-heading">
                    <div>
                      <strong>{record.details.find(detail => /title|başlık/i.test(detail.label))?.value ?? (visibleGroup ? tr(visibleGroup.label) : tr('Arşiv kaydı'))}</strong>
                      <time dateTime={record.occurredAt === null ? undefined : new Date(record.occurredAt).toISOString()}>{formatDate(record.occurredAt, language)}</time>
                    </div>
                    <small title={record.sourcePath}>{record.sourcePath}</small>
                  </header>
                  {record.details.length > 0 ? (
                    <dl className="phase5-details">
                      {record.details.map((detail, index) => (
                        <div key={`${detail.label}-${index}`}>
                          <dt>{tr(detail.label)}</dt>
                          <dd>{detail.href
                            ? <a href={detail.href} target="_blank" rel="noopener noreferrer">{detail.value} ↗</a>
                            : detail.value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : <p className="message-empty-content">{tr('Bu kayıt için ek ayrıntı arşivde bulunmuyor.')}</p>}
                  {record.mediaPaths.length > 0 && (
                    <div className="phase5-media-list" aria-label={tr('Arşivdeki medya')}>
                      {record.mediaPaths.map(path => {
                        const url = mediaUrls.get(path)
                        const mediaName = path.split('/').pop() || path
                        return (
                          <figure className="phase5-media" key={path}>
                            {url && /\.(?:mp4|mov|webm|m4v)$/i.test(path)
                              ? <video src={url} controls preload="metadata" playsInline aria-label={mediaName} />
                              : url
                                ? <img src={url} alt={mediaName} loading="lazy" decoding="async" />
                                : <p className="message-attachment-missing">{tr('Medya dosyası arşivde bulunamadı veya okunamadı.')}</p>}
                            <figcaption title={path}>{mediaName}</figcaption>
                          </figure>
                        )
                      })}
                    </div>
                  )}
                </article>
              ))}
            </div>
            {pageCount > 1 && <div className="pagination">
              <span>{tr(`Sayfa ${page + 1} / ${pageCount}`)}</span>
              <div>
                <button className="button" type="button" disabled={page === 0} onClick={() => onPage(current => typeof current === 'number' ? current - 1 : 0)}>{tr('Önceki')}</button>
                <button className="button" type="button" disabled={page >= pageCount - 1} onClick={() => onPage(current => typeof current === 'number' ? current + 1 : 1)}>{tr('Sonraki')}</button>
              </div>
            </div>}
          </>
        ) : <p className="empty-state">{tr(emptyMessage)}</p>}
      </section>
    </>
  )
}

function Phase6View({
  groups,
  visibleGroups,
  records,
  totalCount,
  sourceFiles,
  sourceErrors,
  readableSources,
  categoryFilter,
  query,
  dateFrom,
  dateTo,
  sortOrder,
  page,
  pageCount,
  emptyMessage,
  onToggleGroup,
  onCategory,
  onQuery,
  onDateFrom,
  onDateTo,
  onSort,
  onPage,
}: {
  groups: Array<{ key: string; label: string; files: number; errors: number; records: number }>
  visibleGroups: Set<string>
  records: Phase6Record[]
  totalCount: number
  sourceFiles: number
  sourceErrors: number
  readableSources: number
  categoryFilter: string
  query: string
  dateFrom: string
  dateTo: string
  sortOrder: 'newest' | 'oldest'
  page: number
  pageCount: number
  emptyMessage: string
  onToggleGroup: (key: string) => void
  onCategory: (category: string) => void
  onQuery: (query: string) => void
  onDateFrom: (date: string) => void
  onDateTo: (date: string) => void
  onSort: (sort: 'newest' | 'oldest') => void
  onPage: (page: number | ((current: number) => number)) => void
}) {
  const language = useLanguage()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)
  const visibleGroup = groups.find(group => group.key === categoryFilter)
  return (
    <>
      <div className="results-heading">
        <div>
          <p className="eyebrow">{tr('FAZ 6 · KİŞİSEL BİLGİLER VE GÜVENLİK')}</p>
          <h1>{tr('Kişisel bilgiler ve güvenlik')}</h1>
          <p className="subtitle">{tr('Kişisel, profil, kişi, cihaz, konum ve oturum kayıtları yalnızca seçilen arşivden okunur.')}</p>
        </div>
      </div>
      <div className="notice phase6-warning" role="note">
        {language === 'en' ? (
          <>
            <strong>Sensitive information:</strong> This section may include email, phone, contacts, location, IP address, device, and login security data.
            Categories are hidden by default. Select <strong>Show</strong> on any category you want to inspect.
            Visibility preferences stay in this session only and reset when a new archive is opened.
          </>
        ) : (
          <>
            <strong>Hassas bilgiler:</strong> Bu bölüm e-posta, telefon, kişiler, konum, IP adresi, cihaz ve giriş güvenliği verileri içerebilir.
            Kategoriler başlangıçta gizlidir. İçeriği yalnızca incelemek istediğin kategoride <strong>Görüntüle</strong>'yi seçerek aç.
            Gösterim tercihi bu oturumda kalır ve yeni arşiv açıldığında sıfırlanır.
          </>
        )}
      </div>
      <div className="summary-grid">
        <SummaryCard label={tr('Bulunan kaynak dosya')} value={sourceFiles} note={tr('Tanınan kişisel bilgi ve güvenlik dosyaları')} />
        <SummaryCard label={tr('Görüntülenen kategori')} value={visibleGroups.size} note={tr('Yalnız bu oturumda açık olanlar')} />
        <SummaryCard label={tr('Eşleşen görünür kayıt')} value={totalCount} note={tr('Gizli kategoriler sonuçlara dahil edilmez')} />
        <SummaryCard label={tr('Okuma hatası')} value={sourceErrors} note={tr(`${readableSources} kaynak dosya okundu`)} tone={sourceErrors > 0 ? 'warning' : 'normal'} />
      </div>
      {sourceFiles === 0 && <div className="notice"><strong>{tr('Bu arşivde bulunmuyor:')}</strong> {tr('Tanınan kişisel bilgi ve güvenlik JSON dosyaları. Bu, ilgili bilgilerin hesapta hiç olmadığı anlamına gelmez.')}</div>}
      {sourceErrors > 0 && <div className="notice"><strong>{tr('Eksik sonuç:')}</strong> {language === 'en' ? `${sourceErrors} source files could not be read. Check the file inventory for details.` : `${sourceErrors} kaynak dosyası okunamadı. Ayrıntı için dosya envanterini incele.`}</div>}
      {groups.length > 0 && (
        <section className="panel phase6-categories" aria-labelledby="phase6-category-title">
          <div className="panel-heading">
            <div>
              <h2 id="phase6-category-title">{tr('Kategori görünürlüğü')}</h2>
              <p>{tr('Her kategori ayrı açılır; gizli kayıtlar aramada ve sonuçlarda yer almaz.')}</p>
            </div>
          </div>
          <div className="phase6-category-list">
            {groups.map(group => {
              const isVisible = visibleGroups.has(group.key)
              return (
                <div className="phase6-category" key={group.key}>
                  <div>
                    <strong>{tr(group.label)}</strong>
                    <small>{language === 'en'
                      ? `${group.files} source files · ${isVisible ? `${group.records.toLocaleString(locale)} records visible` : 'records hidden'}${group.errors > 0 ? ` · ${group.errors} unreadable` : ''}`
                      : `${group.files} kaynak dosya · ${isVisible ? `${group.records.toLocaleString(locale)} kayıt görüntülenebilir` : 'kayıtlar gizli'}${group.errors > 0 ? ` · ${group.errors} dosya okunamadı` : ''}`}</small>
                  </div>
                  <button
                    className={isVisible ? 'button' : 'button primary'}
                    type="button"
                    aria-pressed={isVisible}
                    onClick={() => onToggleGroup(group.key)}
                  >{tr(isVisible ? 'Gizle' : 'Görüntüle')}</button>
                </div>
              )
            })}
          </div>
        </section>
      )}
      <section className="panel phase6-filters" aria-label={tr('Kişisel bilgi ve güvenlik filtreleri')}>
        <label>
          {tr('Kayıt grubu')}
          <select value={categoryFilter} onChange={event => onCategory(event.target.value)}>
            <option value="all">{tr('Tüm kategoriler')}</option>
            {groups.map(group => <option value={group.key} key={group.key}>{tr(group.label)}</option>)}
          </select>
        </label>
        <label>
          {tr('Ara')}
          <input value={query} onChange={event => onQuery(event.target.value)} placeholder={tr('Yalnız görüntülenen kayıtlarda ara')} />
        </label>
        <label>
          {tr('Başlangıç tarihi')}
          <input type="date" value={dateFrom} onChange={event => onDateFrom(event.target.value)} />
        </label>
        <label>
          {tr('Bitiş tarihi')}
          <input type="date" value={dateTo} onChange={event => onDateTo(event.target.value)} />
        </label>
        <label>
          {tr('Sıralama')}
          <select value={sortOrder} onChange={event => onSort(event.target.value as 'newest' | 'oldest')}>
            <option value="newest">{tr('En yeni')}</option>
            <option value="oldest">{tr('En eski')}</option>
          </select>
        </label>
      </section>
      <section className="panel phase6-panel" aria-label={tr('Görüntülenen kişisel bilgi ve güvenlik kayıtları')}>
        <div className="panel-heading">
          <div>
            <h2>{visibleGroup ? tr(visibleGroup.label) : tr('Görüntülenen arşiv kayıtları')}</h2>
            <p>{tr(`${totalCount.toLocaleString(locale)} görünür eşleşme · tarih ve kaynak yolu gösterilir`)}</p>
          </div>
        </div>
        {records.length > 0 ? (
          <>
            <div className="phase5-record-list">
              {records.map(record => (
                <article className="phase5-record" key={record.id}>
                  <header className="phase5-record-heading">
                    <div>
                      <strong>{record.details.find(detail => detail.label === 'Kayıt')?.value ?? (visibleGroup ? tr(visibleGroup.label) : tr('Arşiv kaydı'))}</strong>
                      <time dateTime={record.occurredAt === null ? undefined : new Date(record.occurredAt).toISOString()}>{formatDate(record.occurredAt, language)}</time>
                    </div>
                    <small title={record.sourcePath}>{record.sourcePath}</small>
                  </header>
                  {record.details.length > 0 ? (
                    <dl className="phase5-details">
                      {record.details.map((detail, index) => (
                        <div key={`${detail.label}-${index}`}>
                          <dt>{tr(detail.label)}</dt>
                          <dd>{detail.href
                            ? <a href={detail.href} target="_blank" rel="noopener noreferrer">{detail.value} ↗</a>
                            : detail.value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : <p className="message-empty-content">{tr('Bu kayıt için ek ayrıntı arşivde bulunmuyor.')}</p>}
                </article>
              ))}
            </div>
            {pageCount > 1 && <div className="pagination">
              <span>{tr(`Sayfa ${page + 1} / ${pageCount}`)}</span>
              <div>
                <button className="button" type="button" disabled={page === 0} onClick={() => onPage(current => typeof current === 'number' ? current - 1 : 0)}>{tr('Önceki')}</button>
                <button className="button" type="button" disabled={page >= pageCount - 1} onClick={() => onPage(current => typeof current === 'number' ? current + 1 : 1)}>{tr('Sonraki')}</button>
              </div>
            </div>}
          </>
        ) : <p className="empty-state">{tr(emptyMessage)}</p>}
      </section>
    </>
  )
}

function MessageView({
  threads,
  totalThreads,
  threadPage,
  threadPageCount,
  selectedThread,
  messages,
  totalMessages,
  messagePage,
  messagePageCount,
  query,
  categoryFilter,
  sortOrder,
  attachmentUrls,
  sourceFiles,
  sourceErrors,
  readableSources,
  readableMessageCount,
  subtitle,
  emptyMessage,
  onQuery,
  onCategory,
  onSort,
  onSelectThread,
  onThreadPage,
  onMessagePage,
}: {
  threads: MessageThread[]
  totalThreads: number
  threadPage: number
  threadPageCount: number
  selectedThread: MessageThread | null
  messages: DirectMessage[]
  totalMessages: number
  messagePage: number
  messagePageCount: number
  query: string
  categoryFilter: MessageCategoryFilter
  sortOrder: 'newest' | 'oldest'
  attachmentUrls: Map<string, string>
  sourceFiles: number
  sourceErrors: number
  readableSources: number
  readableMessageCount: number
  subtitle: string
  emptyMessage: string
  onQuery: (value: string) => void
  onCategory: (value: MessageCategoryFilter) => void
  onSort: (value: 'newest' | 'oldest') => void
  onSelectThread: (thread: MessageThread) => void
  onThreadPage: (value: number | ((current: number) => number)) => void
  onMessagePage: (value: number | ((current: number) => number)) => void
}) {
  const language = useLanguage()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{tr('MESAJ ARŞİVİ')}</p>
          <h1>{tr('Mesajlar')}</h1>
          <p className="subtitle">{tr(subtitle)}</p>
        </div>
      </div>
      {sourceErrors > 0 && (
        <div className="notice">
          {language === 'en'
            ? `${sourceErrors} message files could not be read. Displayed conversations and messages may be incomplete; see file inventory for details.`
            : `${sourceErrors} mesaj dosyası okunamadı. Görünen konuşma ve mesajlar eksik olabilir; ayrıntılar dosya envanterinde.`}
        </div>
      )}
      {sourceFiles === 0 && <div className="notice">{tr(emptyMessage)}</div>}
      {sourceFiles > 0 && readableSources === 0 && <div className="notice error-notice">{tr(emptyMessage)}</div>}
      <section className="panel message-filters" aria-label={tr('Mesaj arama ve filtreleri')}>
        <label className="message-search">{tr('Konuşma, kişi veya mesaj ara')}
          <input
            type="search"
            value={query}
            onChange={event => onQuery(event.target.value)}
            placeholder={tr('İsim veya mesaj metni…')}
          />
        </label>
        <label>{tr('Klasör')}
          <select value={categoryFilter} onChange={event => onCategory(event.target.value as MessageCategoryFilter)}>
            <option value="all">{tr('Tüm mesajlar')}</option>
            <option value="inbox">{tr('Gelen kutusu')}</option>
            <option value="requests">{tr('Mesaj istekleri')}</option>
            <option value="broadcast">{tr('Yayınlar')}</option>
            <option value="scheduled">{tr('Zamanlanmış bildirimler')}</option>
          </select>
        </label>
        <label>{tr('Tarih sıralaması')}
          <select value={sortOrder} onChange={event => onSort(event.target.value as 'newest' | 'oldest')}>
            <option value="newest">{tr('En yeni')}</option>
            <option value="oldest">{tr('En eski')}</option>
          </select>
        </label>
      </section>

      <div className="message-layout">
        <section className="panel message-conversations" aria-labelledby="conversation-title">
          <div className="panel-heading">
            <div>
              <h2 id="conversation-title">{tr('Konuşmalar')}</h2>
              <p>{tr(`${totalThreads.toLocaleString(locale)} eşleşen konuşma`)}</p>
            </div>
          </div>
          {threads.length > 0 ? (
            <div className="conversation-list">
              {threads.map(thread => {
                const title = thread.title || thread.participants.join(', ') || tr('İsimsiz konuşma')
                return (
                  <button
                    className={`conversation-row${selectedThread?.id === thread.id ? ' selected' : ''}`}
                    type="button"
                    key={thread.id}
                    aria-pressed={selectedThread?.id === thread.id}
                    onClick={() => onSelectThread(thread)}
                  >
                    <strong>{title}</strong>
                    <span>{thread.participants.join(', ') || tr('Katılımcı bilgisi yok')}</span>
                    <small>{thread.isPending ? tr('Bekleyen istek · ') : ''}{thread.messages.length.toLocaleString(locale)} {language === 'en' ? 'messages' : 'mesaj'} · {formatDate(thread.lastMessageAt, language)}</small>
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="empty-state">{readableMessageCount === 0 ? tr(emptyMessage) : tr('Bu aramayla eşleşen konuşma yok.')}</p>
          )}
          {threadPageCount > 1 && <div className="pagination">
            <span>{tr(`Sayfa ${threadPage + 1} / ${threadPageCount}`)}</span>
            <div>
              <button className="button" type="button" disabled={threadPage === 0} onClick={() => onThreadPage(current => current - 1)}>{tr('Önceki')}</button>
              <button className="button" type="button" disabled={threadPage >= threadPageCount - 1} onClick={() => onThreadPage(current => current + 1)}>{tr('Sonraki')}</button>
            </div>
          </div>}
        </section>

        <section className="panel message-thread" aria-label={tr('Seçili konuşma')}>
          {selectedThread ? (
            <>
              <div className="panel-heading message-thread-heading">
                <div>
                  <h2>{selectedThread.title || selectedThread.participants.join(', ') || tr('İsimsiz konuşma')}</h2>
                  <p>{selectedThread.participants.join(', ') || tr('Katılımcı bilgisi yok')} · {tr(`${selectedThread.sourcePaths.length} kaynak dosya`)}</p>
                </div>
                <span className="message-category-tag">{tr(messageCategoryLabels[selectedThread.category])}</span>
              </div>
              <div className="message-list">
                {messages.length > 0 ? messages.map(message => (
                  <MessageRow key={message.id} message={message} attachmentUrls={attachmentUrls} />
                )) : <p className="empty-state">{tr('Bu konuşmada gösterilecek mesaj yok.')}</p>}
              </div>
              {messagePageCount > 1 && <div className="pagination">
                <span>{tr(`${totalMessages.toLocaleString(locale)} mesaj · Sayfa ${messagePage + 1} / ${messagePageCount}`)}</span>
                <div>
                  <button className="button" type="button" disabled={messagePage === 0} onClick={() => onMessagePage(current => current - 1)}>{tr('Önceki')}</button>
                  <button className="button" type="button" disabled={messagePage >= messagePageCount - 1} onClick={() => onMessagePage(current => current + 1)}>{tr('Sonraki')}</button>
                </div>
              </div>}
            </>
          ) : (
            <p className="empty-state">{tr(emptyMessage)}</p>
          )}
        </section>
      </div>
    </>
  )
}

const messageCategoryLabels: Record<MessageCategory, string> = {
  inbox: 'Gelen kutusu',
  requests: 'Mesaj isteği',
  broadcast: 'Yayın',
  scheduled: 'Zamanlanmış',
}

function MessageRow({ message, attachmentUrls }: {
  message: DirectMessage
  attachmentUrls: Map<string, string>
}) {
  const language = useLanguage()
  const tr = (value: string) => t(value, language)
  const hasContent = Boolean(message.content?.trim())
  const hasDetails = hasContent || message.attachments.length > 0 || message.sharedContent
  return (
    <article className="message-row">
      <div className="message-meta">
        <strong>{message.sender ?? tr('Gönderen bilgisi yok')}</strong>
        <time dateTime={message.timestamp === null ? undefined : new Date(message.timestamp).toISOString()}>
          {formatDate(message.timestamp, language)}
        </time>
      </div>
      {hasContent && <p className="message-text">{message.content}</p>}
      {message.sharedContent && (
        <div className="message-shared">
          <span>{message.sharedContent.text}</span>
          {message.sharedContent.href && (
            <a href={message.sharedContent.href} target="_blank" rel="noopener noreferrer">{tr('Paylaşılan bağlantıyı aç ↗')}</a>
          )}
        </div>
      )}
      {message.attachments.length > 0 && (
        <div className="message-attachments">
          {message.attachments.map(attachment => (
            <MessageAttachmentView
              key={attachment.id}
              attachment={attachment}
              url={attachment.path ? attachmentUrls.get(attachment.path) : undefined}
            />
          ))}
        </div>
      )}
      {!hasDetails && <p className="message-empty-content">{tr('Bu mesajda metin veya ek bulunmuyor.')}</p>}
    </article>
  )
}

function MessageAttachmentView({ attachment, url }: {
  attachment: { id: string; kind: MessageAttachmentKind; name: string | null }
  url: string | undefined
}) {
  const language = useLanguage()
  const tr = (value: string) => t(value, language)
  if (!url) {
    return <p className="message-attachment-missing">{attachment.name ?? tr('Ek dosyası')} · {language === 'en' ? 'Attachment file not found in archive.' : 'Ek dosyası arşivde bulunamadı.'}</p>
  }
  if (attachment.kind === 'photo') {
    return <figure className="message-attachment">
      <img src={url} alt={attachment.name ?? tr('Mesaj eki')} loading="lazy" decoding="async" />
      {attachment.name && <figcaption>{attachment.name}</figcaption>}
    </figure>
  }
  if (attachment.kind === 'video') {
    return <figure className="message-attachment">
      <video src={url} controls preload="metadata" playsInline aria-label={attachment.name ?? tr('Mesaj videosu')} />
      {attachment.name && <figcaption>{attachment.name}</figcaption>}
    </figure>
  }
  return <div className="message-audio">
    <span>{attachment.name ?? tr('Sesli mesaj')}</span>
    <audio src={url} controls preload="metadata" aria-label={attachment.name ?? tr('Sesli mesaj')} />
  </div>
}

function ActivityView({ title, subtitle, activities, totalCount, page, pageCount, query, categoryFilter, categoryOptions, dateFrom, dateTo, sortOrder, showCategoryFilter, onQuery, onCategory, onDateFrom, onDateTo, onSort, onPage, people, emptyMessage }: {
  title: string
  subtitle: string
  activities: ActivityRecord[]
  totalCount: number | null
  page: number
  pageCount: number
  query: string
  categoryFilter: string
  categoryOptions: ArchiveScanResult['categories']
  dateFrom: string
  dateTo: string
  sortOrder: 'newest' | 'oldest'
  showCategoryFilter: boolean
  onQuery: (value: string) => void
  onCategory: (value: string) => void
  onDateFrom: (value: string) => void
  onDateTo: (value: string) => void
  onSort: (value: 'newest' | 'oldest') => void
  onPage: (value: number | ((current: number) => number)) => void
  people: FollowPerson[]
  emptyMessage: string
}) {
  const language = useLanguage()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)
  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">{tr('KRONOLOJİK KAYITLAR')}</p><h1>{tr(title)}</h1><p className="subtitle">{tr(subtitle)}</p></div>
    </div>
    <section className="panel" aria-labelledby="activity-filter-title">
      <div className="panel-heading">
        <div><h2 id="activity-filter-title">{tr('Ara ve filtrele')}</h2><p>{tr('Etkinlik türü, tarih aralığı ve kaynak dosyaya göre daralt.')}</p></div>
      </div>
      <div className="activity-filters">
        <label className="filter-wide">{tr('Arama')}
          <input value={query} onChange={event => { onQuery(event.target.value); onPage(0) }} placeholder={tr('Hesap, yorum, arama sorgusu…')} />
        </label>
        {showCategoryFilter && (
          <label>{tr('Kategori')}
            <select value={categoryFilter} onChange={event => { onCategory(event.target.value); onPage(0) }}>
              <option value="all">{tr('Tüm kategoriler')}</option>
              {categoryOptions.filter(category => category.fileCount > 0).map(category => <option key={category.key} value={category.key}>{tr(category.label)}</option>)}
            </select>
          </label>
        )}
        <label>{tr('Başlangıç tarihi')}<input type="date" value={dateFrom} onChange={event => { onDateFrom(event.target.value); onPage(0) }} /></label>
        <label>{tr('Bitiş tarihi')}<input type="date" value={dateTo} onChange={event => { onDateTo(event.target.value); onPage(0) }} /></label>
        <label>{tr('Sıralama')}
          <select value={sortOrder} onChange={event => onSort(event.target.value as typeof sortOrder)}>
            <option value="newest">{tr('En yeni')}</option>
            <option value="oldest">{tr('En eski')}</option>
          </select>
        </label>
      </div>
    </section>
    {people.length > 0 && (
      <section className="panel search-people" aria-labelledby="people-search-title">
        <div className="panel-heading"><div><h2 id="people-search-title">{tr('Eşleşen profiller')}</h2><p>{tr('Takip listelerinde bulunan hesaplar')}</p></div></div>
        {people.map(person => <PersonRow key={person.username} person={person} />)}
      </section>
    )}
    <section className="panel activity-panel" aria-label={tr(`${tr(title)} sonuçları`)}>
      <div className="panel-heading"><div><h2>{totalCount === null ? tr('Sayı belirlenemiyor') : tr(`${totalCount.toLocaleString(locale)} etkinlik`)}</h2><p>{tr('Her kayıtta tarih, tür ve kaynak dosya gösterilir.')}</p></div></div>
      {activities.length > 0 ? (
        <>
          <ActivityList activities={activities} />
          {pageCount > 1 && <div className="pagination">
            <span>{tr(`Sayfa ${page + 1} / ${pageCount}`)}</span>
            <div>
              <button className="button" type="button" disabled={page === 0} onClick={() => onPage(current => typeof current === 'number' ? current - 1 : 0)}>{tr('Önceki')}</button>
              <button className="button" type="button" disabled={page >= pageCount - 1} onClick={() => onPage(current => typeof current === 'number' ? current + 1 : 1)}>{tr('Sonraki')}</button>
            </div>
          </div>}
        </>
      ) : <p className="empty-state">{tr(emptyMessage)}</p>}
    </section>
  </>
  )
}

function ActivityList({ activities }: { activities: ActivityRecord[] }) {
  const language = useLanguage()
  const tr = (value: string) => t(value, language)
  return (
    <div className="timeline">
      {activities.map(activity => (
        <article className="event" key={activity.id}>
          <time className="event-date" dateTime={activity.occurredAt === null ? undefined : new Date(activity.occurredAt).toISOString()}>{formatDate(activity.occurredAt, language)}</time>
          <span className="event-mark" aria-hidden="true">◷</span>
          <div className="event-copy">
            <strong>{tr(activity.action)}</strong>
            <span>{activity.summary}</span>
            {activity.href && <a href={activity.href} target="_blank" rel="noopener noreferrer">{tr('İlgili bağlantıyı aç ↗')}</a>}
            <small>{tr(activity.interactionType
              ? interactionTypeLabels[activity.interactionType] ?? 'Etkileşim'
              : categoryLabels[activity.category] ?? 'Diğer dosyalar')}</small>
          </div>
          <span className="event-source" title={activity.sourcePath}>{activity.sourcePath}</span>
        </article>
      ))}
    </div>
  )
}

function InventoryView({ scanResult, entries, visibleCount, filter, page, pageCount, onFilter, onPage, onChooseArchive }: {
  scanResult: ArchiveScanResult
  entries: InventoryEntry[]
  visibleCount: number
  filter: InventoryFilter
  page: number
  pageCount: number
  onFilter: (filter: InventoryFilter) => void
  onPage: (page: number | ((current: number) => number)) => void
  onChooseArchive: () => void
}) {
  const language = useLanguage()
  const locale = getLocale(language)
  const tr = (value: string) => t(value, language)
  return (
    <>
      <div className="results-heading">
        <div>
          <p className="eyebrow">{tr('ENVANTER VE OKUNMA DURUMU')}</p>
          <h1>{tr('Dosya envanteri')}</h1>
          <p className="subtitle">{tr(`${tr(scanResult.source === 'zip' ? 'ZIP dosyası' : 'Çıkarılmış klasör')} · ${formatBytes(scanResult.archiveBytes)} seçildi`)}</p>
        </div>
        <button className="button" type="button" onClick={onChooseArchive}>{tr('Başka arşiv seç')}</button>
      </div>
      <div className="summary-grid">
        <SummaryCard label={tr('Toplam dosya')} value={scanResult.totalFiles} note={tr('Envantere alındı')} />
        <SummaryCard label={tr('JSON dosyası')} value={scanResult.jsonFiles} note={tr(`${scanResult.parsedJsonFiles} başarıyla okundu`)} />
        <SummaryCard label={tr('Okuma hatası')} value={scanResult.parseErrors} note={tr('JSON veya ZIP girdisi')} tone={scanResult.parseErrors > 0 ? 'warning' : 'normal'} />
        <SummaryCard label={tr('Desteklenmeyen')} value={scanResult.unsupportedFiles + scanResult.unsafePaths} note={tr(`${scanResult.unsupportedFiles} dosya türü · ${scanResult.unsafePaths} güvensiz yol`)} tone={scanResult.unsupportedFiles + scanResult.unsafePaths > 0 ? 'muted' : 'normal'} />
      </div>
      {scanResult.emptyCategories.length > 0 && <div className="notice">
        <strong>{tr('Bu arşivde bulunmuyor:')}</strong>{' '}
        {scanResult.emptyCategories.map(category => tr(categoryLabels[category])).join(', ')}.{' '}
        {language === 'en'
          ? 'A missing category does not mean that activity never occurred on the account.'
          : 'Bir kategorinin bulunmaması, hesapta o etkinliğin hiç olmadığı anlamına gelmez.'}
      </div>}
      <section className="panel" aria-labelledby="categories-title">
        <div className="panel-heading"><div><h2 id="categories-title">{tr('Kategori envanteri')}</h2><p>{tr('Bilinen ana klasörler ve bu arşivdeki JSON dosyaları')}</p></div></div>
        <div className="category-grid">{scanResult.categories.map(category => (
          <div className={`category-row${category.fileCount === 0 ? ' is-empty' : ''}`} key={category.key}>
            <span className="category-dot" aria-hidden="true" />
            <span className="category-name">{tr(category.label)}</span>
            <span className="category-count">{category.fileCount === 0 ? tr('Bu arşivde bulunmuyor') : tr(`${category.jsonCount} JSON · ${category.fileCount} dosya`)}</span>
          </div>
        ))}</div>
      </section>
      <section className="panel inventory-panel" aria-labelledby="inventory-title">
        <div className="panel-heading inventory-heading">
          <div><h2 id="inventory-title">{tr('Dosya listesi')}</h2><p>{tr(`${visibleCount.toLocaleString(locale)} dosya gösteriliyor · JSON içeriği bu tabloda gösterilmez`)}</p></div>
          <label className="filter-label"><span className="visually-hidden">{tr('Envanter filtresi')}</span>
            <select value={filter} onChange={event => onFilter(event.target.value as InventoryFilter)}>
              <option value="all">{tr('Tüm dosyalar')}</option>
              <option value="issues">{tr('Hatalar ve güvensiz yollar')}</option>
              <option value="unsupported">{tr('Desteklenmeyen dosyalar')}</option>
            </select>
          </label>
        </div>
        {entries.length > 0 ? (
          <>
            <div className="table-scroll"><table>
              <thead><tr><th scope="col">{tr('Kaynak dosya')}</th><th scope="col">{tr('Boyut')}</th><th scope="col">{tr('Durum')}</th></tr></thead>
              <tbody>{entries.map((entry, index) => (
                <tr key={`${entry.path}-${page * pageSize + index}`} className={entry.status === 'parse-error' || entry.status === 'unsafe-path' ? 'row-error' : ''}>
                  <td className="path-cell" title={entry.path}>{entry.path}</td><td>{formatBytes(entry.sizeBytes)}</td>
                  <td><span className={`status-tag status-${entry.status}`}>{tr(getStatusLabel(entry))}</span></td>
                </tr>
              ))}</tbody>
            </table></div>
            {pageCount > 1 && <div className="pagination">
              <span>{tr(`Sayfa ${page + 1} / ${pageCount}`)}</span>
              <div>
                <button className="button" type="button" disabled={page === 0} onClick={() => onPage(current => typeof current === 'number' ? current - 1 : 0)}>{tr('Önceki')}</button>
                <button className="button" type="button" disabled={page >= pageCount - 1} onClick={() => onPage(current => typeof current === 'number' ? current + 1 : 1)}>{tr('Sonraki')}</button>
              </div>
            </div>}
          </>
        ) : <p className="empty-state">{tr('Bu filtreyle eşleşen dosya yok.')}</p>}
      </section>
    </>
  )
}

function SummaryCard({ label, value, note, tone = 'normal' }: {
  label: string
  value: number | null
  note: string
  tone?: 'normal' | 'warning' | 'muted'
}) {
  const language = useLanguage()
  const locale = getLocale(language)
  return (
    <div className={`summary-card summary-${tone}`}>
      <span>{label}</span>
      <strong>{value === null ? '—' : value.toLocaleString(locale)}</strong>
      <small>{note}</small>
    </div>
  )
}

export default App
