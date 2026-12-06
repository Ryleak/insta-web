// Content script running on Insta Web (localhost / 127.0.0.1 / ryleak.github.io/insta-web).
// Bridges window.postMessage <-> chrome.runtime messages.

const APP_SOURCE = 'insta-web-app'
const EXT_SOURCE = 'insta-web-extension'
const EXT_VERSION = '1.1.0'

function postToPage(payload) {
  window.postMessage(
    {
      source: EXT_SOURCE,
      version: EXT_VERSION,
      ...payload,
    },
    window.location.origin,
  )
}

// Announce presence as soon as the script loads and when DOM is ready.
postToPage({ type: 'EXTENSION_READY' })
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    postToPage({ type: 'EXTENSION_READY' })
  })
}

// Forward commands from Insta Web page to the extension background worker.
window.addEventListener('message', (event) => {
  if (event.source !== window) return
  const data = event.data
  if (!data || data.source !== APP_SOURCE || typeof data.type !== 'string') return

  const { type, payload, requestId } = data

  if (!chrome.runtime?.id) {
    postToPage({
      type: type === 'PING' ? 'PONG' : 'COMMAND_RESULT',
      requestId,
      ok: false,
      error: 'Eklenti güncellendi; sayfayı yenile (F5).',
    })
    return
  }

  try {
    if (type === 'PING') {
      chrome.runtime.sendMessage({ type: 'GET_STATE' }, (response) => {
        if (chrome.runtime.lastError) {
          postToPage({
            type: 'PONG',
            requestId,
            ok: false,
            error: chrome.runtime.lastError.message,
          })
          return
        }
        postToPage({
          type: 'PONG',
          requestId,
          ok: true,
          state: response?.state ?? null,
          syncState: response?.syncState ?? null,
        })
      })
      return
    }

    chrome.runtime.sendMessage({ type, payload }, (response) => {
      if (chrome.runtime.lastError) {
        postToPage({
          type: 'COMMAND_RESULT',
          requestId,
          ok: false,
          error: chrome.runtime.lastError.message,
        })
        return
      }
      postToPage({
        type: 'COMMAND_RESULT',
        requestId,
        ok: Boolean(response?.ok),
        error: response?.error ?? null,
        state: response?.state ?? null,
        syncState: response?.syncState ?? null,
      })
    })
  } catch {
    postToPage({
      type: type === 'PING' ? 'PONG' : 'COMMAND_RESULT',
      requestId,
      ok: false,
      error: 'Eklenti bağlantısı yenilendi; sayfayı yenile (F5).',
    })
  }
})

// Listen for live state updates pushed by background.js.
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'UNFOLLOW_STATE') {
    postToPage({ type: 'STATE', state: message.state })
  } else if (message?.type === 'SYNC_STATE') {
    postToPage({ type: 'SYNC_STATE', syncState: message.syncState })
  }
})
