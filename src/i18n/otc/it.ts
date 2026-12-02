import type otc from './de';

const it: typeof otc = {
  titel: 'Scambio OTC',
  einstiegText: 'Scambia YSR con BTC o LTC, senza intermediari.',

  liste: {
    intro: 'Le offerte sono su otc.yskar.app. Lì apri un ordine con «Apri nella Mini App» oppure qui scansioni il suo codice.',
    introApp: "Le offerte sono su otc.yskar.app. Ogni ordine lì mostra un codice QR che leggi qui con «Scansiona codice».",
    seite: 'Apri otc.yskar.app',
    scannen: 'Scansiona codice',
    einfuegen: "Incolla codice",
    einfuegenText: "Tocca «Copia codice» su otc.yskar.app e incolla qui il codice.",
    ausZwischenablage: "Dagli appunti",
    weiter: "Continua",
    einfuegenHand: "Nessun accesso agli appunti. Tieni premuto il campo e scegli «Incolla».",
    offen: 'Scambi aperti su questo dispositivo',
    leer: 'Ancora nessuno scambio aperto su questo dispositivo.',
    kauf: 'Acquisto',
    verkauf: 'Vendita',
    stand: { gemerkt: 'confermato', gesperrt: 'bloccato', eingeloest: 'incassato', zurueck: 'recuperato' },
    einloesen: 'Incassa',
    zurueckholen: 'Recupera',
    hinweis: 'Qui è salvato solo ciò che è già nella catena. L’app ricava ogni volta il segreto di ogni scambio dalle tue dodici parole.',
  },

  laden: 'Caricamento dell’ordine …',
  erneut: 'Riprova',
  pruefen: 'Verifica in corso …',

  art: { login: 'Accedi', hash: 'Conferma acquisto', sperren: 'Blocca YSR', einloesen: 'Incassa YSR', zurueck: 'Recupera YSR' },

  login: {
    text: (domain: string) => `Accesso a ${domain}. Il sito conosce il tuo indirizzo e nient’altro. Non si paga nulla.`,
    seite: 'Sito',
    gueltig: 'Valido fino a',
  },
  hash: {
    text: 'Confermi questo acquisto. Per farlo l’app ricava dalle tue dodici parole un’impronta e invia solo quella a otc.yskar.app. Il segreto resta qui.',
    bekommst: 'Ricevi',
    zahlst: 'Paghi',
    gueltig: 'Valido fino a',
  },
  sperren: {
    text: 'Blocchi YSR per questo scambio. L’app ha ricalcolato da sola l’indirizzo di blocco dalle parti dell’ordine.',
    betrag: 'Blocchi',
    gegen: 'Ricevi',
    zurueckAb: (block: number) => `Se lo scambio non va a buon fine, recuperi gli YSR dal blocco ${block}.`,
    weiter: 'Continua al blocco',
    titelSenden: 'Blocca YSR',
    textSenden: 'Indirizzo e importo provengono dall’ordine verificato e non si possono modificare.',
  },
  einloesen: {
    text: 'Gli YSR del venditore sono bloccati e pronti. Incassandoli li sposti sul tuo indirizzo.',
    erhaeltst: 'Ricevi',
    gebuehr: 'Commissione di rete',
    bestaetigt: 'Conferme',
    bis: 'Al più tardi entro il blocco',
    bald: 'Incassa il prima possibile. otc.yskar.app mostra il momento sicuro esatto.',
  },
  zurueck: {
    text: 'Il termine è scaduto. Recuperi i tuoi YSR bloccati sul tuo indirizzo.',
    erhaeltst: 'Ricevi',
  },

  pin: 'PIN per firmare',
  jetzt: 'Firma',
  signiert: 'Firma in corso …',

  fertig: {
    titel: 'Fatto',
    login: 'Accesso eseguito. Puoi tornare al sito.',
    hash: 'Acquisto confermato. Puoi tornare al sito.',
    tx: 'Inviato. La transazione entra in uno dei prossimi blocchi.',
    zurListe: 'Ai miei scambi',
  },

  fehler: {
    FORMAT: 'Questo non è un ordine di otc.yskar.app.',
    VERSION: 'Questo ordine richiede una versione più recente dell’app. Ricarica la Mini App.',
    ART: 'L’app non conosce questo ordine.',
    DATEN: 'L’ordine è danneggiato o incompleto. Non è stato firmato nulla.',
    RUECKRUF: 'L’ordine non ha un indirizzo di risposta valido. Non è stato firmato nulla.',
    RUECKRUF_HOST: 'L’ordine vuole inviare la risposta a un sito diverso da otc.yskar.app. Non è stato firmato nulla.',
    ADRESSE_FREMD: 'Questo ordine è per un indirizzo diverso dal tuo.',
    NICHT_BETEILIGT: 'Il tuo indirizzo non partecipa a questo scambio.',
    SKRIPT: 'L’indirizzo di blocco non corrisponde alle parti dell’ordine. Non è stato firmato nulla.',
    FRISTEN: 'I termini dell’ordine non sono corretti.',
    ABGELAUFEN: 'Questo ordine è scaduto. Chiedine uno nuovo sul sito.',
    ZU_LANGE: 'Questo ordine vale più di 15 minuti. Non viene firmato.',
    BETRAG: 'L’importo è diverso da quello che hai confermato all’acquisto.',
    GEHEIMNIS: 'Questo scambio non appartiene a queste dodici parole.',
    ZU_KNAPP: 'È troppo tardi per bloccare: l’acquirente non avrebbe più tempo per incassare.',
    ZU_LANG: 'I tuoi YSR resterebbero bloccati troppo a lungo. Chiedi un nuovo ordine sul sito.',
    UNBESTAETIGT: 'Il blocco non ha ancora abbastanza conferme. Riprova tra qualche minuto.',
    GUTHABEN: 'Sull’indirizzo di blocco c’è troppo poco.',
    WARTEND: 'Per questo blocco c’è già una transazione in attesa. Aspetta che entri in un blocco.',
    ZU_SPAET: 'È troppo tardi per incassare. Dopo i termini ogni parte recupera il proprio denaro.',
    ZU_FRUEH: 'Il recupero è possibile solo dopo la scadenza del termine.',
  },
  netz: {
    seite: 'otc.yskar.app non è raggiungibile al momento. Riprova tra poco.',
    abgelaufen: 'Questo link è scaduto. Riapri l’ordine sul sito.',
    knoten: 'Il nodo non risponde al momento. Riprova tra poco.',
    fassung: 'La rete al momento non accetta spese dai blocchi. Riprova tra poco.',
    abgelehnt: (grund: string) => `Il nodo ha rifiutato la transazione (${grund}). Non è stato speso nulla.`,
    rueckruf: (text: string) => `Il sito non ha confermato: ${text}`,
  },
  anmeldung: {
    domain: 'L’app firma accessi solo per yskar.app.',
    adresse: 'Questo accesso è per un indirizzo diverso dal tuo.',
    abgelaufen: 'Questo accesso è scaduto. Ricarica il sito.',
    zu_lange: 'Questo accesso vale più di 15 minuti. Non viene firmato.',
    sonst: 'Questo codice di accesso è danneggiato. Non è stato firmato nulla.',
  },
};

export default it;
