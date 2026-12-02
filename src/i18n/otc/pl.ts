import type otc from './de';

const pl: typeof otc = {
  titel: 'Handel OTC',
  einstiegText: 'Wymieniaj YSR na BTC lub LTC, bez pośrednika.',

  liste: {
    intro: 'Oferty są na otc.yskar.app. Tam otwierasz zlecenie przyciskiem „Otwórz w Mini App” albo skanujesz tutaj jego kod.',
    introApp: "Oferty są na otc.yskar.app. Każde zlecenie pokazuje tam kod QR, który odczytujesz tutaj przyciskiem „Skanuj kod”.",
    seite: 'Otwórz otc.yskar.app',
    scannen: 'Skanuj kod',
    einfuegen: "Wklej kod",
    einfuegenText: "Na otc.yskar.app dotknij „Kopiuj kod” i wklej kod tutaj.",
    ausZwischenablage: "Ze schowka",
    weiter: "Dalej",
    einfuegenHand: "Brak dostępu do schowka. Przytrzymaj pole i wybierz „Wklej”.",
    offen: 'Otwarte wymiany na tym urządzeniu',
    leer: 'Na tym urządzeniu nie ma jeszcze otwartej wymiany.',
    kauf: 'Kupno',
    verkauf: 'Sprzedaż',
    stand: { gemerkt: 'potwierdzona', gesperrt: 'zablokowana', eingeloest: 'odebrana', zurueck: 'odzyskana' },
    einloesen: 'Odbierz',
    zurueckholen: 'Odzyskaj',
    hinweis: 'Zapisane jest tu tylko to, co i tak jest w łańcuchu. Sekret każdej wymiany aplikacja za każdym razem wyprowadza z Twoich dwunastu słów.',
  },

  laden: 'Wczytywanie zlecenia …',
  erneut: 'Spróbuj ponownie',
  pruefen: 'Sprawdzanie …',

  art: { login: 'Zaloguj się', hash: 'Potwierdź zakup', sperren: 'Zablokuj YSR', einloesen: 'Odbierz YSR', zurueck: 'Odzyskaj YSR' },

  login: {
    text: (domain: string) => `Logowanie do ${domain}. Strona poznaje Twój adres i nic więcej. Nic nie jest płacone.`,
    seite: 'Strona',
    gueltig: 'Ważne do',
  },
  hash: {
    text: 'Potwierdzasz ten zakup. Aplikacja wyprowadza w tym celu z Twoich dwunastu słów odcisk i wysyła na otc.yskar.app tylko jego. Sam sekret zostaje tutaj.',
    bekommst: 'Otrzymujesz',
    zahlst: 'Płacisz',
    gueltig: 'Ważne do',
  },
  sperren: {
    text: 'Blokujesz YSR na tę wymianę. Adres blokady aplikacja sama przeliczyła z części zlecenia.',
    betrag: 'Blokujesz',
    gegen: 'Otrzymujesz',
    zurueckAb: (block: number) => `Jeśli wymiana nie dojdzie do skutku, odzyskasz YSR od bloku ${block}.`,
    weiter: 'Dalej do blokady',
    titelSenden: 'Zablokuj YSR',
    textSenden: 'Adres i kwota pochodzą ze sprawdzonego zlecenia i nie można ich zmienić.',
  },
  einloesen: {
    text: 'YSR sprzedającego są zablokowane i gotowe. Odbierając je, przenosisz je na swój adres.',
    erhaeltst: 'Otrzymujesz',
    gebuehr: 'Opłata sieciowa',
    bestaetigt: 'Potwierdzenia',
    bis: 'Najpóźniej do bloku',
    bald: 'Odbierz jak najwcześniej. Dokładny bezpieczny moment pokazuje otc.yskar.app.',
  },
  zurueck: {
    text: 'Termin minął. Odzyskujesz swoje zablokowane YSR na swój adres.',
    erhaeltst: 'Otrzymujesz',
  },

  pin: 'PIN do podpisu',
  jetzt: 'Podpisz',
  signiert: 'Podpisywanie …',

  fertig: {
    titel: 'Gotowe',
    login: 'Zalogowano. Możesz wrócić na stronę.',
    hash: 'Zakup potwierdzony. Możesz wrócić na stronę.',
    tx: 'Wysłano. Transakcja trafi do jednego z najbliższych bloków.',
    zurListe: 'Do moich wymian',
  },

  fehler: {
    FORMAT: 'To nie jest zlecenie z otc.yskar.app.',
    VERSION: 'To zlecenie wymaga nowszej wersji aplikacji. Wczytaj Mini App ponownie.',
    ART: 'Aplikacja nie zna tego zlecenia.',
    DATEN: 'Zlecenie jest uszkodzone lub niekompletne. Nic nie zostało podpisane.',
    RUECKRUF: 'Zlecenie nie ma prawidłowego adresu zwrotnego. Nic nie zostało podpisane.',
    RUECKRUF_HOST: 'Zlecenie chce wysłać odpowiedź na inną stronę niż otc.yskar.app. Nic nie zostało podpisane.',
    ADRESSE_FREMD: 'To zlecenie jest dla innego adresu niż Twój.',
    NICHT_BETEILIGT: 'Twój adres nie uczestniczy w tej wymianie.',
    SKRIPT: 'Adres blokady nie pasuje do części zlecenia. Nic nie zostało podpisane.',
    FRISTEN: 'Terminy w zleceniu się nie zgadzają.',
    ABGELAUFEN: 'To zlecenie wygasło. Pobierz nowe na stronie.',
    ZU_LANGE: 'To zlecenie jest ważne dłużej niż 15 minut. Nie zostanie podpisane.',
    BETRAG: 'Kwota różni się od tej, którą potwierdziłeś przy zakupie.',
    GEHEIMNIS: 'Ta wymiana nie należy do tych dwunastu słów.',
    ZU_KNAPP: 'Na blokadę jest za późno: kupujący nie miałby już czasu na odbiór.',
    ZU_LANG: 'Twoje YSR byłyby zablokowane zbyt długo. Pobierz nowe zlecenie na stronie.',
    UNBESTAETIGT: 'Blokada nie ma jeszcze wystarczającej liczby potwierdzeń. Spróbuj ponownie za kilka minut.',
    GUTHABEN: 'Na adresie blokady jest za mało.',
    WARTEND: 'Na tę blokadę czeka już transakcja. Poczekaj, aż trafi do bloku.',
    ZU_SPAET: 'Na odbiór jest za późno. Po upływie terminów każda strona odzyskuje swoje środki.',
    ZU_FRUEH: 'Odzyskanie jest możliwe dopiero po upływie terminu.',
  },
  netz: {
    seite: 'otc.yskar.app jest teraz niedostępna. Spróbuj ponownie za chwilę.',
    abgelaufen: 'Ten link wygasł. Otwórz zlecenie ponownie na stronie.',
    knoten: 'Węzeł teraz nie odpowiada. Spróbuj ponownie za chwilę.',
    fassung: 'Sieć nie przyjmuje teraz wydatków z blokad. Spróbuj ponownie za chwilę.',
    abgelehnt: (grund: string) => `Węzeł odrzucił transakcję (${grund}). Nic nie zostało wydane.`,
    rueckruf: (text: string) => `Strona nie potwierdziła: ${text}`,
  },
  anmeldung: {
    domain: 'Aplikacja podpisuje logowania tylko dla yskar.app.',
    adresse: 'To logowanie jest dla innego adresu niż Twój.',
    abgelaufen: 'To logowanie wygasło. Wczytaj stronę ponownie.',
    zu_lange: 'To logowanie jest ważne dłużej niż 15 minut. Nie zostanie podpisane.',
    sonst: 'Ten kod logowania jest uszkodzony. Nic nie zostało podpisane.',
  },
};

export default pl;
