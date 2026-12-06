import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

const themeStorageKey = 'insta-web-theme'
const themeListeners = new Set<() => void>()

function getSystemTheme(): Theme {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'light'
}

function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(themeStorageKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // Storage may be blocked; fall back to system preference.
  }
  return getSystemTheme()
}

let theme: Theme = readTheme()

export function applyThemeToDocument(activeTheme: Theme): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = activeTheme
  document.documentElement.style.colorScheme = activeTheme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute('content', activeTheme === 'dark' ? '#14161e' : '#6b5ce7')
  }
}

applyThemeToDocument(theme)

export function getTheme(): Theme {
  return theme
}

export function setTheme(nextTheme: Theme): void {
  if (theme === nextTheme) return
  theme = nextTheme
  applyThemeToDocument(nextTheme)
  try {
    localStorage.setItem(themeStorageKey, nextTheme)
  } catch {
    // Theme still applies for this session.
  }
  for (const listener of themeListeners) listener()
}

export function toggleTheme(): void {
  setTheme(theme === 'dark' ? 'light' : 'dark')
}

function subscribeTheme(listener: () => void): () => void {
  themeListeners.add(listener)
  return () => themeListeners.delete(listener)
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, getTheme, () => 'light')
}
