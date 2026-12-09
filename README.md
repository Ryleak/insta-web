<div align="center">
  <img src="public/logo.png" alt="Insta Web Logo" width="84" height="84" />
  <h1>Insta Web — Follow Manager &amp; Archive</h1>
  <p>
    <strong>Live Instagram follow scanner, safe delayed unfollower &amp; local archive explorer.</strong><br />
    <strong>Canlı Instagram takip tarayıcı, güvenli gecikmeli takipten çıkarma &amp; yerel arşiv okuyucu.</strong>
  </p>
  <p>
    <a href="https://ryleak.github.io/insta-web/"><img src="https://img.shields.io/badge/Live_App_%2F_Canl%C4%B1_Uygulama-6758e5?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Live App / Canlı Uygulama" height="32" /></a>
    <a href="https://chromewebstore.google.com/detail/insta-web-follow-manager/panpfkdoempckpegdfpdcgbglkgopkah"><img src="https://img.shields.io/badge/Chrome_Web_Store_%2F_Eklentiyi_Y%C3%BCkle-1f8a52?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chrome Web Store" height="32" /></a>
  </p>
  <p>
    <a href="#english"><img src="https://img.shields.io/badge/English-3b3854?style=for-the-badge" alt="English" height="24" /></a>
    <a href="#turkce"><img src="https://img.shields.io/badge/T%C3%BCrk%C3%A7e-3b3854?style=for-the-badge" alt="Türkçe" height="24" /></a>
    <a href="docs/USER_GUIDE.md"><img src="https://img.shields.io/badge/User_Guide_%2F_K%C4%B1lavuz-3b3854?style=for-the-badge&logo=readthedocs&logoColor=white" alt="User Guide" height="24" /></a>
    <a href="docs/PRIVACY.md"><img src="https://img.shields.io/badge/Privacy_%2F_Gizlilik-3b3854?style=for-the-badge&logo=shield&logoColor=white" alt="Privacy" height="24" /></a>
  </p>
</div>

---

<a id="english"></a>

## What is Insta Web?

**Insta Web** is a 100% browser-based, privacy-first tool for managing your Instagram follow relationships and exploring your Instagram data export — with built-in **English / Turkish** switching and **Light / Dark** themes.

- **No password required** — never asks for your Instagram credentials.
- **No backend server** — everything runs locally in your browser; zero analytics or telemetry.
- **Two ways to use it:**
  1. **⚡ Live Scan (No ZIP needed)** via the companion Chrome/Edge extension (`Insta Web - Follow Manager`).
  2. **📦 Full ZIP Archive Viewer** for messages, saved posts, likes, comments, stories, and more.

<p align="center">
  <img src="docs/assets/preview-en.jpg" alt="Insta Web Live Scan & Follow Manager (English)" width="820" />
</p>

### Key Features

| ⚡ Live Instagram Scan (No ZIP) | 🧩 Chrome / Edge Extension |
|:--|:--|
| Fetch your live **following**, **followers**, **mutuals**, **not following you back**, and **followers you don't follow back** directly from your open Instagram session. | User-initiated delayed **unfollowing** and **pending follow request cancellation** using real UI clicks, randomized delays (*Safe / Balanced / Fast*), batch cooldowns, and automatic stop on rate limits (`429` / challenge). |
| **⏳ Pending Follow Requests (JSON only)** | **📦 Full Instagram ZIP Archive** |
| Upload only `pending_follow_requests.json` (no full ZIP needed) to list and withdraw old outgoing follow requests in one place. | Browse messages, saved posts & custom categories, likes, comments, stories, searches, ads, media, and file inventory inside a browser Web Worker. |

### Chrome / Edge Extension (`Insta Web - Follow Manager`)

> **Install from the store:** **[Insta Web - Follow Manager on Chrome Web Store ↗](https://chromewebstore.google.com/detail/insta-web-follow-manager/panpfkdoempckpegdfpdcgbglkgopkah)** — one click, automatic updates.

**Install (Chrome / Edge / Brave / Opera):**

1. Open the **[Chrome Web Store page](https://chromewebstore.google.com/detail/insta-web-follow-manager/panpfkdoempckpegdfpdcgbglkgopkah)** and click **Add to Chrome**.
2. Sign in to `instagram.com` in a tab, then open **[Insta Web ↗](https://ryleak.github.io/insta-web/)** → click **⚡ Live scan**.

<details>
<summary>Manual install from ZIP (alternative)</summary>

1. Download **[insta-web-extension.zip](https://ryleak.github.io/insta-web/insta-web-extension.zip)** and extract it into a folder.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder.

</details>

The extension popup includes a built-in **TR / EN** switcher, live progress bar, countdown timer, and **Pause / Resume / Stop** controls.

### Local Development

```powershell
git clone https://github.com/Ryleak/insta-web.git
cd insta-web
npm ci
npm run dev
```

Build & lint:

```powershell
npm run lint
npm run build
```

Pack a clean store-ready extension ZIP (`dist-extension/insta-web-extension-store.zip` + `public/insta-web-extension.zip`):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\pack-extension.ps1
```

### Privacy & Disclaimer

- All archive parsing, live scanning, and follow actions run **locally in your browser**. Nothing is uploaded to any server.
- Automated bulk actions may trigger Instagram rate limits; use small batches (20–50 accounts) with safe delays.
- *Disclaimer: Insta Web is an independent open-source project and is not affiliated with, endorsed by, or connected to Meta Platforms, Inc. or Instagram.*

---

<a id="turkce"></a>

## Insta Web Nedir?

**Insta Web**, Instagram takip ilişkilerini canlı olarak yönetmeni ve Instagram veri arşivini (ZIP) tarayıcında güvenle incelemeni sağlayan **%100 yerel**, açık kaynaklı bir web uygulamasıdır — dahili **Türkçe / İngilizce** dil ve **Açık / Koyu** tema desteğiyle.

- **Şifre istemez** — yalnızca kendi tarayıcındaki açık Instagram oturumunu kullanır.
- **Sunucusuz ve gizli** — hiçbir veri dışarıya gönderilmez; analitik veya takip kodu yoktur.
- **İki farklı kullanım:**
  1. **⚡ Canlı Tarama (ZIP gerekmez):** Chrome/Edge eklentisi (`Insta Web - Follow Manager`) ile güncel listeleri anlık çek ve güvenle takipten çıkar.
  2. **📦 Tam ZIP Arşiv Okuyucu:** Mesajlar, kaydedilenler, beğeniler, yorumlar, hikâyeler ve tüm arşiv kayıtlarını incele.

<p align="center">
  <img src="docs/assets/preview-tr.jpg" alt="Insta Web Canlı Tarama ve Takip Yöneticisi (Türkçe)" width="820" />
</p>

### Öne Çıkan Özellikler

| ⚡ Canlı Instagram Taraması (ZIP Gerekmez) | 🧩 Chrome / Edge Eklentisi |
|:--|:--|
| Güncel **takip ettiklerin**, **takipçilerin**, **karşılıklı takip**, **seni takip etmeyenler** ve **senin takip etmediklerin** listelerini ZIP indirmeden anlık olarak çek. | Seçtiğin hesapları **takipten çıkarma** ve **bekleyen takip isteklerini iptal etme**; *Güvenli / Dengeli / Hızlı* rastgele gecikmeler, mola sistemi, Duraklat/Durdur kontrolü ve hız sınırı/engel algılandığında otomatik durdurma. |
| **⏳ Bekleyen Takip İstekleri (Tek JSON)** | **📦 Tam Instagram ZIP Arşivi** |
| Tüm ZIP'i yüklemeden sadece `pending_follow_requests.json` dosyasını seçip bekleyen isteklerini listele ve tek tıkla geri çek. | Mesajlar, kaydedilen gönderiler & özel kategoriler, beğeniler, yorumlar, hikâyeler, aramalar, medya ve dosya envanterini Web Worker içinde hızla tara. |

### Chrome / Edge Eklentisi Kurulumu (`Insta Web - Follow Manager`)

> **Mağazadan kur:** **[Insta Web - Follow Manager — Chrome Web Store ↗](https://chromewebstore.google.com/detail/insta-web-follow-manager/panpfkdoempckpegdfpdcgbglkgopkah)** — tek tık, otomatik güncelleme.

**Kurulum (Chrome / Edge / Brave / Opera):**

1. **[Chrome Web Store sayfasını](https://chromewebstore.google.com/detail/insta-web-follow-manager/panpfkdoempckpegdfpdcgbglkgopkah)** aç ve **Chrome'a ekle**'ye bas.
2. Bir sekmede `instagram.com`'a giriş yap, ardından **[Insta Web ↗](https://ryleak.github.io/insta-web/)** sayfasını açıp **⚡ Canlı tarama** butonuna tıkla.

<details>
<summary>ZIP ile elle kurulum (alternatif)</summary>

1. **[insta-web-extension.zip](https://ryleak.github.io/insta-web/insta-web-extension.zip)** dosyasını indir ve bir klasöre çıkar.
2. `chrome://extensions` (Edge için `edge://extensions`) adresini aç ve **Geliştirici modu**'nu aç.
3. **Paketsiz öğe yükle** ile çıkardığın klasörü seç.

</details>

Eklenti penceresinde dahili **TR / EN** dil seçici, canlı ilerleme çubuğu, geri sayım ve **Duraklat / Devam Et / Durdur** kontrolleri bulunur.

### Belgeler

| Belge | İçerik |
|:--|:--|
| [Kurulum rehberi](docs/INSTALLATION.md) | Gereksinimler, yerel geliştirme ve statik yayınlama |
| [Kullanım kılavuzu](docs/USER_GUIDE.md) | Arşiv açma, gezinme, arama ve ZIP yönetimi |
| [Gizlilik](docs/PRIVACY.md) | Tarayıcı içi işleme, IndexedDB ve kullanıcı sorumluluğu |
| [Mağaza yayın rehberi](extension/STORE_LISTING.md) | Chrome Web Store paketleme ve izin açıklamaları |
| [Güvenlik](SECURITY.md) | Güvenlik açığı bildirimi |

### Teknoloji

**React · TypeScript · Vite · Web Workers · fflate · Chrome Extension (Manifest V3)**

> *Sorumluluk reddi: Insta Web bağımsız, açık kaynaklı bir araçtır; Meta Platforms, Inc. veya Instagram ile hiçbir bağlantısı yoktur.*
