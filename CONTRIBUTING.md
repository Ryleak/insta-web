# Katkıda bulunma

Hata bildirimleri ve iyileştirme katkıları memnuniyetle karşılanır. Katkı göndermeden önce ilgili davranışı doğrulayın ve değişikliğin uygulamanın yerel işleme/gizlilik modelini koruduğundan emin olun.

## Geliştirme akışı

1. Depoyu fork edip bir çalışma dalı oluşturun.
2. `npm.cmd ci` ile bağımlılıkları yükleyin ve `npm.cmd run dev` ile uygulamayı çalıştırın.
3. İlgili kontrolü ve üretim derlemesini çalıştırın:

   ```powershell
   npm.cmd run lint
   npm.cmd run build
   ```

4. Pull request'te kullanıcıya görünen değişikliği, test edilen senaryoları ve bilinen sınırları açıklayın.

## Gizlilik ve test verisi

- Gerçek Instagram ZIP'lerini, çıkarılmış dışa aktarımları, mesajları, ekran görüntülerini veya kişisel bilgileri commit etmeyin.
- Testlerde uydurma/sentetik veriler kullanın; gerçek hesap adları ve kayıt içerikleri eklemeyin.
- Arşiv içeriğini sunucuya, telemetriye veya kalıcı tarayıcı depolamasına gönderen yeni bir akış eklemeyin.
- Güvenli olmayan URL şemalarını tıklanabilir hale getirmeyin ve arşiv metnini HTML/kod olarak çalıştırmayın.
- Büyük arşivlerde Worker ve sayfalama davranışını, kısmi dışa aktarımları ve hata durumlarını göz önünde bulundurun.

Katkı göndermek, kodun belirli bir lisans altında yayımlanacağı anlamına gelmez. Depo için lisans seçimi henüz yapılmamıştır.
