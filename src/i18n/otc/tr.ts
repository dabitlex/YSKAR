import type otc from './de';

const tr: typeof otc = {
  titel: 'OTC ticareti',
  einstiegText: 'YSR’yi aracı olmadan BTC veya LTC ile takas et.',

  liste: {
    intro: 'Teklifler otc.yskar.app’te. Orada bir emri “Mini App’te aç” ile açarsın ya da kodunu burada tararsın.',
    introApp: "Teklifler otc.yskar.app’te. Oradaki her emir bir QR kodu gösterir; onu burada “Kodu tara” ile okursun.",
    seite: 'otc.yskar.app’i aç',
    scannen: 'Kodu tara',
    einfuegen: "Kodu yapıştır",
    einfuegenText: "otc.yskar.app’te “Kodu kopyala”ya dokun ve kodu buraya yapıştır.",
    ausZwischenablage: "Panodan",
    weiter: "Devam",
    einfuegenHand: "Panoya erişim yok. Alana uzun bas ve “Yapıştır”ı seç.",
    offen: 'Bu cihazdaki açık takaslar',
    leer: 'Bu cihazda henüz açık takas yok.',
    kauf: 'Alım',
    verkauf: 'Satış',
    stand: { gemerkt: 'onaylandı', gesperrt: 'kilitlendi', eingeloest: 'alındı', zurueck: 'geri alındı' },
    einloesen: 'Al',
    zurueckholen: 'Geri al',
    hinweis: 'Burada yalnızca zaten zincirde olanlar saklanır. Uygulama her takasın sırrını her seferinde on iki kelimenden yeniden türetir.',
  },

  laden: 'Emir yükleniyor …',
  erneut: 'Tekrar dene',
  pruefen: 'Kontrol ediliyor …',

  art: { login: 'Giriş yap', hash: 'Alımı onayla', sperren: 'YSR kilitle', einloesen: 'YSR al', zurueck: 'YSR geri al' },

  login: {
    text: (domain: string) => `${domain} adresine giriş. Site yalnızca adresini öğrenir, başka hiçbir şeyi değil. Hiçbir ödeme yapılmaz.`,
    seite: 'Site',
    gueltig: 'Geçerlilik',
  },
  hash: {
    text: 'Bu alımı onaylıyorsun. Bunun için uygulama on iki kelimenden bir parmak izi türetir ve otc.yskar.app’e yalnızca bunu gönderir. Sırrın kendisi burada kalır.',
    bekommst: 'Alacağın',
    zahlst: 'Ödeyeceğin',
    gueltig: 'Geçerlilik',
  },
  sperren: {
    text: 'Bu takas için YSR kilitliyorsun. Kilit adresini uygulama emrin parçalarından kendisi yeniden hesapladı.',
    betrag: 'Kilitlediğin',
    gegen: 'Alacağın',
    zurueckAb: (block: number) => `Takas gerçekleşmezse YSR’yi ${block}. bloktan itibaren geri alırsın.`,
    weiter: 'Kilitlemeye devam et',
    titelSenden: 'YSR kilitle',
    textSenden: 'Adres ve tutar kontrol edilen emirden gelir ve değiştirilemez.',
  },
  einloesen: {
    text: 'Satıcının YSR’si kilitli ve hazır. Aldığında kendi adresine geçer.',
    erhaeltst: 'Alacağın',
    gebuehr: 'Ağ ücreti',
    bestaetigt: 'Onaylar',
    bis: 'En geç şu bloğa kadar',
    bald: 'Mümkün olduğunca erken al. Tam güvenli zamanı otc.yskar.app gösterir.',
  },
  zurueck: {
    text: 'Süre doldu. Kilitli YSR’ni kendi adresine geri alıyorsun.',
    erhaeltst: 'Alacağın',
  },

  pin: 'İmzalamak için PIN',
  jetzt: 'İmzala',
  signiert: 'İmzalanıyor …',

  fertig: {
    titel: 'Tamam',
    login: 'Giriş yapıldı. Siteye dönebilirsin.',
    hash: 'Alım onaylandı. Siteye dönebilirsin.',
    tx: 'Gönderildi. İşlem sonraki bloklardan birine girer.',
    zurListe: 'Takaslarıma',
  },

  fehler: {
    FORMAT: 'Bu otc.yskar.app’ten gelen bir emir değil.',
    VERSION: 'Bu emir uygulamanın daha yeni bir sürümünü gerektiriyor. Mini App’i yeniden yükle.',
    ART: 'Uygulama bu emri tanımıyor.',
    DATEN: 'Emir bozuk veya eksik. Hiçbir şey imzalanmadı.',
    RUECKRUF: 'Emrin geçerli bir dönüş adresi yok. Hiçbir şey imzalanmadı.',
    RUECKRUF_HOST: 'Emir yanıtı otc.yskar.app dışında bir siteye göndermek istiyor. Hiçbir şey imzalanmadı.',
    ADRESSE_FREMD: 'Bu emir senin adresin için değil.',
    NICHT_BETEILIGT: 'Adresin bu takasta yer almıyor.',
    SKRIPT: 'Kilit adresi emrin parçalarıyla eşleşmiyor. Hiçbir şey imzalanmadı.',
    FRISTEN: 'Emirdeki süreler doğru değil.',
    ABGELAUFEN: 'Bu emrin süresi doldu. Siteden yeni bir tane al.',
    ZU_LANGE: 'Bu emir 15 dakikadan uzun süre geçerli. İmzalanmaz.',
    BETRAG: 'Tutar, alımda onayladığın tutardan farklı.',
    GEHEIMNIS: 'Bu takas bu on iki kelimeye ait değil.',
    ZU_KNAPP: 'Kilitlemek için çok geç: alıcının almak için zamanı kalmazdı.',
    ZU_LANG: 'YSR’n çok uzun süre kilitli kalırdı. Siteden yeni bir emir al.',
    UNBESTAETIGT: 'Kilidin henüz yeterli onayı yok. Birkaç dakika sonra tekrar dene.',
    GUTHABEN: 'Kilit adresinde çok az var.',
    WARTEND: 'Bu kilit için zaten bekleyen bir işlem var. Bir bloğa girmesini bekle.',
    ZU_SPAET: 'Almak için çok geç. Süreler dolduktan sonra her taraf parasını geri alır.',
    ZU_FRUEH: 'Geri alma ancak süre dolduktan sonra mümkün.',
  },
  netz: {
    seite: 'otc.yskar.app şu anda ulaşılamıyor. Birazdan tekrar dene.',
    abgelaufen: 'Bu bağlantının süresi doldu. Emri sitede yeniden aç.',
    knoten: 'Düğüm şu anda yanıt vermiyor. Birazdan tekrar dene.',
    fassung: 'Ağ şu anda kilitlerden yapılan harcamaları kabul etmiyor. Birazdan tekrar dene.',
    abgelehnt: (grund: string) => `Düğüm işlemi reddetti (${grund}). Hiçbir şey harcanmadı.`,
    rueckruf: (text: string) => `Site onaylamadı: ${text}`,
  },
  anmeldung: {
    domain: 'Uygulama girişleri yalnızca yskar.app için imzalar.',
    adresse: 'Bu giriş senin adresin için değil.',
    abgelaufen: 'Bu girişin süresi doldu. Siteyi yeniden yükle.',
    zu_lange: 'Bu giriş 15 dakikadan uzun süre geçerli. İmzalanmaz.',
    sonst: 'Bu giriş kodu bozuk. Hiçbir şey imzalanmadı.',
  },
};

export default tr;
