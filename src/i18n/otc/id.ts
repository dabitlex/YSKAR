import type otc from './de';

const id: typeof otc = {
  titel: 'Perdagangan OTC',
  einstiegText: 'Tukar YSR dengan BTC atau LTC, tanpa perantara.',

  liste: {
    intro: 'Penawaran ada di otc.yskar.app. Di sana buka order dengan “Open in the Mini App” atau pindai kodenya di sini.',
    introApp: "Penawaran ada di otc.yskar.app. Setiap order di sana menampilkan kode QR yang kamu baca di sini dengan “Pindai kode”.",
    seite: 'Buka otc.yskar.app',
    scannen: 'Pindai kode',
    einfuegen: "Tempel kode",
    einfuegenText: "Ketuk “Copy code” di otc.yskar.app lalu tempel kodenya di sini.",
    ausZwischenablage: "Dari papan klip",
    weiter: "Lanjut",
    einfuegenHand: "Tidak ada akses ke papan klip. Tekan lama kolomnya dan pilih “Tempel”.",
    offen: 'Pertukaran terbuka di perangkat ini',
    leer: 'Belum ada pertukaran terbuka di perangkat ini.',
    kauf: 'Beli',
    verkauf: 'Jual',
    stand: { gemerkt: 'dikonfirmasi', gesperrt: 'dikunci', eingeloest: 'diklaim', zurueck: 'diambil kembali' },
    einloesen: 'Klaim',
    zurueckholen: 'Ambil kembali',
    hinweis: 'Di sini hanya disimpan apa yang memang sudah ada di rantai. Aplikasi menurunkan rahasia setiap pertukaran dari dua belas katamu setiap kali.',
  },

  laden: 'Memuat order …',
  erneut: 'Coba lagi',
  pruefen: 'Memeriksa …',

  art: { login: 'Masuk', hash: 'Konfirmasi pembelian', sperren: 'Kunci YSR', einloesen: 'Klaim YSR', zurueck: 'Ambil kembali YSR' },

  login: {
    text: (domain: string) => `Masuk ke ${domain}. Situs hanya mengetahui alamatmu, tidak lebih. Tidak ada yang dibayar.`,
    seite: 'Situs',
    gueltig: 'Berlaku hingga',
  },
  hash: {
    text: 'Kamu mengonfirmasi pembelian ini. Untuk itu aplikasi menurunkan sidik dari dua belas katamu dan hanya mengirim sidik itu ke otc.yskar.app. Rahasianya tetap di sini.',
    bekommst: 'Kamu dapat',
    zahlst: 'Kamu bayar',
    gueltig: 'Berlaku hingga',
  },
  sperren: {
    text: 'Kamu mengunci YSR untuk pertukaran ini. Alamat kunci dihitung ulang sendiri oleh aplikasi dari bagian-bagian order.',
    betrag: 'Kamu mengunci',
    gegen: 'Kamu dapat',
    zurueckAb: (block: number) => `Jika pertukaran tidak terjadi, kamu mengambil kembali YSR mulai blok ${block}.`,
    weiter: 'Lanjut ke penguncian',
    titelSenden: 'Kunci YSR',
    textSenden: 'Alamat dan jumlah berasal dari order yang sudah diperiksa dan tidak bisa diubah.',
  },
  einloesen: {
    text: 'YSR penjual sudah terkunci dan siap. Dengan mengklaimnya, YSR pindah ke alamatmu.',
    erhaeltst: 'Kamu terima',
    gebuehr: 'Biaya jaringan',
    bestaetigt: 'Konfirmasi',
    bis: 'Paling lambat sampai blok',
    bald: 'Klaim secepat mungkin. otc.yskar.app menampilkan waktu aman yang tepat.',
  },
  zurueck: {
    text: 'Batas waktu sudah lewat. Kamu mengambil kembali YSR yang terkunci ke alamatmu.',
    erhaeltst: 'Kamu terima',
  },

  pin: 'PIN untuk menandatangani',
  jetzt: 'Tandatangani',
  signiert: 'Menandatangani …',

  fertig: {
    titel: 'Selesai',
    login: 'Sudah masuk. Kamu bisa kembali ke situs.',
    hash: 'Pembelian dikonfirmasi. Kamu bisa kembali ke situs.',
    tx: 'Terkirim. Transaksi masuk ke salah satu blok berikutnya.',
    zurListe: 'Ke pertukaranku',
  },

  fehler: {
    FORMAT: 'Ini bukan order dari otc.yskar.app.',
    VERSION: 'Order ini membutuhkan versi aplikasi yang lebih baru. Muat ulang Mini App.',
    ART: 'Aplikasi tidak mengenal order ini.',
    DATEN: 'Order rusak atau tidak lengkap. Tidak ada yang ditandatangani.',
    RUECKRUF: 'Order tidak punya alamat balasan yang valid. Tidak ada yang ditandatangani.',
    RUECKRUF_HOST: 'Order ingin mengirim jawaban ke situs selain otc.yskar.app. Tidak ada yang ditandatangani.',
    ADRESSE_FREMD: 'Order ini untuk alamat lain, bukan alamatmu.',
    NICHT_BETEILIGT: 'Alamatmu tidak terlibat dalam pertukaran ini.',
    SKRIPT: 'Alamat kunci tidak cocok dengan bagian-bagian order. Tidak ada yang ditandatangani.',
    FRISTEN: 'Batas waktu dalam order tidak benar.',
    ABGELAUFEN: 'Order ini sudah kedaluwarsa. Ambil yang baru di situs.',
    ZU_LANGE: 'Order ini berlaku lebih dari 15 menit. Tidak akan ditandatangani.',
    BETRAG: 'Jumlahnya berbeda dari yang kamu konfirmasi saat membeli.',
    GEHEIMNIS: 'Pertukaran ini bukan milik dua belas kata ini.',
    ZU_KNAPP: 'Sudah terlambat untuk mengunci: pembeli tidak akan punya waktu untuk mengklaim.',
    ZU_LANG: 'YSR-mu akan terkunci terlalu lama. Ambil order baru di situs.',
    UNBESTAETIGT: 'Kunci belum punya cukup konfirmasi. Coba lagi beberapa menit lagi.',
    GUTHABEN: 'Saldo di alamat kunci terlalu sedikit.',
    WARTEND: 'Sudah ada transaksi yang menunggu untuk kunci ini. Tunggu sampai masuk blok.',
    ZU_SPAET: 'Sudah terlambat untuk mengklaim. Setelah batas waktu, setiap pihak mengambil kembali uangnya.',
    ZU_FRUEH: 'Pengambilan kembali baru bisa setelah batas waktu lewat.',
  },
  netz: {
    seite: 'otc.yskar.app sedang tidak bisa dijangkau. Coba lagi sebentar lagi.',
    abgelaufen: 'Tautan ini sudah kedaluwarsa. Buka lagi order di situs.',
    knoten: 'Node sedang tidak merespons. Coba lagi sebentar lagi.',
    fassung: 'Jaringan saat ini tidak menerima pengeluaran dari kunci. Coba lagi sebentar lagi.',
    abgelehnt: (grund: string) => `Node menolak transaksi (${grund}). Tidak ada yang dibelanjakan.`,
    rueckruf: (text: string) => `Situs tidak mengonfirmasi: ${text}`,
  },
  anmeldung: {
    domain: 'Aplikasi hanya menandatangani login untuk yskar.app.',
    adresse: 'Login ini untuk alamat lain, bukan alamatmu.',
    abgelaufen: 'Login ini sudah kedaluwarsa. Muat ulang situs.',
    zu_lange: 'Login ini berlaku lebih dari 15 menit. Tidak akan ditandatangani.',
    sonst: 'Kode login ini rusak. Tidak ada yang ditandatangani.',
  },
};

export default id;
