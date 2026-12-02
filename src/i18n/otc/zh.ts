import type otc from './de';

const zh: typeof otc = {
  titel: 'OTC 交易',
  einstiegText: '用 YSR 兑换 BTC 或 LTC，无需中间人。',

  liste: {
    intro: '报价在 otc.yskar.app 上。在那里用“在小程序中打开”打开订单，或在这里扫描它的二维码。',
    introApp: "报价在 otc.yskar.app 上。那里的每个订单都会显示一个二维码，你在这里用“扫描二维码”读取它。",
    seite: '打开 otc.yskar.app',
    scannen: '扫描二维码',
    einfuegen: "粘贴代码",
    einfuegenText: "在 otc.yskar.app 上点“复制代码”，然后把代码粘贴到这里。",
    ausZwischenablage: "从剪贴板",
    weiter: "继续",
    einfuegenHand: "无法访问剪贴板。长按输入框，然后选择“粘贴”。",
    offen: '此设备上未完成的交易',
    leer: '此设备上还没有未完成的交易。',
    kauf: '买入',
    verkauf: '卖出',
    stand: { gemerkt: '已确认', gesperrt: '已锁定', eingeloest: '已领取', zurueck: '已取回' },
    einloesen: '领取',
    zurueckholen: '取回',
    hinweis: '这里只保存链上本来就有的内容。每笔交易的秘密，应用每次都会从你的十二个单词重新推导。',
  },

  laden: '正在加载订单 …',
  erneut: '重试',
  pruefen: '正在检查 …',

  art: { login: '登录', hash: '确认购买', sperren: '锁定 YSR', einloesen: '领取 YSR', zurueck: '取回 YSR' },

  login: {
    text: (domain: string) => `登录 ${domain}。该网站只会知道你的地址，不会知道其他信息。不会产生任何付款。`,
    seite: '网站',
    gueltig: '有效期至',
  },
  hash: {
    text: '你正在确认这笔购买。为此，应用会从你的十二个单词推导出一个指纹，并只把这个指纹发送到 otc.yskar.app。秘密本身留在这里。',
    bekommst: '你将获得',
    zahlst: '你需支付',
    gueltig: '有效期至',
  },
  sperren: {
    text: '你正在为这笔交易锁定 YSR。锁定地址由应用根据订单的各个部分自行重新计算。',
    betrag: '你锁定',
    gegen: '你将获得',
    zurueckAb: (block: number) => `如果交易未能完成，你可以从区块 ${block} 起取回 YSR。`,
    weiter: '继续锁定',
    titelSenden: '锁定 YSR',
    textSenden: '地址和金额来自已检查的订单，无法更改。',
  },
  einloesen: {
    text: '卖方的 YSR 已锁定并准备就绪。领取后，它们会转到你的地址。',
    erhaeltst: '你将收到',
    gebuehr: '网络手续费',
    bestaetigt: '确认数',
    bis: '最迟至区块',
    bald: '请尽早领取。确切的安全时间请看 otc.yskar.app。',
  },
  zurueck: {
    text: '期限已过。你把锁定的 YSR 取回到自己的地址。',
    erhaeltst: '你将收到',
  },

  pin: '用于签名的 PIN',
  jetzt: '签名',
  signiert: '正在签名 …',

  fertig: {
    titel: '完成',
    login: '已登录。你可以返回网站。',
    hash: '购买已确认。你可以返回网站。',
    tx: '已提交。交易会进入接下来的某个区块。',
    zurListe: '前往我的交易',
  },

  fehler: {
    FORMAT: '这不是来自 otc.yskar.app 的订单。',
    VERSION: '此订单需要更新版本的应用。请重新加载小程序。',
    ART: '应用不认识此订单。',
    DATEN: '订单已损坏或不完整。未签署任何内容。',
    RUECKRUF: '订单没有有效的回传地址。未签署任何内容。',
    RUECKRUF_HOST: '订单想把回复发送到 otc.yskar.app 以外的网站。未签署任何内容。',
    ADRESSE_FREMD: '此订单属于其他地址，不是你的地址。',
    NICHT_BETEILIGT: '你的地址不参与这笔交易。',
    SKRIPT: '锁定地址与订单的各个部分不符。未签署任何内容。',
    FRISTEN: '订单中的期限不正确。',
    ABGELAUFEN: '此订单已过期。请在网站上获取新订单。',
    ZU_LANGE: '此订单的有效期超过 15 分钟。不会签名。',
    BETRAG: '金额与你购买时确认的金额不同。',
    GEHEIMNIS: '这笔交易不属于这十二个单词。',
    ZU_KNAPP: '现在锁定太晚了：买方将没有时间领取。',
    ZU_LANG: '你的 YSR 将被锁定太久。请在网站上获取新订单。',
    UNBESTAETIGT: '锁定的确认数还不够。请几分钟后再试。',
    GUTHABEN: '锁定地址上的余额太少。',
    WARTEND: '此锁定已有一笔交易在等待。请等它进入区块。',
    ZU_SPAET: '现在领取太晚了。期限过后，双方各自取回自己的资金。',
    ZU_FRUEH: '只有在期限过后才能取回。',
  },
  netz: {
    seite: '目前无法访问 otc.yskar.app。请稍后再试。',
    abgelaufen: '此链接已过期。请在网站上重新打开订单。',
    knoten: '节点目前没有响应。请稍后再试。',
    fassung: '网络目前不接受从锁定中支出。请稍后再试。',
    abgelehnt: (grund: string) => `节点拒绝了这笔交易（${grund}）。没有花费任何资金。`,
    rueckruf: (text: string) => `网站未确认：${text}`,
  },
  anmeldung: {
    domain: '应用只为 yskar.app 签署登录。',
    adresse: '此登录属于其他地址，不是你的地址。',
    abgelaufen: '此登录已过期。请重新加载网站。',
    zu_lange: '此登录的有效期超过 15 分钟。不会签名。',
    sonst: '此登录码已损坏。未签署任何内容。',
  },
};

export default zh;
