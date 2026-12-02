/**
 * Texte des OTC-Bereichs (Tausch auf otc.yskar.app, Entwurf vom 29.11.2026).
 * Jede Sprache hat dieselben Schluessel; de.ts gibt die Form vor.
 */
const otc = {
  titel: 'OTC-Handel',
  einstiegText: 'YSR gegen BTC oder LTC tauschen, ohne Treuhänder.',

  liste: {
    intro: 'Angebote gibt es auf otc.yskar.app. Dort öffnest du einen Auftrag mit „In der Mini App öffnen" oder scannst seinen Code hier.',
    introApp: "Angebote gibt es auf otc.yskar.app. Jeder Auftrag dort zeigt einen QR-Code, den du hier mit „Code scannen“ liest.",
    seite: 'otc.yskar.app öffnen',
    scannen: 'Code scannen',
    einfuegen: "Code einfügen",
    einfuegenText: "Auf otc.yskar.app „Code kopieren“ tippen und den Code hier einfügen.",
    ausZwischenablage: "Aus der Zwischenablage",
    weiter: "Weiter",
    einfuegenHand: "Kein Zugriff auf die Zwischenablage. Lange auf das Feld tippen und „Einfügen“ wählen.",
    offen: 'Offene Tausche auf diesem Gerät',
    leer: 'Noch kein offener Tausch auf diesem Gerät.',
    kauf: 'Kauf',
    verkauf: 'Verkauf',
    stand: {
      gemerkt: 'bestätigt',
      gesperrt: 'gesperrt',
      eingeloest: 'eingelöst',
      zurueck: 'zurückgeholt',
    },
    einloesen: 'Einlösen',
    zurueckholen: 'Zurückholen',
    hinweis: 'Gespeichert ist hier nur, was ohnehin in der Kette steht. Das Geheimnis jedes Tauschs leitet die App jedes Mal neu aus deinen zwölf Wörtern ab.',
  },

  laden: 'Auftrag wird geladen …',
  erneut: 'Erneut versuchen',
  pruefen: 'Wird geprüft …',

  art: {
    login: 'Anmelden',
    hash: 'Kauf bestätigen',
    sperren: 'YSR sperren',
    einloesen: 'YSR einlösen',
    zurueck: 'YSR zurückholen',
  },

  login: {
    text: (domain: string) => `Anmeldung bei ${domain}. Die Seite erfährt deine Adresse, sonst nichts. Es wird nichts bezahlt.`,
    seite: 'Seite',
    gueltig: 'Gültig bis',
  },
  hash: {
    text: 'Du bestätigst diesen Kauf. Dafür leitet die App aus deinen zwölf Wörtern einen Fingerabdruck ab und schickt nur ihn an otc.yskar.app. Das Geheimnis selbst bleibt hier.',
    bekommst: 'Du bekommst',
    zahlst: 'Du zahlst',
    gueltig: 'Gültig bis',
  },
  sperren: {
    text: 'Du sperrst YSR für diesen Tausch. Die Sperradresse hat die App selbst aus den Teilen des Auftrags nachgerechnet.',
    betrag: 'Du sperrst',
    gegen: 'Du bekommst',
    zurueckAb: (block: number) => `Kommt der Tausch nicht zustande, holst du die YSR ab Block ${block} zurück.`,
    weiter: 'Weiter zum Sperren',
    titelSenden: 'YSR sperren',
    textSenden: 'Adresse und Betrag stammen aus dem geprüften Auftrag und lassen sich nicht ändern.',
  },
  einloesen: {
    text: 'Die YSR des Verkäufers liegen gesperrt bereit. Mit dem Einlösen holst du sie auf deine Adresse.',
    erhaeltst: 'Du erhältst',
    gebuehr: 'Netzgebühr',
    bestaetigt: 'Bestätigungen',
    bis: 'Spätestens bis Block',
    bald: 'Löse so früh wie möglich ein. Den genauen sicheren Zeitpunkt zeigt otc.yskar.app.',
  },
  zurueck: {
    text: 'Die Frist ist abgelaufen. Du holst deine gesperrten YSR zurück auf deine Adresse.',
    erhaeltst: 'Du erhältst',
  },

  pin: 'PIN zum Unterschreiben',
  jetzt: 'Unterschreiben',
  signiert: 'Wird unterschrieben …',

  fertig: {
    titel: 'Erledigt',
    login: 'Angemeldet. Du kannst zur Seite zurück.',
    hash: 'Kauf bestätigt. Du kannst zur Seite zurück.',
    tx: 'Eingereicht. Die Transaktion kommt mit einem der nächsten Blöcke.',
    zurListe: 'Zu meinen Tauschen',
  },

  fehler: {
    FORMAT: 'Das ist kein Auftrag von otc.yskar.app.',
    VERSION: 'Dieser Auftrag braucht eine neuere Fassung der App. Lade die Mini App neu.',
    ART: 'Diesen Auftrag kennt die App nicht.',
    DATEN: 'Der Auftrag ist beschädigt oder unvollständig. Es wurde nichts unterschrieben.',
    RUECKRUF: 'Der Auftrag hat keine gültige Rücksendeadresse. Es wurde nichts unterschrieben.',
    RUECKRUF_HOST: 'Der Auftrag will die Antwort an eine andere Seite als otc.yskar.app schicken. Es wurde nichts unterschrieben.',
    ADRESSE_FREMD: 'Dieser Auftrag ist für eine andere Adresse als deine.',
    NICHT_BETEILIGT: 'Deine Adresse ist an diesem Tausch nicht beteiligt.',
    SKRIPT: 'Die Sperradresse passt nicht zu den Teilen des Auftrags. Es wurde nichts unterschrieben.',
    FRISTEN: 'Die Fristen im Auftrag stimmen nicht.',
    ABGELAUFEN: 'Dieser Auftrag ist abgelaufen. Hol dir auf der Seite einen neuen.',
    ZU_LANGE: 'Dieser Auftrag gilt länger als 15 Minuten. Er wird nicht unterschrieben.',
    BETRAG: 'Der Betrag weicht von dem ab, den du beim Kauf bestätigt hast.',
    GEHEIMNIS: 'Dieser Tausch gehört nicht zu diesen zwölf Wörtern.',
    ZU_KNAPP: 'Zum Sperren ist es zu spät: Der Käufer hätte keine Zeit mehr zum Einlösen.',
    ZU_LANG: 'Deine YSR wären zu lange gebunden. Hol dir auf der Seite einen neuen Auftrag.',
    UNBESTAETIGT: 'Die Sperre hat noch nicht genug Bestätigungen. Versuch es in ein paar Minuten noch einmal.',
    GUTHABEN: 'Auf der Sperradresse liegt zu wenig.',
    WARTEND: 'Für diese Sperre wartet schon eine Transaktion. Warte, bis sie im Block ist.',
    ZU_SPAET: 'Zum Einlösen ist es zu spät. Nach den Fristen holt jede Seite ihr Geld zurück.',
    ZU_FRUEH: 'Zurückholen geht erst nach Ablauf der Frist.',
  },
  netz: {
    seite: 'otc.yskar.app ist gerade nicht erreichbar. Versuch es gleich noch einmal.',
    abgelaufen: 'Dieser Link ist abgelaufen. Öffne den Auftrag auf der Seite neu.',
    knoten: 'Der Knoten antwortet gerade nicht. Versuch es gleich noch einmal.',
    fassung: 'Das Netz nimmt gerade keine Ausgaben aus Sperren an. Versuch es gleich noch einmal.',
    abgelehnt: (grund: string) => `Der Knoten hat die Transaktion abgelehnt (${grund}). Es wurde nichts ausgegeben.`,
    rueckruf: (text: string) => `Die Seite hat nicht bestätigt: ${text}`,
  },
  anmeldung: {
    domain: 'Anmeldungen unterschreibt die App nur für yskar.app.',
    adresse: 'Diese Anmeldung ist für eine andere Adresse als deine.',
    abgelaufen: 'Diese Anmeldung ist abgelaufen. Lade die Seite neu.',
    zu_lange: 'Diese Anmeldung gilt länger als 15 Minuten. Sie wird nicht unterschrieben.',
    sonst: 'Dieser Anmelde-Code ist beschädigt. Es wurde nichts unterschrieben.',
  },
};

export default otc;
