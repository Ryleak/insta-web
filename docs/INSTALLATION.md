# Kurulum ve geliştirme

## Gereksinimler

- Node.js 20.19+ veya 22.12+
- npm
- Geliştirme sırasında güncel bir masaüstü tarayıcı (doğrulanan hedef masaüstü Chrome'dur)

Node.js ve npm sürümlerini kontrol edin:

```powershell
node --version
npm --version
```

## Yerel geliştirme

Depoyu klonlayıp bağımlılıkları yükleyin:

```powershell
git clone https://github.com/Ryleak/insta-web.git
cd insta-web
npm.cmd ci
```

Geliştirme sunucusunu başlatın:

```powershell
npm.cmd run dev
```

Terminalde yazan yerel adresi tarayıcıda açın. Geliştirme sunucusu uygulama dosyalarını sunar; seçtiğiniz Instagram arşivini almaz veya işlemez.

## Kontroller ve üretim derlemesi

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run preview
```

`npm run build`, statik dağıtım dosyalarını `dist/` klasörüne üretir. `npm run preview`, bu çıktıyı yerel olarak incelemek içindir.

## Statik HTTPS barındırma

Üretim için `dist/` içeriğini statik dosya barındıran bir HTTPS sağlayıcısına yükleyin. Bu depo bir backend gerektirmez; barındırma sağlayıcısı uygulama dosyalarını verir, arşiv dosyanız uygulama sunucusuna gönderilmez. HTTPS, güvenli tarayıcı özellikleri ve PWA davranışı için gereklidir.

Bu depoda belirli bir sağlayıcı, alan adı veya hazır GitHub Pages yapılandırması seçilmemiştir. Barındırma yapılandırmasını seçmeden önce sağlayıcının statik dosya ve HTTPS desteğini doğrulayın. Yayımlanan uygulama URL'si, bu depodaki kodu paylaşır; kullandığınız arşivi paylaşmaz.

## Sorun giderme

- - **Bağımlılık kurulumu başarısız:** Node.js sürümünü kontrol edip `npm.cmd ci` komutunu yeniden çalıştırın.
- **Tarayıcı klasör seçimini sunmuyor:** Dışa aktarım ZIP dosyasını kullanın; klasör seçimi tarayıcı desteğine bağlıdır ve doğrulanmış kabul edilmemelidir.
- **Bazı kategoriler boş veya kullanılamıyor:** Dışa aktarımınız o veri grubunu içermiyor olabilir. Dosya envanterini ve tarama hatalarını inceleyin; eksik veri sıfır etkinlik anlamına gelmez.
- **Büyük arşiv taranmıyor:** Uygulama sabit bir maksimum arşiv boyutu vaat etmez. Tarayıcı belleği ve cihaz kapasitesi sınır oluşturabilir; gösterilen hata/uyarıyı dikkate alın.
