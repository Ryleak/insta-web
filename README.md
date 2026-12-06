# Insta Web

Instagram'dan indirdiğiniz **JSON biçimindeki veri dışa aktarımını** daha kolay inceleyin. Arşivinizi tarayıcıda açın; takip ilişkilerini, etkinlikleri, kaydedilenleri, mesajları ve desteklenen diğer kayıtları arayın, filtreleyin ve düzenli biçimde görüntüleyin.

> **Önemli:** Uygulama Instagram veya Meta tarafından geliştirilmemiştir ve onlarla bağlantılı değildir. Instagram bir Meta şirketidir. Uygulama dışa aktarımınızdaki her dosya türünü yorumladığını garanti etmez; tanınmayan dosyalar envanterde ayrıca gösterilir.

## Öne çıkanlar

- ZIP dışa aktarımını veya çıkarılmış arşiv klasörünü açın.
- Takipçi/takip edilen ilişkilerini, mesajları, kaydedilenleri ve desteklenen etkinlikleri inceleyin.
- Arama, kategori ve tarih filtreleri, sıralama ve sayfalama kullanın.
- Hassas kişisel bilgi kategorileri varsayılan olarak gizli başlar.
- Arşiv sunucuya yüklenmez; uygulama statik dosyalardan oluşur ve backend, analitik veya telemetri içermez.
- İsteğe bağlı olarak son açılan ZIP bu tarayıcıda yenileme sonrası tekrar açılmak üzere saklanır. ZIP şifrelenmez; arayüzden silinebilir.

## Hızlı başlangıç

```powershell
git clone https://github.com/Ryleak/insta-web.git
cd insta-web
npm.cmd ci
npm.cmd run dev
```

Terminalde gösterilen yerel adresi tarayıcıda açın. Ayrıntılar için [Kurulum rehberine](docs/INSTALLATION.md), arşiv açma ve özellikler için [Kullanım kılavuzuna](docs/USER_GUIDE.md) bakın.

## Instagram arşivinizi alın

Instagram **Hesaplar Merkezi → Bilgilerin ve izinlerin → Bilgilerini dışa aktar** bölümünden cihaza bir dışa aktarım hazırlayın. Uygulamada JSON biçimini ve ZIP dosyasını seçin. Menü adları sürüme ve dile göre değişebilir. Yalnızca seçtiğiniz veri gruplarını indirebilirsiniz; bulunmayan gruplar sıfır etkinlik olarak yorumlanmaz.

[Instagram'ın resmi yardım sayfası](https://help.instagram.com/181231772500920)

## Gizlilik ve güvenlik

Dosyalar tarayıcınızda işlenir. Başarılı taramadan sonra seçtiğiniz ZIP, yenileme sonrası yeniden açılabilmesi için bu tarayıcının IndexedDB alanına kaydedilebilir. Saklanan ZIP şifreli değildir ve tarayıcı tarafından temizlenebilir. Arşivi uygulama içindeki **Saklanan ZIP'i sil** kontrolüyle kaldırabilirsiniz.

Uygulama bağlantısını paylaşmanız arşivinizi paylaşmaz. Yine de Instagram dışa aktarımı mesajlar, kişiler, konum ve güvenlik bilgileri gibi hassas veriler içerebilir; ortak cihazlarda dikkatli olun ve arşiv dosyasını bu depoya yüklemeyin. Ayrıntılar: [Gizlilik ve veri işleme](docs/PRIVACY.md).

## Durum ve bilinen sınırlar

- Uygulama yerel geliştirme ve statik HTTPS barındırma için hazırlanmıştır; bu depo uygulamanın kendisini internette barındırmaz.
- Masaüstü Chrome, doğrulamanın yapıldığı hedef tarayıcıdır. Diğer tarayıcı ve mobil davranışları ayrıca doğrulanmalıdır.
- ZIP akışı test edilmiştir. Gerçek klasör seçimi ve işletim sistemi dosya seçicisi otomasyonla doğrulanamamıştır; ZIP kullanımı önerilir.
- Instagram dışa aktarımlarının yapısı değişebilir. Tanınmayan veya hatalı dosyalar envanterde görünür; eksik veri, Instagram'da hiç etkinlik olmadığı anlamına gelmez.
- Birden fazla arşiv sürümünü uygulama içinde saklama ve karşılaştırma özelliği yoktur.
- Herhangi bir açık kaynak lisansı henüz verilmemiştir. Depoyu herkese açık görmek, kodu yeniden kullanma veya dağıtma izni verildiği anlamına gelmez.

## Belgeler

- [Kurulum, geliştirme ve derleme](docs/INSTALLATION.md)
- [Kullanım kılavuzu](docs/USER_GUIDE.md)
- [Gizlilik ve veri işleme](docs/PRIVACY.md)
- [Güvenlik açığı bildirme](SECURITY.md)
- [Katkıda bulunma](CONTRIBUTING.md)

## Teknoloji

React, TypeScript, Vite ve tarayıcı içinde çalışan Web Worker. ZIP okuma için `fflate` kullanılır.
