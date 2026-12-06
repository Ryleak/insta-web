# Insta Web — Auto Unfollow Chrome Extension

Bu klasör, **Insta Web** üzerindeki "Seni takip etmeyenler" ve "Takip ettiklerin" listelerinden seçtiğin hesapları açık olan `instagram.com` oturumun üzerinden **rastgele gecikmeli ve molalı** şekilde takipten çıkarmak için geliştirilmiş Manifest V3 tarayıcı eklentisidir.

## Kurulum (Chrome / Edge / Brave)

1. Tarayıcıda adres çubuğuna `chrome://extensions` (Edge için `edge://extensions`) yazıp aç.
2. Sağ üstteki **Geliştirici modu (Developer mode)** anahtarını aç.
3. **Paketsiz öğe yükle (Load unpacked)** butonuna tıkla ve bu projedeki `extension` klasörünü seç.
4. Bir sekmede `https://www.instagram.com` adresini aç ve hesabına giriş yap.
5. **Insta Web** sayfasını yenile (`localhost` veya `https://ryleak.github.io/insta-web/`). "Takip ilişkileri" sekmesinde **Eklenti bağlı** yazısını göreceksin.

## Güvenlik ve Hız Sınırı

- Eklenti şifre istemez; yalnızca zaten giriş yaptığın `instagram.com` sekmesindeki mevcut oturumunu kullanır.
- İstekler arasına rastgele gecikme (varsayılan 5–10 sn) ve belirli sayıda işlem sonrası uzun mola (varsayılan her 10 kişide 90 sn) ekler.
- Instagram'dan hız sınırı (`429`), `feedback_required`, `challenge_required` veya oturum hatası gelirse kuyruğu **anında durdurur**.
- Otomatik toplu işlem Instagram kullanım koşullarına aykırı olabilir; küçük gruplar halinde (örn. tek seferde 20–50 kişi) ve güvenli gecikmelerle kullanman önerilir.
