import type otc from './de';

const vi: typeof otc = {
  titel: 'Giao dịch OTC',
  einstiegText: 'Đổi YSR lấy BTC hoặc LTC, không cần bên trung gian.',

  liste: {
    intro: 'Các ưu đãi có trên otc.yskar.app. Ở đó mở lệnh bằng “Open in the Mini App” hoặc quét mã của lệnh tại đây.',
    introApp: "Các ưu đãi có trên otc.yskar.app. Mỗi lệnh ở đó hiển thị một mã QR mà bạn đọc tại đây bằng “Quét mã”.",
    seite: 'Mở otc.yskar.app',
    scannen: 'Quét mã',
    einfuegen: "Dán mã",
    einfuegenText: "Nhấn “Copy code” trên otc.yskar.app rồi dán mã vào đây.",
    ausZwischenablage: "Từ bộ nhớ tạm",
    weiter: "Tiếp tục",
    einfuegenHand: "Không truy cập được bộ nhớ tạm. Nhấn giữ vào ô rồi chọn “Dán”.",
    offen: 'Giao dịch đang mở trên thiết bị này',
    leer: 'Chưa có giao dịch nào đang mở trên thiết bị này.',
    kauf: 'Mua',
    verkauf: 'Bán',
    stand: { gemerkt: 'đã xác nhận', gesperrt: 'đã khóa', eingeloest: 'đã nhận', zurueck: 'đã lấy lại' },
    einloesen: 'Nhận',
    zurueckholen: 'Lấy lại',
    hinweis: 'Ở đây chỉ lưu những gì vốn đã có trên chuỗi. Bí mật của mỗi giao dịch được ứng dụng suy ra lại từ mười hai từ của bạn mỗi lần.',
  },

  laden: 'Đang tải lệnh …',
  erneut: 'Thử lại',
  pruefen: 'Đang kiểm tra …',

  art: { login: 'Đăng nhập', hash: 'Xác nhận mua', sperren: 'Khóa YSR', einloesen: 'Nhận YSR', zurueck: 'Lấy lại YSR' },

  login: {
    text: (domain: string) => `Đăng nhập vào ${domain}. Trang web chỉ biết địa chỉ của bạn, không gì khác. Không có khoản thanh toán nào.`,
    seite: 'Trang web',
    gueltig: 'Có hiệu lực đến',
  },
  hash: {
    text: 'Bạn xác nhận giao dịch mua này. Để làm vậy, ứng dụng suy ra một dấu vân tay từ mười hai từ của bạn và chỉ gửi dấu vân tay đó đến otc.yskar.app. Bản thân bí mật vẫn ở đây.',
    bekommst: 'Bạn nhận',
    zahlst: 'Bạn trả',
    gueltig: 'Có hiệu lực đến',
  },
  sperren: {
    text: 'Bạn khóa YSR cho giao dịch này. Địa chỉ khóa do ứng dụng tự tính lại từ các phần của lệnh.',
    betrag: 'Bạn khóa',
    gegen: 'Bạn nhận',
    zurueckAb: (block: number) => `Nếu giao dịch không thành, bạn lấy lại YSR từ khối ${block}.`,
    weiter: 'Tiếp tục khóa',
    titelSenden: 'Khóa YSR',
    textSenden: 'Địa chỉ và số tiền lấy từ lệnh đã kiểm tra và không thể thay đổi.',
  },
  einloesen: {
    text: 'YSR của người bán đã được khóa và sẵn sàng. Khi nhận, chúng chuyển về địa chỉ của bạn.',
    erhaeltst: 'Bạn nhận',
    gebuehr: 'Phí mạng',
    bestaetigt: 'Xác nhận',
    bis: 'Chậm nhất đến khối',
    bald: 'Hãy nhận càng sớm càng tốt. otc.yskar.app hiển thị thời điểm an toàn chính xác.',
  },
  zurueck: {
    text: 'Đã hết hạn. Bạn lấy lại YSR đã khóa về địa chỉ của mình.',
    erhaeltst: 'Bạn nhận',
  },

  pin: 'Mã PIN để ký',
  jetzt: 'Ký',
  signiert: 'Đang ký …',

  fertig: {
    titel: 'Xong',
    login: 'Đã đăng nhập. Bạn có thể quay lại trang web.',
    hash: 'Đã xác nhận mua. Bạn có thể quay lại trang web.',
    tx: 'Đã gửi. Giao dịch sẽ vào một trong các khối tiếp theo.',
    zurListe: 'Đến các giao dịch của tôi',
  },

  fehler: {
    FORMAT: 'Đây không phải là lệnh từ otc.yskar.app.',
    VERSION: 'Lệnh này cần phiên bản ứng dụng mới hơn. Hãy tải lại Mini App.',
    ART: 'Ứng dụng không biết lệnh này.',
    DATEN: 'Lệnh bị hỏng hoặc không đầy đủ. Không có gì được ký.',
    RUECKRUF: 'Lệnh không có địa chỉ phản hồi hợp lệ. Không có gì được ký.',
    RUECKRUF_HOST: 'Lệnh muốn gửi câu trả lời đến một trang khác ngoài otc.yskar.app. Không có gì được ký.',
    ADRESSE_FREMD: 'Lệnh này dành cho một địa chỉ khác, không phải của bạn.',
    NICHT_BETEILIGT: 'Địa chỉ của bạn không tham gia giao dịch này.',
    SKRIPT: 'Địa chỉ khóa không khớp với các phần của lệnh. Không có gì được ký.',
    FRISTEN: 'Thời hạn trong lệnh không đúng.',
    ABGELAUFEN: 'Lệnh này đã hết hạn. Hãy lấy lệnh mới trên trang web.',
    ZU_LANGE: 'Lệnh này có hiệu lực hơn 15 phút. Lệnh sẽ không được ký.',
    BETRAG: 'Số tiền khác với số bạn đã xác nhận khi mua.',
    GEHEIMNIS: 'Giao dịch này không thuộc về mười hai từ này.',
    ZU_KNAPP: 'Đã quá muộn để khóa: người mua sẽ không còn thời gian để nhận.',
    ZU_LANG: 'YSR của bạn sẽ bị khóa quá lâu. Hãy lấy lệnh mới trên trang web.',
    UNBESTAETIGT: 'Khóa chưa có đủ xác nhận. Hãy thử lại sau vài phút.',
    GUTHABEN: 'Số dư trên địa chỉ khóa quá ít.',
    WARTEND: 'Đã có một giao dịch đang chờ cho khóa này. Hãy đợi đến khi nó vào khối.',
    ZU_SPAET: 'Đã quá muộn để nhận. Sau thời hạn, mỗi bên lấy lại tiền của mình.',
    ZU_FRUEH: 'Chỉ có thể lấy lại sau khi hết thời hạn.',
  },
  netz: {
    seite: 'Hiện không truy cập được otc.yskar.app. Hãy thử lại sau ít phút.',
    abgelaufen: 'Liên kết này đã hết hạn. Hãy mở lại lệnh trên trang web.',
    knoten: 'Nút mạng hiện không phản hồi. Hãy thử lại sau ít phút.',
    fassung: 'Mạng hiện không nhận chi tiêu từ khóa. Hãy thử lại sau ít phút.',
    abgelehnt: (grund: string) => `Nút mạng đã từ chối giao dịch (${grund}). Không có gì được chi.`,
    rueckruf: (text: string) => `Trang web không xác nhận: ${text}`,
  },
  anmeldung: {
    domain: 'Ứng dụng chỉ ký đăng nhập cho yskar.app.',
    adresse: 'Đăng nhập này dành cho một địa chỉ khác, không phải của bạn.',
    abgelaufen: 'Đăng nhập này đã hết hạn. Hãy tải lại trang web.',
    zu_lange: 'Đăng nhập này có hiệu lực hơn 15 phút. Sẽ không được ký.',
    sonst: 'Mã đăng nhập này bị hỏng. Không có gì được ký.',
  },
};

export default vi;
