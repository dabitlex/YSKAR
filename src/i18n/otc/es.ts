import type otc from './de';

const es: typeof otc = {
  titel: 'Comercio OTC',
  einstiegText: 'Cambia YSR por BTC o LTC, sin intermediario.',

  liste: {
    intro: 'Las ofertas están en otc.yskar.app. Allí abres una orden con «Abrir en la Mini App» o escaneas aquí su código.',
    introApp: "Las ofertas están en otc.yskar.app. Cada orden muestra allí un código QR que lees aquí con «Escanear código».",
    seite: 'Abrir otc.yskar.app',
    scannen: 'Escanear código',
    einfuegen: "Pegar código",
    einfuegenText: "Pulsa «Copiar código» en otc.yskar.app y pega aquí el código.",
    ausZwischenablage: "Desde el portapapeles",
    weiter: "Continuar",
    einfuegenHand: "Sin acceso al portapapeles. Mantén pulsado el campo y elige «Pegar».",
    offen: 'Intercambios abiertos en este dispositivo',
    leer: 'Todavía no hay ningún intercambio abierto en este dispositivo.',
    kauf: 'Compra',
    verkauf: 'Venta',
    stand: { gemerkt: 'confirmado', gesperrt: 'bloqueado', eingeloest: 'cobrado', zurueck: 'recuperado' },
    einloesen: 'Cobrar',
    zurueckholen: 'Recuperar',
    hinweis: 'Aquí solo se guarda lo que ya está en la cadena. La app deriva el secreto de cada intercambio de tus doce palabras cada vez.',
  },

  laden: 'Cargando la orden …',
  erneut: 'Reintentar',
  pruefen: 'Comprobando …',

  art: { login: 'Iniciar sesión', hash: 'Confirmar compra', sperren: 'Bloquear YSR', einloesen: 'Cobrar YSR', zurueck: 'Recuperar YSR' },

  login: {
    text: (domain: string) => `Inicio de sesión en ${domain}. El sitio conoce tu dirección y nada más. No se paga nada.`,
    seite: 'Sitio',
    gueltig: 'Válido hasta',
  },
  hash: {
    text: 'Confirmas esta compra. Para ello, la app deriva de tus doce palabras una huella y solo envía esa huella a otc.yskar.app. El secreto se queda aquí.',
    bekommst: 'Recibes',
    zahlst: 'Pagas',
    gueltig: 'Válido hasta',
  },
  sperren: {
    text: 'Bloqueas YSR para este intercambio. La app ha calculado ella misma la dirección de bloqueo a partir de las partes de la orden.',
    betrag: 'Bloqueas',
    gegen: 'Recibes',
    zurueckAb: (block: number) => `Si el intercambio no se completa, recuperas los YSR a partir del bloque ${block}.`,
    weiter: 'Continuar al bloqueo',
    titelSenden: 'Bloquear YSR',
    textSenden: 'La dirección y el importe proceden de la orden comprobada y no se pueden cambiar.',
  },
  einloesen: {
    text: 'Los YSR del vendedor están bloqueados y listos. Al cobrarlos pasan a tu dirección.',
    erhaeltst: 'Recibes',
    gebuehr: 'Comisión de red',
    bestaetigt: 'Confirmaciones',
    bis: 'Como muy tarde hasta el bloque',
    bald: 'Cobra lo antes posible. otc.yskar.app muestra el momento seguro exacto.',
  },
  zurueck: {
    text: 'El plazo ha vencido. Recuperas tus YSR bloqueados en tu dirección.',
    erhaeltst: 'Recibes',
  },

  pin: 'PIN para firmar',
  jetzt: 'Firmar',
  signiert: 'Firmando …',

  fertig: {
    titel: 'Listo',
    login: 'Sesión iniciada. Puedes volver al sitio.',
    hash: 'Compra confirmada. Puedes volver al sitio.',
    tx: 'Enviado. La transacción entra en uno de los próximos bloques.',
    zurListe: 'A mis intercambios',
  },

  fehler: {
    FORMAT: 'Esto no es una orden de otc.yskar.app.',
    VERSION: 'Esta orden necesita una versión más reciente de la app. Vuelve a cargar la Mini App.',
    ART: 'La app no conoce esta orden.',
    DATEN: 'La orden está dañada o incompleta. No se firmó nada.',
    RUECKRUF: 'La orden no tiene una dirección de respuesta válida. No se firmó nada.',
    RUECKRUF_HOST: 'La orden quiere enviar la respuesta a un sitio distinto de otc.yskar.app. No se firmó nada.',
    ADRESSE_FREMD: 'Esta orden es para una dirección distinta de la tuya.',
    NICHT_BETEILIGT: 'Tu dirección no participa en este intercambio.',
    SKRIPT: 'La dirección de bloqueo no coincide con las partes de la orden. No se firmó nada.',
    FRISTEN: 'Los plazos de la orden no son correctos.',
    ABGELAUFEN: 'Esta orden ha caducado. Pide una nueva en el sitio.',
    ZU_LANGE: 'Esta orden es válida más de 15 minutos. No se firma.',
    BETRAG: 'El importe no coincide con el que confirmaste al comprar.',
    GEHEIMNIS: 'Este intercambio no pertenece a estas doce palabras.',
    ZU_KNAPP: 'Es demasiado tarde para bloquear: el comprador ya no tendría tiempo de cobrar.',
    ZU_LANG: 'Tus YSR quedarían bloqueados demasiado tiempo. Pide una nueva orden en el sitio.',
    UNBESTAETIGT: 'El bloqueo aún no tiene suficientes confirmaciones. Inténtalo de nuevo en unos minutos.',
    GUTHABEN: 'En la dirección de bloqueo hay demasiado poco.',
    WARTEND: 'Ya hay una transacción en espera para este bloqueo. Espera a que entre en un bloque.',
    ZU_SPAET: 'Es demasiado tarde para cobrar. Tras los plazos, cada parte recupera su dinero.',
    ZU_FRUEH: 'Solo se puede recuperar cuando haya vencido el plazo.',
  },
  netz: {
    seite: 'otc.yskar.app no está disponible ahora mismo. Inténtalo de nuevo en un momento.',
    abgelaufen: 'Este enlace ha caducado. Vuelve a abrir la orden en el sitio.',
    knoten: 'El nodo no responde ahora mismo. Inténtalo de nuevo en un momento.',
    fassung: 'La red no acepta ahora mismo gastos desde bloqueos. Inténtalo de nuevo en un momento.',
    abgelehnt: (grund: string) => `El nodo rechazó la transacción (${grund}). No se gastó nada.`,
    rueckruf: (text: string) => `El sitio no lo confirmó: ${text}`,
  },
  anmeldung: {
    domain: 'La app solo firma inicios de sesión para yskar.app.',
    adresse: 'Este inicio de sesión es para una dirección distinta de la tuya.',
    abgelaufen: 'Este inicio de sesión ha caducado. Vuelve a cargar el sitio.',
    zu_lange: 'Este inicio de sesión es válido más de 15 minutos. No se firma.',
    sonst: 'Este código de inicio de sesión está dañado. No se firmó nada.',
  },
};

export default es;
