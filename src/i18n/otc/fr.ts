import type otc from './de';

const fr: typeof otc = {
  titel: 'Échange OTC',
  einstiegText: 'Échanger des YSR contre du BTC ou du LTC, sans intermédiaire.',

  liste: {
    intro: 'Les offres se trouvent sur otc.yskar.app. Ouvre une commande là-bas avec « Ouvrir dans la Mini App » ou scanne son code ici.',
    introApp: "Les offres se trouvent sur otc.yskar.app. Chaque commande y affiche un code QR que tu lis ici avec « Scanner le code ».",
    seite: 'Ouvrir otc.yskar.app',
    scannen: 'Scanner le code',
    einfuegen: "Coller le code",
    einfuegenText: "Appuie sur « Copier le code » sur otc.yskar.app et colle le code ici.",
    ausZwischenablage: "Depuis le presse-papiers",
    weiter: "Continuer",
    einfuegenHand: "Pas d’accès au presse-papiers. Appuie longuement sur le champ et choisis « Coller ».",
    offen: 'Échanges en cours sur cet appareil',
    leer: 'Aucun échange en cours sur cet appareil pour l’instant.',
    kauf: 'Achat',
    verkauf: 'Vente',
    stand: { gemerkt: 'confirmé', gesperrt: 'bloqué', eingeloest: 'encaissé', zurueck: 'récupéré' },
    einloesen: 'Encaisser',
    zurueckholen: 'Récupérer',
    hinweis: 'Seul ce qui figure déjà dans la chaîne est enregistré ici. L’app dérive à chaque fois le secret de chaque échange de tes douze mots.',
  },

  laden: 'Chargement de la commande …',
  erneut: 'Réessayer',
  pruefen: 'Vérification …',

  art: { login: 'Se connecter', hash: 'Confirmer l’achat', sperren: 'Bloquer des YSR', einloesen: 'Encaisser les YSR', zurueck: 'Récupérer les YSR' },

  login: {
    text: (domain: string) => `Connexion à ${domain}. Le site apprend ton adresse et rien d’autre. Rien n’est payé.`,
    seite: 'Site',
    gueltig: 'Valable jusqu’à',
  },
  hash: {
    text: 'Tu confirmes cet achat. Pour cela, l’app dérive de tes douze mots une empreinte et n’envoie que cette empreinte à otc.yskar.app. Le secret reste ici.',
    bekommst: 'Tu reçois',
    zahlst: 'Tu paies',
    gueltig: 'Valable jusqu’à',
  },
  sperren: {
    text: 'Tu bloques des YSR pour cet échange. L’app a recalculé elle-même l’adresse de blocage à partir des éléments de la commande.',
    betrag: 'Tu bloques',
    gegen: 'Tu reçois',
    zurueckAb: (block: number) => `Si l’échange n’aboutit pas, tu récupères les YSR à partir du bloc ${block}.`,
    weiter: 'Continuer vers le blocage',
    titelSenden: 'Bloquer des YSR',
    textSenden: 'L’adresse et le montant proviennent de la commande vérifiée et ne peuvent pas être modifiés.',
  },
  einloesen: {
    text: 'Les YSR du vendeur sont bloqués et prêts. En les encaissant, tu les transfères vers ton adresse.',
    erhaeltst: 'Tu reçois',
    gebuehr: 'Frais de réseau',
    bestaetigt: 'Confirmations',
    bis: 'Au plus tard jusqu’au bloc',
    bald: 'Encaisse le plus tôt possible. otc.yskar.app indique le moment sûr exact.',
  },
  zurueck: {
    text: 'Le délai est écoulé. Tu récupères tes YSR bloqués sur ton adresse.',
    erhaeltst: 'Tu reçois',
  },

  pin: 'PIN pour signer',
  jetzt: 'Signer',
  signiert: 'Signature …',

  fertig: {
    titel: 'Terminé',
    login: 'Connecté. Tu peux retourner sur le site.',
    hash: 'Achat confirmé. Tu peux retourner sur le site.',
    tx: 'Envoyé. La transaction arrive dans l’un des prochains blocs.',
    zurListe: 'Vers mes échanges',
  },

  fehler: {
    FORMAT: 'Ce n’est pas une commande de otc.yskar.app.',
    VERSION: 'Cette commande nécessite une version plus récente de l’app. Recharge la Mini App.',
    ART: 'L’app ne connaît pas cette commande.',
    DATEN: 'La commande est endommagée ou incomplète. Rien n’a été signé.',
    RUECKRUF: 'La commande n’a pas d’adresse de retour valide. Rien n’a été signé.',
    RUECKRUF_HOST: 'La commande veut envoyer la réponse à un autre site que otc.yskar.app. Rien n’a été signé.',
    ADRESSE_FREMD: 'Cette commande est destinée à une autre adresse que la tienne.',
    NICHT_BETEILIGT: 'Ton adresse ne participe pas à cet échange.',
    SKRIPT: 'L’adresse de blocage ne correspond pas aux éléments de la commande. Rien n’a été signé.',
    FRISTEN: 'Les délais de la commande ne sont pas corrects.',
    ABGELAUFEN: 'Cette commande a expiré. Demandes-en une nouvelle sur le site.',
    ZU_LANGE: 'Cette commande est valable plus de 15 minutes. Elle n’est pas signée.',
    BETRAG: 'Le montant diffère de celui que tu as confirmé lors de l’achat.',
    GEHEIMNIS: 'Cet échange n’appartient pas à ces douze mots.',
    ZU_KNAPP: 'Il est trop tard pour bloquer : l’acheteur n’aurait plus le temps d’encaisser.',
    ZU_LANG: 'Tes YSR resteraient bloqués trop longtemps. Demande une nouvelle commande sur le site.',
    UNBESTAETIGT: 'Le blocage n’a pas encore assez de confirmations. Réessaie dans quelques minutes.',
    GUTHABEN: 'Il y a trop peu sur l’adresse de blocage.',
    WARTEND: 'Une transaction attend déjà pour ce blocage. Attends qu’elle soit dans un bloc.',
    ZU_SPAET: 'Il est trop tard pour encaisser. Après les délais, chaque partie récupère son argent.',
    ZU_FRUEH: 'La récupération n’est possible qu’après l’expiration du délai.',
  },
  netz: {
    seite: 'otc.yskar.app n’est pas joignable pour le moment. Réessaie dans un instant.',
    abgelaufen: 'Ce lien a expiré. Rouvre la commande sur le site.',
    knoten: 'Le nœud ne répond pas pour le moment. Réessaie dans un instant.',
    fassung: 'Le réseau n’accepte pas de dépenses depuis des blocages pour le moment. Réessaie dans un instant.',
    abgelehnt: (grund: string) => `Le nœud a refusé la transaction (${grund}). Rien n’a été dépensé.`,
    rueckruf: (text: string) => `Le site n’a pas confirmé : ${text}`,
  },
  anmeldung: {
    domain: 'L’app ne signe des connexions que pour yskar.app.',
    adresse: 'Cette connexion est destinée à une autre adresse que la tienne.',
    abgelaufen: 'Cette connexion a expiré. Recharge le site.',
    zu_lange: 'Cette connexion est valable plus de 15 minutes. Elle n’est pas signée.',
    sonst: 'Ce code de connexion est endommagé. Rien n’a été signé.',
  },
};

export default fr;
