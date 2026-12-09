# Chrome Web Store Yayınlama Rehberi (Kopyala-Yapıştır)

`dist-extension/insta-web-extension-store.zip` dosyasını oluşturmak için proje kök dizininde şunu çalıştır:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\pack-extension.ps1
```

Ardından [Chrome Web Store Developer Console](https://chrome.google.com/webstore/devconsole) → **New Item** → `dist-extension/insta-web-extension-store.zip` dosyasını yükle ve aşağıdaki alanları doldur:

---

## 1. Store Listing (Mağaza Bilgileri)

- **Name:** `Insta Web — Follow Manager`
- **Summary (Kısa açıklama, max 132 karakter):**
  `Connects Insta Web to your active browser session for live follow lists and user-initiated delayed unfollowing.`
- **Description (Detaylı açıklama):**
  ```text
  Insta Web — Follow Manager connects the Insta Web web app (https://ryleak.github.io/insta-web/) to your active Instagram browser session so you can view up-to-date follow relationships and manage accounts you manually select.

  Key Features:
  • Live Scan: View your current following, followers, mutuals, accounts not following you back, and followers you don't follow back — without downloading a ZIP export every time.
  • User-Initiated Delayed Actions: Select specific accounts in Insta Web to unfollow or withdraw pending follow requests with customizable random delays and safety cooldowns.
  • Pause, Resume & Stop anytime from either Insta Web or the extension popup.
  • Automatic Safety Stop: Immediately halts if a rate-limit, challenge, or login prompt is detected.
  • 100% Local & Private: Runs entirely in your browser. No passwords requested, no backend server, no analytics, no data collection.

  Disclaimer: This is an independent tool and is not affiliated with, endorsed by, or connected to Meta Platforms, Inc. or Instagram.
  ```
- **Category:** `Productivity` (veya `Tools`)
- **Language:** `Turkish` + `English` (veya `English`)
- **Store Icon (`128x128`):** `extension/icons/icon128.png`
- **Screenshots (`1280x800`):** Insta Web üzerindeki **Canlı Instagram taraması** ekranından 1–2 ekran görüntüsü (kişisel kullanıcı adlarını istersen bulanıklaştır).

---

## 2. Privacy Practices (Gizlilik ve İzin Gerekçeleri)

- **Single Purpose Description (Tek Amaç):**
  ```text
  Bridges the Insta Web web application (ryleak.github.io/insta-web) with the user's open Instagram tab so the user can fetch their current follow lists and perform user-initiated, delayed unfollow or pending-request cancellation actions locally in their browser.
  ```

- **Permission Justifications (İzin Gerekçeleri):**
  - **`tabs`:**
    `Used to locate the user's already-open instagram.com tab, navigate it to user-selected profiles during user-initiated unfollow actions, and send live status updates back to open Insta Web tabs.`
  - **`scripting`:**
    `Used to execute the live follow-list scan and user-initiated button clicks inside the user's active instagram.com tab using their existing browser session.`
  - **`storage`:**
    `Reserved for storing local user preferences (such as delay presets) within the browser. No personal data is transmitted externally.`
  - **`host_permissions` (`https://www.instagram.com/*`, `https://ryleak.github.io/*`):**
    `Required to communicate with the Insta Web interface on ryleak.github.io/insta-web and to read live follow lists / click follow buttons on instagram.com only when explicitly triggered by the user.`

- **Remote Code:** `No, I am not using Remote code`
- **Data Usage (Veri Toplama):** Hiçbir kutucuğu işaretleme (sıfır veri toplama) → 3 onay kutusunu işaretle ("I certify...").
- **Privacy Policy URL:**
  `https://github.com/Ryleak/insta-web/blob/main/docs/PRIVACY.md`

---

## 3. Yayın Durumu

Eklenti Chrome Web Store'da yayında: `https://chromewebstore.google.com/detail/insta-web-follow-manager/panpfkdoempckpegdfpdcgbglkgopkah`. Bağlantı `src/lib/unfollowExtension.ts` içindeki `CHROME_WEB_STORE_URL` sabitinde tutulur; sitede **"Chrome Web Store'dan yükle ↗"** butonu bu sabitle etkindir. ZIP indirme, elle kurulum için alternatif olarak kalır.
