<div align="center">
  <img src="public/archive.svg" alt="Insta Web arşiv ikonu" width="88" height="88">
  <h1>Insta Web</h1>
  <p><strong>Instagram arşiviniz, artık gerçekten keşfedilebilir.</strong></p>
  <p>Dışa aktarımınızı açın. Takiplerinizi, mesajlarınızı, kaydedilenlerinizi ve daha fazlasını kendi tarayıcınızda inceleyin.</p>
  <p>
    <a href="#hızlı-başlangıç">Hemen başla</a> ·
    <a href="docs/USER_GUIDE.md">Kullanım kılavuzu</a> ·
    <a href="docs/PRIVACY.md">Gizlilik</a>
  </p>
</div>

---

## Arşivinizde neler var?

Instagram veri dışa aktarımı JSON dosyalarıyla dolu, klasörler arasında dağılmış bir arşivdir. **Insta Web**, bu dosyaları anlamlı ekranlara dönüştürür: arayın, filtreleyin, karşılaştırın ve kendi hızınızda keşfedin.

| 👥 Takip ilişkileri | 💬 Mesajlar |
|:--|:--|
| Takipçiler, takip ettikleriniz, karşılıklı takip ve sizi takip etmeyenler. | Gelen kutusu, mesaj istekleri, yayınlar ve arşivdeki ekler. |
| **♡ Kaydedilenler** | **⌁ Etkileşimler ve daha fazlası** |
| Gönderileri inceleyin; kendi kategorilerinizi oluşturup düzenleyin. | Beğeniler, yorumlar, hikâyeler, aramalar, medya, Threads ve desteklenen diğer arşiv kayıtları. |

> **Sizin arşiviniz, sizin kontrolünüzde.** Dosyalar tarayıcınızda işlenir; uygulamanın arşiv yükleyen bir sunucusu veya analitik sistemi yoktur. Hassas bilgi kategorileri başlangıçta gizlidir.

## Hızlı başlangıç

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

Üretim dosyaları `dist/` klasörüne çıkar. Barındırmak için bu klasörün içeriğini statik bir **HTTPS** sağlayıcısına yükleyin; bu depo uygulamayı canlı olarak barındırmaz.

## Bilmenizde fayda var

- ZIP tarama akışı doğrulanmıştır. Gerçek klasör seçimi tarayıcıya bağlıdır; mümkünse ZIP kullanın.
- Masaüstü Chrome doğrulanan hedef tarayıcıdır. Diğer tarayıcı ve mobil davranışları ayrıca test edilmelidir.
- Instagram'ın dışa aktarım yapısı değişebilir. Eksik dosya, ilgili etkinliğin hiç olmadığı anlamına gelmez.
- Uygulama birden fazla arşiv sürümünü saklayıp karşılaştırmaz.
- Uygulama yalnızca dışa aktarımı görüntüler; Instagram hesabınızda takip etme veya takipten çıkma işlemi yapmaz.

## Teknoloji

**React · TypeScript · Vite · Web Workers · fflate**
