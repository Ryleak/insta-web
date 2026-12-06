<div align="center">
  <h1>Insta Web</h1>
  <p><strong>Explore your Instagram archive effortlessly.</strong> · <strong>Instagram arşivinizi kolayca keşfedin.</strong></p>
  <p>
    <a href="https://ryleak.github.io/insta-web/"><strong>Live App / Canlı Uygulama ↗</strong></a>
  </p>
  <p>
    <a href="#english"><strong>English</strong></a> ·
    <a href="#turkce"><strong>Türkçe</strong></a>
  </p>
  <p>
    <a href="#quick-start">Quick start</a> ·
    <a href="#hizli-baslangic">Hızlı başlangıç</a> ·
    <a href="docs/USER_GUIDE.md">User guide / Kullanım kılavuzu</a> ·
    <a href="docs/PRIVACY.md">Privacy / Gizlilik</a>
  </p>
</div>

---

<a id="english"></a>

## What's in your archive?

An Instagram data export is a bundle of JSON files scattered across dozens of folders. **Insta Web** turns those files into clean, searchable screens right in your browser: search, filter, compare, and explore at your own pace — with built-in **English / Turkish** language switching and **Light / Dark** theme support.

| 👥 Follow relationships | 💬 Messages |
|:--|:--|
| Followers, following, mutuals, pending requests, and accounts not following you back. | Inbox, message requests, broadcasts, scheduled notifications, and archive attachments. |
| **♡ Saved posts** | **⌁ Interactions & more** |
| Browse saved posts and export collections; create custom categories and export/import your settings. | Likes, comments, stories, searches, ads, media, Threads, personal/security records, and more. |

> **Your archive, under your control.** Files are processed locally in your browser; there is no backend server, analytics, or telemetry. Sensitive personal and security categories are hidden by default.

<a id="quick-start"></a>

## Quick start

**Use directly in your browser (no installation required):** [https://ryleak.github.io/insta-web/](https://ryleak.github.io/insta-web/)

Or run locally:

```powershell
git clone https://github.com/Ryleak/insta-web.git
cd insta-web
npm ci
npm run dev
```

Open the local URL printed in your terminal. If Windows PowerShell blocks `npm`, use `npm.cmd ci` and `npm.cmd run dev`.

Then select your Instagram export in the app. **A ZIP file is the recommended import path.** Recognized records are organized automatically; unsupported or unreadable files remain visible in the file inventory.

To prepare your Instagram export, see the [official Instagram help page](https://help.instagram.com/181231772500920). Accounts Center menu names may vary by app version. Choose **JSON** format and select the data groups you want to inspect.

## Privacy at a glance

- ZIP extraction and JSON parsing run locally inside a browser Web Worker.
- Your Instagram archive is never uploaded to a server; this project has no archive backend, analytics, or telemetry.
- The last opened ZIP may be stored in your browser's IndexedDB so it can reopen after a page refresh. **The stored ZIP is not encrypted.**
- The **Delete saved ZIP** button removes both the stored ZIP and the open archive view. Clearing browser site data also removes it.
- Sharing the app link does not share your archive. However, on shared devices, other users of the same browser profile could access a stored ZIP.

> Your Instagram export may contain private messages, contacts, location, and security data. Never upload your archive to GitHub, public issues, or screenshots.

Full details: [Privacy and data handling](docs/PRIVACY.md) *(TR)*.

## Documentation

| Document | Contents |
|:--|:--|
| [Installation guide](docs/INSTALLATION.md) | Requirements, local development, checks, and static hosting *(TR)* |
| [User guide](docs/USER_GUIDE.md) | Opening archives, navigation, search, and ZIP management *(TR)* |
| [Privacy and data handling](docs/PRIVACY.md) | Browser processing, IndexedDB storage, and user responsibility *(TR)* |
| [Security](SECURITY.md) | Reporting security issues safely |
| [Contributing](CONTRIBUTING.md) | Development workflow and contribution guidelines |

## Development

```powershell
npm ci
npm run lint
npm run build
```

Production assets are emitted to `dist/`. Pushes to `main` automatically build and deploy `dist/` to **GitHub Pages** at [https://ryleak.github.io/insta-web/](https://ryleak.github.io/insta-web/), or you can host `dist/` on any static **HTTPS** provider.

## Good to know

- The ZIP scan flow is verified. Extracted folder selection depends on browser support; prefer ZIP when possible.
- Desktop Chrome is the verified target browser. Other browsers and mobile layouts should be tested separately.
- Instagram's export format can change over time. A missing file does not mean zero activity.
- The app does not store or compare multiple historical archive versions.
- Read-only viewer: the app never follows, unfollows, or modifies anything on your Instagram account.

## Tech stack

**React · TypeScript · Vite · Web Workers · fflate**

---

<a id="turkce"></a>

## Arşivinizde neler var?

Instagram veri dışa aktarımı JSON dosyalarıyla dolu, klasörler arasında dağılmış bir arşivdir. **Insta Web**, bu dosyaları tarayıcınızda anlamlı ekranlara dönüştürür: arayın, filtreleyin, karşılaştırın ve kendi hızınızda keşfedin — dahili **Türkçe / İngilizce** dil seçeneği ve **Açık / Koyu tema** desteğiyle.

| 👥 Takip ilişkileri | 💬 Mesajlar |
|:--|:--|
| Takipçiler, takip ettikleriniz, karşılıklı takip, istekler ve sizi takip etmeyenler. | Gelen kutusu, mesaj istekleri, yayınlar, zamanlanmış bildirimler ve arşivdeki ekler. |
| **♡ Kaydedilenler** | **⌁ Etkileşimler ve daha fazlası** |
| Gönderileri ve koleksiyonları inceleyin; kendi kategorilerinizi oluşturup düzenleyin. | Beğeniler, yorumlar, hikâyeler, aramalar, reklamlar, medya, Threads ve desteklenen diğer arşiv kayıtları. |

> **Sizin arşiviniz, sizin kontrolünüzde.** Dosyalar tarayıcınızda işlenir; uygulamanın arşiv yükleyen bir sunucusu veya analitik sistemi yoktur. Hassas bilgi kategorileri başlangıçta gizlidir.

<a id="hizli-baslangic"></a>

## Hızlı başlangıç

**Kurulum yapmadan doğrudan tarayıcıda açın:** [https://ryleak.github.io/insta-web/](https://ryleak.github.io/insta-web/)

Veya yerel olarak çalıştırın:

```powershell
git clone https://github.com/Ryleak/insta-web.git
cd insta-web
npm ci
npm run dev
```

Terminalde görünen yerel adresi açın. Windows PowerShell, `npm` komutunu engellerse `npm.cmd ci` ve `npm.cmd run dev` kullanın.

Ardından Instagram dışa aktarımınızı uygulamada seçin. **ZIP dosyası önerilen içe aktarma yoludur.** Uygulama tanıdığı kayıtları düzenler; anlamlandıramadığı dosyalar envanterde görünür.

Instagram dışa aktarımınızı hazırlamak için [resmî yardım sayfasına](https://help.instagram.com/181231772500920) bakın. Hesaplar Merkezi menü adları uygulama sürümüne göre değişebilir. JSON biçiminde, ihtiyacınız olan veri gruplarını içeren bir dışa aktarım seçin.

## Gizliliğin kısa özeti

- ZIP açma ve JSON işleme tarayıcıda, Web Worker içinde gerçekleşir.
- Instagram arşiviniz uygulama sunucusuna gönderilmez; bu projede arşiv işleyen bir backend, analitik veya telemetri yoktur.
- Son açılan ZIP, yenileme sonrası tekrar açılabilmesi için bu tarayıcının IndexedDB alanında saklanabilir. **ZIP şifrelenmez.**
- **Saklanan ZIP'i sil** kontrolü ZIP'i ve açık arşiv görünümünü kaldırır. Tarayıcı verileri de kaydı silebilir.
- Uygulama bağlantısını paylaşmanız arşivinizi paylaşmaz. Ancak ortak cihazlarda tarayıcıdaki saklanan ZIP'e başkaları erişebilir.

> Instagram dışa aktarımınız özel mesajlar, kişiler, konum ve güvenlik bilgileri içerebilir. Arşivinizi GitHub'a, herkese açık issue'lara veya ekran görüntülerine eklemeyin.

Ayrıntılı açıklama: [Gizlilik ve veri işleme](docs/PRIVACY.md).

## Belgeler

| Belge | İçerik |
|:--|:--|
| [Kurulum rehberi](docs/INSTALLATION.md) | Gereksinimler, geliştirme, test ve statik dağıtım |
| [Kullanım kılavuzu](docs/USER_GUIDE.md) | Arşiv açma, gezinme, arama ve ZIP yönetimi |
| [Gizlilik ve veri işleme](docs/PRIVACY.md) | Tarayıcıda işleme, IndexedDB ve kullanıcı sorumluluğu |
| [Güvenlik](SECURITY.md) | Güvenlik sorunlarını güvenli biçimde bildirme |
| [Katkıda bulunma](CONTRIBUTING.md) | Geliştirme akışı ve katkı ilkeleri |

## Geliştirme

```powershell
npm ci
npm run lint
npm run build
```

Üretim dosyaları `dist/` klasörüne çıkar. `main` dalına yapılan gönderimler **GitHub Pages** üzerinden otomatik olarak [https://ryleak.github.io/insta-web/](https://ryleak.github.io/insta-web/) adresinde yayımlanır; isterseniz `dist/` içeriğini başka bir statik **HTTPS** sağlayıcısına da yükleyebilirsiniz.

## Bilmenizde fayda var

- ZIP tarama akışı doğrulanmıştır. Gerçek klasör seçimi tarayıcıya bağlıdır; mümkünse ZIP kullanın.
- Masaüstü Chrome doğrulanan hedef tarayıcıdır. Diğer tarayıcı ve mobil davranışları ayrıca test edilmelidir.
- Instagram'ın dışa aktarım yapısı değişebilir. Eksik dosya, ilgili etkinliğin hiç olmadığı anlamına gelmez.
- Uygulama birden fazla arşiv sürümünü saklayıp karşılaştırmaz.
- Uygulama yalnızca dışa aktarımı görüntüler; Instagram hesabınızda takip etme veya takipten çıkma işlemi yapmaz.

## Teknoloji

**React · TypeScript · Vite · Web Workers · fflate**
