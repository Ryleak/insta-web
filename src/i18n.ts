import { useSyncExternalStore } from 'react'

export type Language = 'tr' | 'en'

const languageStorageKey = 'insta-web-language'
const languageListeners = new Set<() => void>()

function readLanguage(): Language {
  try {
    const saved = localStorage.getItem(languageStorageKey)
    if (saved === 'tr' || saved === 'en') return saved
  } catch {
    // The browser may block storage; fall back to its language.
  }
  if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('tr')) {
    return 'tr'
  }
  return 'en'
}

let language: Language = readLanguage()

export function applyLanguageToDocument(activeLanguage: Language): void {
  if (typeof document === 'undefined') return
  document.documentElement.lang = activeLanguage
  document.title = activeLanguage === 'en'
    ? 'Archive — Instagram data export'
    : 'Arşiv — Instagram dışa aktarımı'
}

applyLanguageToDocument(language)

export function getLanguage(): Language {
  return language
}

export function getLocale(selectedLanguage: Language = language): string {
  return selectedLanguage === 'en' ? 'en-US' : 'tr-TR'
}

export function setLanguage(nextLanguage: Language): void {
  if (language === nextLanguage) return
  language = nextLanguage
  applyLanguageToDocument(nextLanguage)
  try {
    localStorage.setItem(languageStorageKey, nextLanguage)
  } catch {
    // The selected language still applies for this page session.
  }
  for (const listener of languageListeners) listener()
}

function subscribeLanguage(listener: () => void): () => void {
  languageListeners.add(listener)
  return () => languageListeners.delete(listener)
}

export function useLanguage(): Language {
  return useSyncExternalStore(subscribeLanguage, getLanguage, () => 'en')
}

const english: Record<string, string> = {
  // Brand, topbar & controls
  'Arşiv': 'Archive',
  'Arşiv ana sayfa': 'Archive home',
  'Arşivim': 'My archive',
  'Instagram dışa aktarımı': 'Instagram export',
  'Yalnızca bu tarayıcıda': 'Browser only',
  "Saklanan ZIP'i sil": 'Delete saved ZIP',
  'Saklanan ZIP’i sil': 'Delete saved ZIP',
  'Dil seç': 'Select language',
  'Tema değiştir': 'Toggle theme',
  'Koyu temaya geç': 'Switch to dark theme',
  'Açık temaya geç': 'Switch to light theme',
  'Açık tema': 'Light theme',
  'Koyu tema': 'Dark theme',
  'Türkçe': 'Turkish',
  'İngilizce': 'English',
  'Ana menüyü aç': 'Open main menu',
  'Menüyü kapat': 'Close menu',
  'Ana menü': 'Main menu',
  'Ana sayfalar': 'Main pages',
  'Çalışma alanı': 'Workspace',
  'Bu oturumda açık arşiv': 'Archive open in this session',
  'Arşiv kategorileri': 'Archive categories',
  '🔒 Açık ZIP bu tarayıcıda saklanır; buradan silebilirsin. Arşiv sunucuya gönderilmez.': '🔒 The open ZIP is stored in this browser; you can delete it anytime. Your archive is never sent to a server.',
  "Arşiv yalnızca seçtiğin dosyayı inceler. Bu uygulamadan Instagram'da işlem yapılamaz.": 'Archive only inspects the file you choose. No actions are performed on your Instagram account.',

  // Navigation & page titles
  'Genel bakış': 'Overview',
  'Takip ilişkileri': 'Follow relationships',
  'Etkinlik akışı': 'Activity feed',
  'Beğeni ve hikaye etkileşimleri': 'Likes and story interactions',
  'Mesajlar': 'Messages',
  'Medya ve diğer hareketler': 'Media and other activity',
  'Kişisel bilgiler ve güvenlik': 'Personal information and security',
  'Arşivde ara': 'Search archive',
  'Kaydedilenler': 'Saved',
  'Dosya envanteri': 'File inventory',
  'Kategori': 'Category',

  // Archive category labels
  'Bağlantılar': 'Connections',
  'Instagram etkinlikleri': 'Instagram activity',
  'Reklamlar ve ilgi alanları': 'Ads and topics',
  'Instagram dışı uygulamalar ve siteler': 'Apps and websites off Instagram',
  'Kayıtlı bilgiler ve aramalar': 'Logged information and searches',
  'Kişisel bilgiler': 'Personal information',
  'Güvenlik ve giriş bilgileri': 'Security and login information',
  'Tercihler': 'Preferences',
  'Diğer dosyalar': 'Other files',

  // Import & scan states
  'Bu tarayıcıdaki arşiv kontrol ediliyor…': 'Checking saved archive in this browser…',
  'ZIP seçme ekranı, kayıtlı arşiv kontrol edildikten sonra açılır.': 'The ZIP picker appears after checking for a saved archive.',
  'INSTAGRAM VERİ ARŞİVİ · YEREL OKUYUCU': 'INSTAGRAM DATA ARCHIVE · LOCAL VIEWER',
  'Arşivini aç': 'Open your archive',
  'Instagram ZIP dosyanı veya dışa aktarılmış klasörü seç. İçerik tarayıcıdan çıkmaz.': 'Choose your Instagram ZIP file or extracted folder. Your data never leaves your browser.',
  'Instagram arşivini ekle': 'Add your Instagram archive',
  'ZIP dosyanı seç veya bilgisayarından çıkarılmış klasörü aç.': 'Choose your ZIP file or open an extracted folder from your computer.',
  'Instagram arşivimi nereden indirebilirim?': 'Where can I download my Instagram archive?',
  'ZIP arşivini buraya bırak': 'Drop your ZIP archive here',
  'veya bilgisayarından seç': 'or choose from your computer',
  'ZIP dosyası seç': 'Choose ZIP file',
  'Instagram ZIP arşivi seç': 'Choose Instagram ZIP archive',
  'ZIP yerine klasör mü kullanıyorsun?': 'Using a folder instead of a ZIP?',
  'Çıkarılmış Instagram klasörünü seçebilirsin.': 'You can select an extracted Instagram folder.',
  'Bu tarayıcı klasör seçimini desteklemiyor.': 'This browser does not support folder selection.',
  'Klasör seç': 'Choose folder',
  'Çıkarılmış Instagram arşiv klasörü seç': 'Choose extracted Instagram archive folder',
  'Gizliliğin korunur.': 'Your privacy is protected.',
  "Instagram'ın resmi dışa aktarım yardımını aç": 'Open Instagram’s official export help page',
  'Arşiv taranıyor…': 'Scanning archive…',
  'İptal et': 'Cancel',
  'Arşiv tarama ilerlemesi': 'Archive scan progress',
  'Tarama iptal edildi. Dosyalar saklanmadı.': 'Scan cancelled. No files were stored.',
  'Arşiv tarayıcısı durdu. Dosya bozuk veya tarayıcı tarafından okunamıyor olabilir.': 'The archive scanner stopped. The file may be corrupted or unreadable by the browser.',
  'Tarayıcı arşiv işçisini başlatamadı. Sayfayı yenileyip tekrar dene.': 'The browser could not start the archive worker. Refresh the page and try again.',
  'Bu tarayıcıda saklanan Instagram ZIP arşivi ve açık kayıtlar silinsin mi?': 'Delete the Instagram ZIP archive and open records stored in this browser?',
  'Lütfen .zip uzantılı bir Instagram dışa aktarım dosyası seç.': 'Please choose an Instagram export file ending in .zip.',
  'Seçilen klasörde okunabilir dosya bulunamadı.': 'No readable files were found in the selected folder.',

  // Search & common controls
  'Tüm arşivde ara': 'Search the entire archive',
  'Arşivde ara: hesap, yorum, etkinlik…': 'Search archive: account, comment, activity…',
  'Ara': 'Search',
  'Arama': 'Search',
  'Ara ve filtrele': 'Search and filter',
  'Etkinlik türü, tarih aralığı ve kaynak dosyaya göre daralt.': 'Filter by activity type, date range, and source file.',
  'Hesap, yorum, arama sorgusu…': 'Account, comment, search query…',
  'Tüm kategoriler': 'All categories',
  'Başlangıç tarihi': 'Start date',
  'Bitiş tarihi': 'End date',
  'Sıralama': 'Sort',
  'En yeni': 'Newest',
  'En eski': 'Oldest',
  'Önceki': 'Previous',
  'Sonraki': 'Next',
  'Tarih yok': 'No date',
  'Başka arşiv seç': 'Choose another archive',
  'İlgili bağlantıyı aç ↗': 'Open related link ↗',
  'Etkileşim': 'Interaction',
  'KRONOLOJİK KAYITLAR': 'CHRONOLOGICAL RECORDS',
  'Eşleşen profiller': 'Matching profiles',
  'Takip listelerinde bulunan hesaplar': 'Accounts found in follow lists',
  'Sayı belirlenemiyor': 'Count unavailable',
  'Her kayıtta tarih, tür ve kaynak dosya gösterilir.': 'Each record shows its date, type, and source file.',

  // Overview
  'GENEL BAKIŞ · ZIP ARŞİVİ': 'OVERVIEW · ZIP ARCHIVE',
  'GENEL BAKIŞ · ÇIKARILMIŞ KLASÖR': 'OVERVIEW · EXTRACTED FOLDER',
  'Arşivindeki kayıtlar': 'Your archive records',
  'Yüklenen arşiv, oluşturulduğu tarihteki verilerin anlık görüntüsüdür; güncel Instagram durumunu göstermez.': 'The loaded archive is a snapshot from when it was created; it does not reflect live Instagram state.',
  'Takipçi': 'Followers',
  'Takip edilen': 'Following',
  'Seni takip etmeyenler': 'Not following you back',
  'Etkinlik kaydı': 'Activity records',
  'Arşivdeki liste': 'List from archive',
  'Dosya dışa aktarımda yok': 'File not in export',
  'Takip edilenler arasından': 'From accounts you follow',
  'İki liste de gerekli': 'Both lists required',
  'Faz 1 ve 3 kaynaklarından': 'From activity and interaction sources',
  'Etkinlik dosyası yok': 'No activity files',
  'Arşivdeki son etkinlikler': 'Recent archive activity',
  'Desteklenen kaynak dosyalardaki tarihli kayıtlar': 'Dated records from supported source files',
  'Tüm akışı gör →': 'View all activity →',
  'Bu arşivde gösterilebilecek etkinlik kaydı yok. Eksik dosyalar sıfır etkinlik anlamına gelmez.': 'No activity records to display in this archive. Missing files do not mean zero activity.',
  'Takip özeti': 'Follow summary',
  'Yalnızca arşivde bulunan listeler kullanılır': 'Uses only the lists found in this archive',
  'Tüm ilişkiler →': 'All relationships →',
  'Takip ettiklerin': 'Following',
  'Takipçilerin': 'Followers',
  'Arşiv özeti': 'Archive summary',
  'Dosya envanterini aç →': 'Open file inventory →',

  // Follow view
  'BAĞLANTILAR · DIŞA AKTARIM ANLIK GÖRÜNTÜSÜ': 'CONNECTIONS · EXPORT SNAPSHOT',
  'Karşılaştırma yalnızca dışa aktarımdaki takipçi ve takip edilen listeleri kullanır.': 'Comparison uses only the follower and following lists included in this export.',
  'Takip listesi': 'Follow list',
  'Karşılıklı takip': 'Mutual follows',
  'Bekleyen takip istekleri': 'Pending follow requests',
  'Son takip istekleri': 'Recent follow requests',
  'Takibi bırakılanlar': 'Recently unfollowed',
  'Gerekli dosya dışa aktarımda yok; sayı hesaplanamıyor.': 'Required file is not in this export; count cannot be calculated.',
  'Arama, tarih filtreleri ve sıralama yalnızca bu oturumda uygulanır.': 'Search, date filters, and sorting apply to this session only.',
  'Kullanıcı adında ara': 'Search usernames',
  'Kullanıcı adı ara…': 'Search username…',
  'Takip yılına göre filtrele': 'Filter by follow year',
  'Tüm yıllar': 'All years',
  'Tarihi olmayanlar': 'Without date',
  'Takip ayına göre filtrele': 'Filter by follow month',
  'Tüm aylar': 'All months',
  'Takip listesini sırala': 'Sort follow list',
  'Kullanıcı adı (A–Z)': 'Username (A–Z)',
  'Kullanıcı adı (Z–A)': 'Username (Z–A)',
  'Tarih (en yeni)': 'Date (newest)',
  'Bu listeyi oluşturmak için gereken veri dosyası dışa aktarımda yok. Bu, listede hiç kayıt olmadığı anlamına gelmez.': 'The data file needed for this list is not in this export. This does not mean the list is empty.',
  'Aramayla veya seçili filtrelerle eşleşen kullanıcı bulunamadı.': 'No accounts matched your search or selected filters.',
  'Bu listede kayıt bulunmuyor.': 'No records in this list.',
  'Bu sayfada gösterilecek kayıt yok.': 'No records to display on this page.',
  'Takip listesi sayfaları': 'Follow list pages',
  "Takipten çıkarma işlemi yapılmaz. Profili Instagram'da açıp işlemi kendin gerçekleştirebilirsin.": 'Unfollowing is not performed here. Open the profile on Instagram to manage it manually.',
  'Instagram’da profili aç ↗': 'Open profile on Instagram ↗',

  // Interactions & Activity messages
  'Gönderi beğenisi': 'Post like',
  'Yorum beğenisi': 'Comment like',
  'Yorum': 'Comment',
  'Hikaye görüntüleme': 'Story view',
  'Hikaye beğenisi': 'Story like',
  'Anket yanıtı': 'Poll response',
  'Soru yanıtı': 'Question response',
  'Test yanıtı': 'Quiz response',
  'Emoji kaydırıcısı yanıtı': 'Emoji slider response',
  'Çıkartma tepkisi': 'Sticker reaction',
  'Bu arşivde beğeni, yorum veya hikaye etkileşimi dosyası bulunmuyor. Bu, hiç etkileşim olmadığı anlamına gelmez.': 'No like, comment, or story interaction files were found in this archive. This does not mean there was no activity.',
  'Etkileşim dosyası envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.': 'Interaction files exist in the inventory but could not be read. Check the file inventory for error details.',
  'Okunan etkileşim dosyalarında kayıt bulunmuyor.': 'No records were found in the parsed interaction files.',
  'Bu filtrelerle eşleşen etkileşim yok.': 'No interactions match these filters.',
  'Desteklenen etkinlik kaynağı yok. Kısmi dışa aktarımda bulunmayan dosyalar sıfır etkinlik olarak değerlendirilmez.': 'No supported activity sources were found. Missing files in a partial export are not treated as zero activity.',
  'Bu kategori için desteklenen etkinlik dosyası yok. Dosyaların durumunu envanterden inceleyebilirsin.': 'No supported activity files for this category. Check file status in the inventory.',
  'Bu filtrelerle eşleşen etkinlik yok.': 'No activities match these filters.',
  'Bu dışa aktarımda etkileşim dosyası bulunmuyor; kayıt sayısı belirlenemiyor.': 'No interaction files in this export; record count cannot be determined.',
  'Bu dışa aktarımda desteklenen etkinlik dosyası bulunmuyor.': 'No supported activity files in this export.',
  'Bu kategori için desteklenen etkinlik dosyası yok; envanterdeki dosya sayısı etkinlik sayısı değildir.': 'No supported activity files for this category; inventory file count is not an activity count.',

  // Saved view
  'KAYDEDİLENLER · DIŞA AKTARIM ANLIK GÖRÜNTÜSÜ': 'SAVED · EXPORT SNAPSHOT',
  'Kaydedilen gönderiler': 'Saved posts',
  'Gönderi bilgileri yalnızca seçtiğin arşivden okunur. Kategoriler bu oturumda tutulur; kalıcı olması için ayar JSON’unu indir.': 'Post details are read only from your chosen archive. Categories stay in this session; download settings JSON to keep them.',
  'Koleksiyon kategorileri': 'Collection categories',
  'Kendi kategorilerini oluştur, gönderilere ata ve ayarlarını isteğe bağlı aktar.': 'Create your own categories, assign them to posts, and optionally export or import your settings.',
  'Ayarları JSON indir': 'Download settings JSON',
  'Ayarları içe aktar': 'Import settings',
  'Kategori ayarları JSON dosyası seç': 'Choose category settings JSON file',
  'Yeni kategori': 'New category',
  'Örn. Daha sonra bak': 'e.g. Watch later',
  'Oluştur': 'Create',
  'Kullanıcı kategorileri': 'Custom categories',
  'Henüz kullanıcı kategorisi yok. Instagram’dan gelen koleksiyonlar aşağıda ayrıca listelenir.': 'No custom categories yet. Collections from Instagram are listed separately below.',
  'Dışa aktarım koleksiyonları': 'Export collections',
  'Koleksiyon dosyası dışa aktarımda bulunamadı': 'Collection file not found in export',
  'Bazı koleksiyon dosyaları okunamadı. Hata ayrıntısı için dosya envanterini incele.': 'Some collection files could not be read. Check the file inventory for error details.',
  'Koleksiyon dosyası yok; bu, Instagram’da hiç koleksiyon olmadığı anlamına gelmez.': 'No collection file found; this does not mean you have no collections on Instagram.',
  'Koleksiyon dosyası envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.': 'Collection file exists in inventory but could not be read. Check the inventory for details.',
  'Bu dışa aktarım koleksiyon kaydı içermiyor.': 'This export contains no collection records.',
  'Kaydedilen gönderi dosyası dışa aktarımda bulunamadı': 'Saved posts file not found in export',
  'Bazı kaydedilen gönderi dosyaları okunamadı. Hata ayrıntısı için dosya envanterini incele.': 'Some saved post files could not be read. Check the file inventory for error details.',
  'Başlık, açıklama, hesap veya URL…': 'Title, description, account, or URL…',
  'Tüm gönderiler': 'All posts',
  'Kategorisiz': 'Uncategorized',
  'Kaydedilen gönderi': 'Saved post',
  'Medya bilgisi': 'Media info',
  'Önce bir kategori oluştur.': 'Create a category first.',
  'Kaydedilen gönderi dosyası yok; bu, hiç gönderi kaydedilmediği anlamına gelmez.': 'No saved posts file found; this does not mean you have no saved posts.',
  'Kaydedilen gönderi dosyası envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.': 'Saved posts file exists in inventory but could not be read. Check the inventory for details.',
  'Bu dışa aktarımda kaydedilmiş gönderi kaydı yok.': 'This export contains no saved post records.',
  'Bu filtrelerle eşleşen gönderi yok.': 'No posts match these filters.',
  'Kategori adı 1–60 karakter olmalı ve kontrol karakteri içermemelidir.': 'Category name must be 1–60 characters with no control characters.',
  'Bu kategori zaten var.': 'This category already exists.',
  'En fazla 100 kategori oluşturabilirsin.': 'You can create up to 100 categories.',
  'Kategori oluşturuldu. Ayarlar bu oturumda tutuluyor.': 'Category created. Settings are kept for this session.',
  'Kategori ayarları JSON olarak indirildi; arşiv içeriği dışa aktarılmadı.': 'Category settings downloaded as JSON; no archive content was exported.',
  'Kategori ayarları dosyası 10 MB sınırını aşıyor.': 'Category settings file exceeds the 10 MB limit.',
  'Kategori ayarları içe aktarılamadı.': 'Could not import category settings.',

  // Messages view
  'MESAJ ARŞİVİ': 'MESSAGE ARCHIVE',
  'Bu dışa aktarımda mesaj dosyası bulunmuyor; mesaj sayısı belirlenemiyor.': 'No message files in this export; message count cannot be determined.',
  'Bu arşivde mesaj dosyası bulunmuyor. Bu, hiç mesaj olmadığı anlamına gelmez.': 'No message files found in this archive. This does not mean you have no messages.',
  'Mesaj dosyaları envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.': 'Message files exist in inventory but could not be read. Check the inventory for details.',
  'Okunan mesaj dosyalarında konuşma kaydı bulunmuyor.': 'No conversation records found in parsed message files.',
  'Bu filtrelerle eşleşen konuşma yok.': 'No conversations match these filters.',
  'Mesaj arama ve filtreleri': 'Message search and filters',
  'Konuşma, kişi veya mesaj ara': 'Search conversations, people, or messages',
  'İsim veya mesaj metni…': 'Name or message text…',
  'Klasör': 'Folder',
  'Tüm mesajlar': 'All messages',
  'Gelen kutusu': 'Inbox',
  'Mesaj istekleri': 'Message requests',
  'Mesaj isteği': 'Message request',
  'Yayınlar': 'Broadcasts',
  'Yayın': 'Broadcast',
  'Zamanlanmış bildirimler': 'Scheduled notifications',
  'Zamanlanmış': 'Scheduled',
  'Tarih sıralaması': 'Date order',
  'Konuşmalar': 'Conversations',
  'İsimsiz konuşma': 'Untitled conversation',
  'Katılımcı bilgisi yok': 'No participant info',
  'Bekleyen istek · ': 'Pending request · ',
  'Bu aramayla eşleşen konuşma yok.': 'No conversations match this search.',
  'Seçili konuşma': 'Selected conversation',
  'Bu konuşmada gösterilecek mesaj yok.': 'No messages to display in this conversation.',
  'Gönderen bilgisi yok': 'Unknown sender',
  'Paylaşılan bağlantıyı aç ↗': 'Open shared link ↗',
  'Bu mesajda metin veya ek bulunmuyor.': 'This message has no text or attachments.',
  'Ek dosyası': 'Attachment',
  'Mesaj eki': 'Message attachment',
  'Mesaj videosu': 'Message video',
  'Sesli mesaj': 'Audio message',

  // Phase 5 view
  'FAZ 5 · MEDYA VE DİĞER HAREKETLER': 'MEDIA & OTHER ACTIVITY',
  'Arama, reklam, Threads, alışveriş, istatistik ve medya kayıtları yalnızca seçilen arşivden okunur.': 'Search, ads, Threads, shopping, insights, and media records are read only from your chosen archive.',
  'Bulunan kaynak dosya': 'Source files found',
  'Tanınan Faz 5 JSON grupları': 'Recognized media & activity JSON groups',
  'Okunabilen kayıt': 'Parsed records',
  'Kaynak dosya yok; kayıt sayısı bilinmiyor': 'No source files; count unknown',
  'Kaynak dosyalar okunamadı; sayı bilinmiyor': 'Source files unreadable; count unknown',
  'Eksik sonuç; bazı dosyalar okunamadı': 'Incomplete results; some files unreadable',
  'Dışa aktarım anlık görüntüsü': 'Export snapshot',
  'Medya önizlemesi': 'Media previews',
  'Arşivde bulunan dosyalar': 'Files found in archive',
  'Okuma hatası': 'Read errors',
  'Bu arşivde bulunmuyor:': 'Not included in this archive:',
  'Faz 5 kaynak JSON dosyaları. Bu, ilgili etkinliklerin hiç olmadığı anlamına gelmez.': 'Media and other activity JSON files. This does not mean there was no activity.',
  'Eksik sonuç:': 'Incomplete results:',
  'Faz 5 kayıt filtreleri': 'Media and activity filters',
  'Kayıt grubu': 'Record group',
  'Tüm Faz 5 grupları': 'All record groups',
  'Kayıt ayrıntılarında ara': 'Search record details',
  'Faz 5 kayıtları': 'Media and activity records',
  'Arşiv kayıtları': 'Archive records',
  'Arşiv kaydı': 'Archive record',
  'Bu kayıt için ek ayrıntı arşivde bulunmuyor.': 'No additional details for this record in the archive.',
  'Arşivdeki medya': 'Media in archive',
  'Medya dosyası arşivde bulunamadı veya okunamadı.': 'Media file not found or unreadable in archive.',
  'Bu arşivde Faz 5 kaynak dosyası bulunmuyor. Bu, ilgili etkinliklerin hiç olmadığı anlamına gelmez.': 'No media or other activity source files were found in this archive. This does not mean there was no activity.',
  'Faz 5 dosyaları envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.': 'Media and activity files exist in inventory but could not be read. Check the inventory for details.',
  'Okunan Faz 5 dosyalarında kayıt bulunmuyor.': 'No records found in parsed media and activity files.',
  'Bu filtrelerle eşleşen kayıt yok.': 'No records match these filters.',

  // Phase 5 source labels
  'Görüntülenen reklamlar': 'Ads viewed',
  'Görüntülenen gönderiler': 'Posts viewed',
  'İlgilenilen veya ilgilenilmeyen gönderiler': 'Posts you’re interested or not interested in',
  'İlgilenilmeyen gönderiler': 'Posts you’re not interested in',
  'Görüntülenen önerilen profiller': 'Suggested profiles viewed',
  'İzlenen videolar': 'Videos watched',
  'Meta reklamları hakkında': 'Ads about Meta',
  'Etkinlik veya bilgilerini kullanan reklamverenler': 'Advertisers using your activity or information',
  'Reklam tercihleri': 'Ad preferences',
  'Reklamverenlerle paylaşılan bilgiler': 'Information submitted to advertisers',
  'Sana ulaşmak için kullanılan diğer kategoriler': 'Other categories used to reach you',
  'Meta teknolojileri dışındaki etkinlik': 'Activity off Meta technologies',
  'Meta dışı etkinlik ayarları': 'Off-Meta activity settings',
  'Bağlantı geçmişi': 'Link history',
  'Bağlantı geçmişi ayarları': 'Link history settings',
  'Hedef kitle istatistikleri': 'Audience insights',
  'İçerik etkileşim istatistikleri': 'Content interactions insights',
  'Erişilen profiller istatistikleri': 'Profiles reached insights',
  'Hikaye istatistikleri': 'Stories insights',
  'Profil aramaları': 'Profile searches',
  'Son aramalar': 'Recent searches',
  'Kelime veya ifade aramaları': 'Word or phrase searches',
  'Etkinlik hatırlatmaları': 'Event reminders',
  'Anlık içerik etkileşimleri': 'Instants interactions',
  'Diğer medya içerikleri': 'Other media content',
  'Profil fotoğrafları': 'Profile photos',
  'Hikayeler': 'Stories',
  'Para kazanma uygunluğu': 'Monetization eligibility',
  'Bilgi indirme istekleri': 'Information download requests',
  'Hata raporları': 'Bug reports',
  'Alışveriş ve ödeme bilgileri': 'Checkout and payment information',
  'Son görüntülenen ürünler': 'Recently viewed items',
  'Threads takipçileri': 'Threads followers',
  'Threads takip edilenler': 'Threads following',
  'Threads profil bilgileri': 'Threads profile information',
  'Threads görüntülenen gönderiler': 'Threads posts viewed',

  // Phase 6 view
  'FAZ 6 · KİŞİSEL BİLGİLER VE GÜVENLİK': 'PERSONAL INFORMATION & SECURITY',
  'Kişisel, profil, kişi, cihaz, konum ve oturum kayıtları yalnızca seçilen arşivden okunur.': 'Personal, profile, contact, device, location, and session records are read only from your chosen archive.',
  'Hassas bilgiler:': 'Sensitive information:',
  'Tanınan kişisel bilgi ve güvenlik dosyaları': 'Recognized personal info & security files',
  'Görüntülenen kategori': 'Visible categories',
  'Yalnız bu oturumda açık olanlar': 'Shown in this session only',
  'Eşleşen görünür kayıt': 'Matching visible records',
  'Gizli kategoriler sonuçlara dahil edilmez': 'Hidden categories are excluded from results',
  'Tanınan kişisel bilgi ve güvenlik JSON dosyaları. Bu, ilgili bilgilerin hesapta hiç olmadığı anlamına gelmez.': 'Recognized personal info and security JSON files. This does not mean the account has no such records.',
  'Kategori görünürlüğü': 'Category visibility',
  'Her kategori ayrı açılır; gizli kayıtlar aramada ve sonuçlarda yer almaz.': 'Each category is toggled individually; hidden records are excluded from search and results.',
  'Görüntüle': 'Show',
  'Gizle': 'Hide',
  'Kişisel bilgi ve güvenlik filtreleri': 'Personal info and security filters',
  'Yalnız görüntülenen kayıtlarda ara': 'Search visible records only',
  'Görüntülenen kişisel bilgi ve güvenlik kayıtları': 'Visible personal info and security records',
  'Görüntülenen arşiv kayıtları': 'Visible archive records',
  'Bu arşivde kişisel bilgi veya güvenlik kaynağı bulunmuyor. Bu, ilgili bilgilerin hesapta hiç olmadığı anlamına gelmez.': 'No personal info or security sources were found in this archive. This does not mean no such data exists on the account.',
  'Kişisel bilgi ve güvenlik dosyaları envanterde var ancak okunamadı. Hata ayrıntısı için envanteri incele.': 'Personal info and security files exist in inventory but could not be read. Check the inventory for details.',
  'Kayıtlar başlangıçta gizlidir. İncelemek istediğin kategori için Görüntüle düğmesini seç.': 'Records are hidden by default. Select Show on any category you want to inspect.',
  'Okunan kişisel bilgi ve güvenlik dosyalarında kayıt bulunmuyor.': 'No records found in parsed personal info and security files.',

  // Phase 6 source labels
  'Senkronize kişiler': 'Synced contacts',
  'Otomatik doldurma bilgileri': 'Autofill information',
  'Cihaz ve kamera efektleri desteği': 'Device and camera effects support',
  'İki faktörlü kimlik doğrulama': 'Two-factor authentication',
  'İlgi duyulan konumlar': 'Locations of interest',
  'Profilde belirtilen konum': 'Profile based in',
  'Instagram arkadaş haritası': 'Instagram friend map',
  'Instagram profil bilgileri': 'Instagram profile information',
  'Not ve yeniden paylaşım etkileşimleri': 'Note and repost interactions',
  'Profil değişiklikleri': 'Profile changes',
  'Son bilinen konum': 'Last known location',
  'Giriş etkinliği': 'Login activity',
  'Çıkış etkinliği': 'Logout activity',
  'Parola değişikliği etkinliği': 'Password change activity',
  'Profil etkinliği': 'Profile activity',
  'Gizlilik ayarları değişiklikleri': 'Profile privacy changes',
  'Profil durumu değişiklikleri': 'Profile status changes',
  'Hesap oluşturma bilgileri': 'Signup details',

  // Phase 6 field labels
  'Biyografi': 'Bio',
  'İletişim bilgisi': 'Contact information',
  'Çerez adı': 'Cookie name',
  'Doğum tarihi': 'Date of birth',
  'Cihaz': 'Device',
  'E-posta': 'Email',
  'Ad': 'Name',
  'Cinsiyet': 'Gender',
  'IP adresi': 'IP address',
  'Dil kodu': 'Language code',
  'Yeni değer': 'New value',
  'Telefon doğrulama yöntemi': 'Phone confirmation method',
  'Telefon doğrulandı': 'Phone confirmed',
  'Telefon numarası': 'Phone number',
  'Bağlantı noktası': 'Port',
  'Önceki değer': 'Previous value',
  'Zaman': 'Time',
  'Kayıt': 'Record',
  'Tarayıcı ve cihaz bilgisi': 'User agent',
  'Kullanıcı adı': 'Username',
  'Web sitesi': 'Website',

  // Activity & interaction actions
  'Seni takip etmeye başladı': 'Started following you',
  'Takip etmeye başladı': 'Started following',
  'Takip isteği gönderdi': 'Sent follow request',
  'Takibi bıraktı': 'Unfollowed',
  'Arama yaptı': 'Searched',
  'Bağlantıyı açtı': 'Opened link',
  'Gönderiyi beğendi': 'Liked post',
  'Yorumu beğendi': 'Liked comment',
  'Yorum yaptı': 'Commented',
  'Hikayeyi görüntüledi': 'Viewed story',
  'Hikayeyi beğendi': 'Liked story',
  'Hikaye anketine yanıt verdi': 'Voted in story poll',
  'Hikaye sorusuna yanıt verdi': 'Answered story question',
  'Hikaye testine yanıt verdi': 'Answered story quiz',
  'Hikaye emoji kaydırıcısına yanıt verdi': 'Used story emoji slider',
  'Hikaye çıkartmasına tepki verdi': 'Reacted to story sticker',
  'Bu etkileşim için ek ayrıntı arşivde bulunmuyor.': 'No additional details for this interaction in the archive.',

  // Inventory view
  'ENVANTER VE OKUNMA DURUMU': 'INVENTORY & READ STATUS',
  'ZIP dosyası': 'ZIP file',
  'Çıkarılmış klasör': 'Extracted folder',
  'Toplam dosya': 'Total files',
  'Envantere alındı': 'Indexed in inventory',
  'JSON dosyası': 'JSON files',
  'JSON veya ZIP girdisi': 'JSON or ZIP entry',
  'Desteklenmeyen': 'Unsupported',
  'Kategori envanteri': 'Category inventory',
  'Bilinen ana klasörler ve bu arşivdeki JSON dosyaları': 'Known top-level folders and JSON files in this archive',
  'Bu arşivde bulunmuyor': 'Not in this archive',
  'Dosya listesi': 'File list',
  'Envanter filtresi': 'Inventory filter',
  'Tüm dosyalar': 'All files',
  'Hatalar ve güvensiz yollar': 'Errors and unsafe paths',
  'Desteklenmeyen dosyalar': 'Unsupported files',
  'Kaynak dosya': 'Source file',
  'Boyut': 'Size',
  'Durum': 'Status',
  'JSON okundu': 'JSON parsed',
  'JSON okunamadı': 'JSON unreadable',
  'Güvensiz ZIP yolu reddedildi': 'Unsafe ZIP path rejected',
  'Desteklenmeyen dosya': 'Unsupported file',
  'Bu filtreyle eşleşen dosya yok.': 'No files match this filter.',
}

const dynamicTranslations: Array<[RegExp, string]> = [
  [/^(.+) · (.+) seçildi$/, '$1 · $2 selected'],
  [/^(\d[\d,.]*) başarıyla okundu$/, '$1 parsed successfully'],
  [/^(\d[\d,.]*) dosya türü · (\d[\d,.]*) güvensiz yol$/, '$1 file types · $2 unsafe paths'],
  [/^(\d[\d,.]*) JSON · (\d[\d,.]*) dosya$/, '$1 JSON · $2 files'],
  [/^(\d[\d,.]*) dosya gösteriliyor · JSON içeriği bu tabloda gösterilmez$/, '$1 files shown · JSON contents are not displayed in this table'],
  [/^(\d[\d,.]*) eşleşen kayıt · (\d[\d,.]*) dosya · tarih ve kaynak yolu gösterilir$/, '$1 matching records · $2 files · date and source path are shown'],
  [/^(\d[\d,.]*) görünür eşleşme · tarih ve kaynak yolu gösterilir$/, '$1 visible matches · date and source path are shown'],
  [/^(\d[\d,.]*) kaynak dosya okundu$/, '$1 source files read'],
  [/^(\d[\d,.]*) kaynak dosya$/, '$1 source files'],
  [/^(\d[\d,.]*) eşleşen konuşma$/, '$1 matching conversations'],
  [/^(\d[\d,.]*) kayıt · anlık görüntü$/, '$1 records · snapshot'],
  [/^(\d[\d,.]*) kayıt · dışa aktarım anlık görüntüsü$/, '$1 records · export snapshot'],
  [/^(\d[\d,.]*) dosya$/, '$1 files'],
  [/^(\d[\d,.]*) etkinlik$/, '$1 activities'],
  [/^(\d[\d,.]*) mesaj · Sayfa (\d+) \/ (\d+)$/, '$1 messages · Page $2 of $3'],
  [/^Sayfa (\d+) \/ (\d+)$/, 'Page $1 of $2'],
  [/^(.+) \/ (.+) okundu$/, '$1 / $2 read'],
  [/^(\d[\d,.]*) \/ (\d[\d,.]*) dosya tarandı$/, '$1 / $2 files scanned'],
  [/^(\d[\d,.]*) koleksiyon kaydı · (\d[\d,.]*) dosya okunamadı$/, '$1 collection records · $2 files unreadable'],
  [/^(\d[\d,.]*) koleksiyon kaydı$/, '$1 collection records'],
  [/^Bu filtrelerle eşleşen kayıt yok\. (\d[\d,.]*) dosya okunamadığından sonuçlar eksik olabilir\.$/, 'No records match these filters. $1 files could not be read so results may be incomplete.'],
  [/^Bu filtrelerle eşleşen etkileşim yok\. (\d[\d,.]*) dosya okunamadığından sonuçlar eksik olabilir\.$/, 'No interactions match these filters. $1 files could not be read so results may be incomplete.'],
  [/^(.+) kategorisini kaldır$/, 'Remove category $1'],
  [/^“(.+)” kategorisi ve atamaları kaldırıldı\.$/, 'Category “$1” and its assignments were removed.'],
  [/^(\d[\d,.]*) kayda kategori atandı\. (\d[\d,.]*) kayıt bu arşivde bulunamadı ve atlandı\.$/, 'Categories assigned to $1 records. $2 records were not found in this archive and skipped.'],
  [/^(\d[\d,.]*) kayda kategori atandı\.$/, 'Categories assigned to $1 records.'],
  [/^Bu tarayıcıdaki saklanan arşiv açılamadı: (.+)$/, 'Could not open the archive saved in this browser: $1'],
  [/^Arşiv bu tarayıcıdan silinemedi: (.+)$/, 'Could not delete the archive from this browser: $1'],
  [/^(.+) sonuçları$/, '$1 results'],
]

export function t(value: string, selectedLanguage: Language = language): string {
  if (selectedLanguage === 'tr') return value
  const exact = english[value]
  if (exact) return exact
  for (const [pattern, replacement] of dynamicTranslations) {
    if (pattern.test(value)) return value.replace(pattern, replacement)
  }
  return value
}
