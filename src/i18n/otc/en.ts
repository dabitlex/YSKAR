import type otc from './de';

const en: typeof otc = {
  titel: 'OTC trading',
  einstiegText: 'Swap YSR for BTC or LTC, without an escrow agent.',

  liste: {
    intro: 'Offers are on otc.yskar.app. Open an order there with “Open in the Mini App” or scan its code here.',
    introApp: "Offers are on otc.yskar.app. Every order there shows a QR code that you read here with “Scan code”.",
    seite: 'Open otc.yskar.app',
    scannen: 'Scan code',
    einfuegen: "Paste code",
    einfuegenText: "Tap “Copy code” on otc.yskar.app and paste the code here.",
    ausZwischenablage: "From clipboard",
    weiter: "Continue",
    einfuegenHand: "No access to the clipboard. Long-press the field and choose “Paste”.",
    offen: 'Open swaps on this device',
    leer: 'No open swap on this device yet.',
    kauf: 'Buy',
    verkauf: 'Sell',
    stand: {
      gemerkt: 'confirmed',
      gesperrt: 'locked',
      eingeloest: 'claimed',
      zurueck: 'refunded',
    },
    einloesen: 'Claim',
    zurueckholen: 'Refund',
    hinweis: 'Only what is on the chain anyway is stored here. The app derives the secret of each swap from your twelve words every time.',
  },

  laden: 'Loading the order …',
  erneut: 'Try again',
  pruefen: 'Checking …',

  art: {
    login: 'Sign in',
    hash: 'Confirm purchase',
    sperren: 'Lock YSR',
    einloesen: 'Claim YSR',
    zurueck: 'Refund YSR',
  },

  login: {
    text: (domain: string) => `Sign in to ${domain}. The site learns your address and nothing else. Nothing is paid.`,
    seite: 'Site',
    gueltig: 'Valid until',
  },
  hash: {
    text: 'You confirm this purchase. The app derives a fingerprint from your twelve words and sends only that to otc.yskar.app. The secret itself stays here.',
    bekommst: 'You get',
    zahlst: 'You pay',
    gueltig: 'Valid until',
  },
  sperren: {
    text: 'You lock YSR for this swap. The app worked out the lock address itself from the parts of the order.',
    betrag: 'You lock',
    gegen: 'You get',
    zurueckAb: (block: number) => `If the swap does not happen, you take the YSR back from block ${block}.`,
    weiter: 'Continue to lock',
    titelSenden: 'Lock YSR',
    textSenden: 'Address and amount come from the checked order and cannot be changed.',
  },
  einloesen: {
    text: 'The seller’s YSR are locked and ready. Claiming moves them to your address.',
    erhaeltst: 'You receive',
    gebuehr: 'Network fee',
    bestaetigt: 'Confirmations',
    bis: 'At the latest by block',
    bald: 'Claim as early as you can. otc.yskar.app shows the exact safe point in time.',
  },
  zurueck: {
    text: 'The deadline has passed. You take your locked YSR back to your address.',
    erhaeltst: 'You receive',
  },

  pin: 'PIN to sign',
  jetzt: 'Sign',
  signiert: 'Signing …',

  fertig: {
    titel: 'Done',
    login: 'Signed in. You can go back to the site.',
    hash: 'Purchase confirmed. You can go back to the site.',
    tx: 'Submitted. The transaction goes into one of the next blocks.',
    zurListe: 'To my swaps',
  },

  fehler: {
    FORMAT: 'This is not an order from otc.yskar.app.',
    VERSION: 'This order needs a newer version of the app. Reload the Mini App.',
    ART: 'The app does not know this order.',
    DATEN: 'The order is damaged or incomplete. Nothing was signed.',
    RUECKRUF: 'The order has no valid return address. Nothing was signed.',
    RUECKRUF_HOST: 'The order wants to send the answer to a site other than otc.yskar.app. Nothing was signed.',
    ADRESSE_FREMD: 'This order is for an address other than yours.',
    NICHT_BETEILIGT: 'Your address is not part of this swap.',
    SKRIPT: 'The lock address does not match the parts of the order. Nothing was signed.',
    FRISTEN: 'The deadlines in the order are not right.',
    ABGELAUFEN: 'This order has expired. Get a new one on the site.',
    ZU_LANGE: 'This order is valid for more than 15 minutes. It is not signed.',
    BETRAG: 'The amount differs from the one you confirmed when buying.',
    GEHEIMNIS: 'This swap does not belong to these twelve words.',
    ZU_KNAPP: 'It is too late to lock: the buyer would have no time left to claim.',
    ZU_LANG: 'Your YSR would be locked for too long. Get a new order on the site.',
    UNBESTAETIGT: 'The lock does not have enough confirmations yet. Try again in a few minutes.',
    GUTHABEN: 'There is too little on the lock address.',
    WARTEND: 'A transaction for this lock is already waiting. Wait until it is in a block.',
    ZU_SPAET: 'It is too late to claim. After the deadlines, each side takes its money back.',
    ZU_FRUEH: 'A refund is only possible after the deadline.',
  },
  netz: {
    seite: 'otc.yskar.app cannot be reached right now. Try again in a moment.',
    abgelaufen: 'This link has expired. Open the order again on the site.',
    knoten: 'The node is not answering right now. Try again in a moment.',
    fassung: 'The network is not accepting spends from locks right now. Try again in a moment.',
    abgelehnt: (grund: string) => `The node rejected the transaction (${grund}). Nothing was spent.`,
    rueckruf: (text: string) => `The site did not confirm: ${text}`,
  },
  anmeldung: {
    domain: 'The app only signs sign-ins for yskar.app.',
    adresse: 'This sign-in is for an address other than yours.',
    abgelaufen: 'This sign-in has expired. Reload the site.',
    zu_lange: 'This sign-in is valid for more than 15 minutes. It is not signed.',
    sonst: 'This sign-in code is damaged. Nothing was signed.',
  },
};

export default en;
