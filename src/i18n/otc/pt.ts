import type otc from './de';

const pt: typeof otc = {
  titel: 'Negociação OTC',
  einstiegText: 'Troca YSR por BTC ou LTC, sem intermediário.',

  liste: {
    intro: 'As ofertas estão em otc.yskar.app. Lá abres uma ordem com «Abrir na Mini App» ou lês aqui o seu código.',
    introApp: "As ofertas estão em otc.yskar.app. Cada ordem mostra lá um código QR que lês aqui com «Ler código».",
    seite: 'Abrir otc.yskar.app',
    scannen: 'Ler código',
    einfuegen: "Colar código",
    einfuegenText: "Toca em «Copiar código» em otc.yskar.app e cola o código aqui.",
    ausZwischenablage: "Da área de transferência",
    weiter: "Continuar",
    einfuegenHand: "Sem acesso à área de transferência. Mantém o campo premido e escolhe «Colar».",
    offen: 'Trocas abertas neste dispositivo',
    leer: 'Ainda não há nenhuma troca aberta neste dispositivo.',
    kauf: 'Compra',
    verkauf: 'Venda',
    stand: { gemerkt: 'confirmada', gesperrt: 'bloqueada', eingeloest: 'resgatada', zurueck: 'recuperada' },
    einloesen: 'Resgatar',
    zurueckholen: 'Recuperar',
    hinweis: 'Aqui só fica guardado o que já está na cadeia. A app deriva sempre de novo o segredo de cada troca das tuas doze palavras.',
  },

  laden: 'A carregar a ordem …',
  erneut: 'Tentar de novo',
  pruefen: 'A verificar …',

  art: { login: 'Iniciar sessão', hash: 'Confirmar compra', sperren: 'Bloquear YSR', einloesen: 'Resgatar YSR', zurueck: 'Recuperar YSR' },

  login: {
    text: (domain: string) => `Início de sessão em ${domain}. O site fica a conhecer o teu endereço e mais nada. Nada é pago.`,
    seite: 'Site',
    gueltig: 'Válido até',
  },
  hash: {
    text: 'Confirmas esta compra. Para isso, a app deriva das tuas doze palavras uma impressão e envia apenas essa impressão para otc.yskar.app. O segredo fica aqui.',
    bekommst: 'Recebes',
    zahlst: 'Pagas',
    gueltig: 'Válido até',
  },
  sperren: {
    text: 'Bloqueias YSR para esta troca. A app recalculou ela própria o endereço de bloqueio a partir das partes da ordem.',
    betrag: 'Bloqueias',
    gegen: 'Recebes',
    zurueckAb: (block: number) => `Se a troca não se concretizar, recuperas os YSR a partir do bloco ${block}.`,
    weiter: 'Continuar para o bloqueio',
    titelSenden: 'Bloquear YSR',
    textSenden: 'O endereço e o montante vêm da ordem verificada e não podem ser alterados.',
  },
  einloesen: {
    text: 'Os YSR do vendedor estão bloqueados e prontos. Ao resgatá-los, passam para o teu endereço.',
    erhaeltst: 'Recebes',
    gebuehr: 'Taxa de rede',
    bestaetigt: 'Confirmações',
    bis: 'O mais tardar até ao bloco',
    bald: 'Resgata o mais cedo possível. otc.yskar.app mostra o momento seguro exato.',
  },
  zurueck: {
    text: 'O prazo terminou. Recuperas os teus YSR bloqueados para o teu endereço.',
    erhaeltst: 'Recebes',
  },

  pin: 'PIN para assinar',
  jetzt: 'Assinar',
  signiert: 'A assinar …',

  fertig: {
    titel: 'Concluído',
    login: 'Sessão iniciada. Podes voltar ao site.',
    hash: 'Compra confirmada. Podes voltar ao site.',
    tx: 'Enviado. A transação entra num dos próximos blocos.',
    zurListe: 'Para as minhas trocas',
  },

  fehler: {
    FORMAT: 'Isto não é uma ordem de otc.yskar.app.',
    VERSION: 'Esta ordem precisa de uma versão mais recente da app. Volta a carregar a Mini App.',
    ART: 'A app não conhece esta ordem.',
    DATEN: 'A ordem está danificada ou incompleta. Nada foi assinado.',
    RUECKRUF: 'A ordem não tem um endereço de resposta válido. Nada foi assinado.',
    RUECKRUF_HOST: 'A ordem quer enviar a resposta para um site diferente de otc.yskar.app. Nada foi assinado.',
    ADRESSE_FREMD: 'Esta ordem é para um endereço diferente do teu.',
    NICHT_BETEILIGT: 'O teu endereço não participa nesta troca.',
    SKRIPT: 'O endereço de bloqueio não corresponde às partes da ordem. Nada foi assinado.',
    FRISTEN: 'Os prazos da ordem não estão corretos.',
    ABGELAUFEN: 'Esta ordem expirou. Pede uma nova no site.',
    ZU_LANGE: 'Esta ordem é válida durante mais de 15 minutos. Não é assinada.',
    BETRAG: 'O montante é diferente do que confirmaste na compra.',
    GEHEIMNIS: 'Esta troca não pertence a estas doze palavras.',
    ZU_KNAPP: 'É tarde demais para bloquear: o comprador já não teria tempo para resgatar.',
    ZU_LANG: 'Os teus YSR ficariam bloqueados demasiado tempo. Pede uma nova ordem no site.',
    UNBESTAETIGT: 'O bloqueio ainda não tem confirmações suficientes. Tenta de novo dentro de alguns minutos.',
    GUTHABEN: 'O endereço de bloqueio tem pouco saldo.',
    WARTEND: 'Já há uma transação à espera para este bloqueio. Espera até entrar num bloco.',
    ZU_SPAET: 'É tarde demais para resgatar. Depois dos prazos, cada parte recupera o seu dinheiro.',
    ZU_FRUEH: 'Só é possível recuperar depois de terminado o prazo.',
  },
  netz: {
    seite: 'otc.yskar.app não está acessível de momento. Tenta de novo daqui a pouco.',
    abgelaufen: 'Esta ligação expirou. Volta a abrir a ordem no site.',
    knoten: 'O nó não está a responder de momento. Tenta de novo daqui a pouco.',
    fassung: 'De momento a rede não aceita gastos a partir de bloqueios. Tenta de novo daqui a pouco.',
    abgelehnt: (grund: string) => `O nó recusou a transação (${grund}). Nada foi gasto.`,
    rueckruf: (text: string) => `O site não confirmou: ${text}`,
  },
  anmeldung: {
    domain: 'A app só assina inícios de sessão para yskar.app.',
    adresse: 'Este início de sessão é para um endereço diferente do teu.',
    abgelaufen: 'Este início de sessão expirou. Volta a carregar o site.',
    zu_lange: 'Este início de sessão é válido durante mais de 15 minutos. Não é assinado.',
    sonst: 'Este código de início de sessão está danificado. Nada foi assinado.',
  },
};

export default pt;
