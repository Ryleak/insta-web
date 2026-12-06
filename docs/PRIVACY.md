# Gizlilik ve veri işleme

Instagram dışa aktarımı kişisel ve hassas bilgiler içerebilir. Bu uygulamayı yalnızca kendi güvendiğiniz cihazda ve tarayıcı profilinde kullanın.

## Veriler nerede işlenir?

- ZIP açma, JSON ayrıştırma ve kayıt normalleştirme tarayıcıda, Web Worker içinde yapılır.
- Uygulamanın arşiv yükleyen bir backend/API'si, sunucu veritabanı, analitik veya telemetri özelliği yoktur.
- Ham JSON nesneleri işlendikten sonra atılır. Görüntülenen normalleştirilmiş kayıtlar ve dosya envanteri mevcut sayfa belleğinde tutulur.
- Mesaj ve desteklenen medya kayıtları yalnızca referanslanan ekleri gerektiğinde eşleştirir. Medya önizlemeleri sayfa belleğinde geçici Blob URL'leriyle gösterilir.
- Güvenli HTTP(S) bağlantıları kullanıcı tarafından açılabilir. Arşivdeki medya veya bağlantılar kendiliğinden çalıştırılmaz.

## Tarayıcıda kalıcı tutulan veri

Başarılı bir ZIP taramasından sonra uygulama, kullanıcının seçtiği son ZIP'i yenileme sonrası yeniden açılabilmesi için tarayıcının IndexedDB alanında saklar. Bu davranış uygulamanın tarayıcıda kalıcı tuttuğu temel arşiv verisidir:

- ZIP **şifrelenmez**; cihazınıza veya tarayıcı profilinize erişebilen biri dosyaya erişebilir.
- Tarayıcı depolama sınırları, kullanıcı işlemleri veya tarayıcının alan temizliği ZIP'i silebilir.
- Uygulamadaki **Saklanan ZIP'i sil** kontrolü hem ZIP'i hem açık arşiv görünümünü kaldırır.
- Çıkarılmış klasörler ve normalleştirilmiş kayıtlar IndexedDB'ye kaydedilmez.
- Hassas kategori görünürlük tercihleri ve kullanıcı kategori atamaları oturum belleğinde tutulur; yeni taramada görünürlük tercihleri sıfırlanır.
- Kullanıcının açıkça indirdiği kategori ayar JSON'u kategori adları ve kayıt parmak izleri içerir. Arşiv metnini ve URL'lerini içermez; yine de özel kabul edip güvenli saklayın.

## Paylaşılan uygulama ve barındırma

Uygulamanın statik HTTPS URL'si yalnızca uygulama kodunu ve statik varlıklarını sunar; kullanıcının seçtiği arşivi uygulama sahibine göndermez. Service worker uygulama kabuğunu, JavaScript/CSS dosyalarını ve arşiv Worker'ını önbelleğe alabilir; seçilmiş Instagram ZIP'i uygulama önbelleğine eklenmez.

Uygulama indirilirken barındırma sağlayıcısına normal web istekleri yapılır. Bu proje arşiv içeriği için uygulama sunucusuna istek göndermez. Barındırma sağlayıcısının kendi erişim günlükleri ve gizlilik koşulları uygulamanın kontrolü dışındadır.

## Kullanıcının sorumluluğu

- Ortak veya herkese açık cihazda arşiv açmayın; açtıysanız saklanan ZIP'i silin ve tarayıcı verilerini kontrol edin.
- Cihaz hesabınızı ve tarayıcı profilinizi parola/ekran kilidiyle koruyun.
- ZIP'i, mesaj görüntüsünü veya kişisel kayıtları herkese açık issue, pull request ya da ekran görüntüsüne eklemeyin.
- Uygulama bağlantısını paylaşmanın arşivi paylaşmadığını, ancak aynı cihaz/tarayıcı profilini paylaşmanın yerel kayıtları açığa çıkarabileceğini unutmayın.

Bu belgeler güvenlik garantisi veya bağımsız denetim iddiası değildir. Desteklenmeyen dosyalar envanterde görünür; eksik dosya, ilgili Instagram etkinliğinin hiç olmadığı anlamına gelmez.

