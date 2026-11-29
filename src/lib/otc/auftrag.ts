/**
 * Auftraege von otc.yskar.app an die Mini App -- dieselben wie an die YSKAR
 * Wallet 3.1 (otc/Auftrag.kt), Byte fuer Byte gleich behandelt
 * (Entwurf „Mini App als zweite Tausch-Wallet", freigegeben 29.11.2026):
 *
 *   yskar:otc?v=1&auftrag=hash|sperren|einloesen|zurueck&d=<JSON base64url>[&cb=<Rueckruf base64url>]
 *
 * Rueckruf nur bei `hash`; alles andere sieht der Waechter in der Kette.
 *
 * EIN AUFTRAG IST KEIN BEWEIS. Die App uebernimmt aus ihm nur Teile, die
 * sie selbst nachpruefen kann: Sie baut das Sperrskript neu und vergleicht
 * die Adresse, sie findet ihren eigenen Schluessel im richtigen Zweig, sie
 * leitet das Geheimnis selbst ab. Was der Knoten weiss (Hoehe, Guthaben,
 * Bestaetigungen), kommt hier als Argument herein -- reine Funktionen, ohne
 * Netz und ohne Browser testbar.
 *
 * Die Felder von `d` je Auftrag (alle Pflicht, keine weiteren):
 *
 *   hash:      kennung, adresse, ysr, gegen, gegenMenge, ablauf
 *   sperren:   kennung, kaeufer, verkaeufer, hash, frist, schluss, n, ysr,
 *              skriptAdresse, gegen, gegenMenge, gegenSperre
 *   einloesen: kennung, kaeufer, verkaeufer, hash, frist, schluss, n, ysr, skriptAdresse
 *   zurueck:   kennung, kaeufer, verkaeufer, hash, frist, schluss, ysr, skriptAdresse
 */
import { addressFor, decodeAddress, isValidAddress, addressForScript } from '../core/address.ts';
import { fromHex, toHex } from '../core/codec.ts';
import { DUST_LIMIT } from '../core/params.ts';
import { decodeScript, encodeWitness, type WitnessSlot } from '../core/script.ts';
import {
  checkScriptSpend, scriptSpendSighash, serializeTx, txid, unsignedScriptSpend, type ScriptSpend,
} from '../core/tx.ts';
import { sign, verifySignature } from '../core/wallet.ts';
import { KOPFZEILE, type Signiert } from '../core/signedMessage.ts';
import { flachLesen, type FlachWert } from './json.ts';
import { geheimnisAusSeed, passtGeheimnis } from './geheimnis.ts';
import { EINLOESE_PUFFER, sperreAdresse, sperreBytes, type YsrSperreTeile } from './sperre.ts';

/** Nur diese Seite bekommt Antworten. */
export const DOMAIN = 'otc.yskar.app';

/** Bestaetigungen, die eine Sperre mindestens braucht, und hoechstens. */
export const N_MIN = 6n;
export const N_MAX = 144n;
/** Hoechstens so viele Bloecke bindet der Verkaeufer seine YSR (~50 h). */
export const SPERRE_MAX_BLOECKE = 300;
/** So viele Bloecke vor dem Einloese-Schluss muss das Einloesen eingereicht sein. */
export const EINLOESE_RAND = 6;
/** Ein hash-Auftrag gilt hoechstens so lange. */
export const GUELTIG_MAX_MS = 15 * 60 * 1000;
export const GEGEN = ['USDC', 'BTC', 'LTC'] as const;
/** Feste Groesse der zwei Witness-Formen. */
export const WITNESS_EINLOESEN = 101;
export const WITNESS_ZURUECK = 69;

export type Art = 'hash' | 'sperren' | 'einloesen' | 'zurueck';

export type Fehler =
  | 'FORMAT'          // kein lesbarer yskar:otc-Code
  | 'VERSION'         // v ist nicht 1
  | 'ART'             // unbekannter Auftrag
  | 'DATEN'           // d fehlt, ist kein JSON oder Felder fehlen/zu viel/falsche Form
  | 'RUECKRUF'        // Rueckruf fehlt, wo er Pflicht ist, steht, wo er nicht hingehoert, oder ist kein https
  | 'RUECKRUF_HOST'   // Rueckruf geht nicht an otc.yskar.app
  | 'ADRESSE_FREMD'   // hash: Adresse ist nicht die dieser App
  | 'NICHT_BETEILIGT' // eigener Schluessel steht nicht im passenden Zweig
  | 'SKRIPT'          // nachgebautes Skript ergibt eine andere Adresse
  | 'FRISTEN'         // Schluss nicht genau Frist - 12, oder Hoehen ausserhalb u32
  | 'ABGELAUFEN'      // hash: Ablauf vorbei
  | 'ZU_LANGE'        // hash: Ablauf mehr als 15 min voraus
  | 'BETRAG'          // ysr fehlt/0, oder anders als beim hash-Auftrag gemerkt
  | 'GEHEIMNIS'       // einloesen: SHA-256(eigenes x) ist nicht der Hash im Skript
  | 'ZU_KNAPP'        // sperren: Kaeufer haette keine Zeit mehr zum Einloesen
  | 'ZU_LANG'         // sperren: YSR waeren zu lange gebunden
  | 'UNBESTAETIGT'    // einloesen: Sperre hat noch nicht genug Bestaetigungen
  | 'GUTHABEN'        // Skriptkonto haelt zu wenig
  | 'WARTEND'         // Skriptkonto hat noch etwas im Wartebereich
  | 'ZU_SPAET'        // einloesen: Schluss zu nah oder vorbei
  | 'ZU_FRUEH';       // zurueck: Frist noch nicht erreicht

/** Die Teile einer Sperre, wie sie im Auftrag stehen -- bereits nachgebaut und verglichen. */
export interface Sperre {
  kennung: Uint8Array;
  kennungHex: string;
  teile: YsrSperreTeile;
  ysr: bigint;
  skriptAdresse: string;
}

export type Gelesen =
  | { art: 'hash'; kennung: Uint8Array; adresse: string; ysr: bigint; gegen: string; gegenMenge: string;
      ablaufMs: number; ablaufText: string; rueckruf: string }
  | { art: 'sperren'; sperre: Sperre; n: bigint; gegen: string; gegenMenge: string; gegenSperre: string }
  | { art: 'einloesen'; sperre: Sperre; n: bigint }
  | { art: 'zurueck'; sperre: Sperre };

export type Lesung = { ok: true; auftrag: Gelesen } | { ok: false; fehler: Fehler };

// ------------------------------------------------------------------ Lesen

const CODE = /^yskar:(\/\/)?otc\?/i;
const LOGIN = /^yskar:(\/\/)?login\?/i;

/** Schnelle Erkennung, ohne zu pruefen. */
export function istOtcCode(text: string): boolean {
  return typeof text === 'string' && CODE.test(text.trim());
}

/** Anmelde-Link von otc.yskar.app (oder einer anderen yskar.app-Seite). */
export function istAnmeldeCode(text: string): boolean {
  return typeof text === 'string' && LOGIN.test(text.trim());
}

class Abbruch extends Error {
  readonly fehler: Fehler;
  constructor(fehler: Fehler) { super(fehler); this.fehler = fehler; }
}

function pruefe(bedingung: boolean, fehler: Fehler): asserts bedingung {
  if (!bedingung) throw new Abbruch(fehler);
}

const HEX64 = /^[0-9a-f]{64}$/;
const YSR = /^[1-9][0-9]{0,18}$/;
const MENGE = /^[0-9]{1,15}(\.[0-9]{1,18})?$/;
const GEGEN_SPERRE = /^[0-9A-Za-z:_-]{1,100}$/;
const ZEIT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const BASE64URL = /^[A-Za-z0-9_-]*$/;
const LONG_MAX = (1n << 63n) - 1n;
const U32_MAX = 0xffffffffn;

const FELDER: Record<Art, string[]> = {
  hash: ['kennung', 'adresse', 'ysr', 'gegen', 'gegenMenge', 'ablauf'],
  sperren: ['kennung', 'kaeufer', 'verkaeufer', 'hash', 'frist', 'schluss', 'n', 'ysr',
    'skriptAdresse', 'gegen', 'gegenMenge', 'gegenSperre'],
  einloesen: ['kennung', 'kaeufer', 'verkaeufer', 'hash', 'frist', 'schluss', 'n', 'ysr', 'skriptAdresse'],
  zurueck: ['kennung', 'kaeufer', 'verkaeufer', 'hash', 'frist', 'schluss', 'ysr', 'skriptAdresse'],
};

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * base64url (ohne Auffuellung) streng lesen und als UTF-8 deuten. null bei
 * Fehlern. Wie Nachricht.base64urlText der Wallet: Rest-Bits am Ende werden
 * nicht geprueft (java.util.Base64 tut es auch nicht), ungueltiges UTF-8 ist
 * ein Fehler, kein Ersatzzeichen. Ohne Buffer: laeuft im Browser.
 */
export function base64urlText(s: string): string | null {
  if (typeof s !== 'string' || !BASE64URL.test(s) || s.length % 4 === 1) return null;
  const bytes = new Uint8Array(Math.floor((s.length * 6) / 8));
  let puffer = 0, bits = 0, j = 0;
  for (let i = 0; i < s.length; i++) {
    puffer = (puffer << 6) | B64.indexOf(s[i]);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[j++] = (puffer >> bits) & 0xff;
    }
    puffer &= (1 << bits) - 1;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Text als base64url ohne Auffuellung -- fuer Tests und das Tauschbuch. */
export function textBase64url(text: string): string {
  const b = new TextEncoder().encode(text);
  let s = '';
  let puffer = 0, bits = 0;
  for (const byte of b) {
    puffer = (puffer << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      s += B64[(puffer >> bits) & 63];
    }
    puffer &= (1 << bits) - 1;
  }
  if (bits > 0) s += B64[(puffer << (6 - bits)) & 63];
  return s;
}

/** Wie java.net.URLDecoder: `+` ist ein Leerzeichen, %XX ein Byte. */
function urlDecode(s: string): string {
  return decodeURIComponent(s.replace(/\+/g, ' '));
}

function abfrage(text: string): Map<string, string[]> | null {
  try {
    const teile = new Map<string, string[]>();
    for (const stueck of text.split('&')) {
      if (stueck === '') continue;
      const gleich = stueck.indexOf('=');
      const name = urlDecode(gleich < 0 ? stueck : stueck.slice(0, gleich));
      const wert = urlDecode(gleich < 0 ? '' : stueck.slice(gleich + 1));
      const liste = teile.get(name);
      if (liste) liste.push(wert); else teile.set(name, [wert]);
    }
    return teile;
  } catch {
    return null;
  }
}

const RUECKRUF = /^https:\/\/([a-z0-9.-]+)(\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*)?(\?[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*)?$/;
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const ERLAUBTE_HOSTS = ['yskar.app'];

function hostErlaubt(host: string): boolean {
  const h = host.toLowerCase();
  if (!HOST.test(h)) return false;
  return ERLAUBTE_HOSTS.some(e => h === e || h.endsWith(`.${e}`));
}

/** Rueckruf pruefen wie Nachricht.rueckrufErlaubt der Wallet. null = erlaubt. */
export function rueckrufErlaubt(url: string, domain: string = DOMAIN): 'RUECKRUF' | 'RUECKRUF_HOST' | null {
  const m = RUECKRUF.exec(url);
  if (!m) return 'RUECKRUF';
  const host = m[1];
  // Zweite Meinung: Auch der URL-Leser der Plattform muss denselben Host sehen.
  let u: URL;
  try { u = new URL(url); } catch { return 'RUECKRUF'; }
  if (u.protocol !== 'https:' || u.port !== '' || u.username !== '' || u.password !== '' || u.hostname !== host) {
    return 'RUECKRUF';
  }
  if (host !== domain || !hostErlaubt(host)) return 'RUECKRUF_HOST';
  return null;
}

function text(o: Map<string, FlachWert>, k: string): string {
  const v = o.get(k);
  if (typeof v !== 'string') throw new Abbruch('DATEN');
  return v;
}

function hex32(o: Map<string, FlachWert>, k: string): Uint8Array {
  const s = text(o, k);
  pruefe(HEX64.test(s), 'DATEN');
  return fromHex(s);
}

/** Ganze Zahl als JSON-Zahl, 0..u32. */
function hoehe(o: Map<string, FlachWert>, k: string): number {
  const n = o.get(k);
  if (typeof n !== 'bigint') throw new Abbruch('DATEN');
  pruefe(n >= 0n && n <= U32_MAX, 'FRISTEN');
  return Number(n);
}

function ysrBetrag(o: Map<string, FlachWert>): bigint {
  const s = text(o, 'ysr');
  pruefe(YSR.test(s), 'BETRAG');
  const v = BigInt(s);
  pruefe(v > 0n && v <= LONG_MAX, 'BETRAG');
  return v;
}

function gegen(o: Map<string, FlachWert>): [string, string] {
  const g = text(o, 'gegen');
  const m = text(o, 'gegenMenge');
  pruefe((GEGEN as readonly string[]).includes(g) && MENGE.test(m), 'DATEN');
  return [g, m];
}

function gleich(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

/** Sperre nachbauen und Adresse vergleichen. Prueft NICHT, wer man selbst ist. */
function sperreLesen(o: Map<string, FlachWert>): Sperre {
  const kennung = hex32(o, 'kennung');
  const kaeufer = hex32(o, 'kaeufer');
  const verkaeufer = hex32(o, 'verkaeufer');
  const hash = hex32(o, 'hash');
  const frist = hoehe(o, 'frist');
  const schluss = hoehe(o, 'schluss');
  const adresse = text(o, 'skriptAdresse');
  pruefe(!gleich(kaeufer, verkaeufer), 'DATEN');
  // Nur das eine Muster von otc.yskar.app: Schluss genau 12 vor der Frist.
  pruefe(schluss >= 1 && frist - schluss === EINLOESE_PUFFER, 'FRISTEN');
  const teile: YsrSperreTeile = { kaeufer, verkaeufer, hash, frist, einloeseSchluss: schluss };
  pruefe(isValidAddress(adresse) && sperreAdresse(teile) === adresse, 'SKRIPT');
  return { kennung, kennungHex: toHex(kennung), teile, ysr: ysrBetrag(o), skriptAdresse: adresse };
}

function bestaetigungsZahl(o: Map<string, FlachWert>): bigint {
  const n = o.get('n');
  if (typeof n !== 'bigint') throw new Abbruch('DATEN');
  pruefe(n >= N_MIN && n <= N_MAX, 'DATEN');
  return n;
}

function istEigen(schluessel: Uint8Array, eigeneAdresse: string): boolean {
  return addressFor(schluessel) === eigeneAdresse;
}

/** Strenge Zeit 2026-11-22T12:00:00Z -> Millisekunden, sonst null (kein 30. Februar, keine 24 Uhr). */
function zeitLesen(s: string): number | null {
  if (!ZEIT.test(s)) return null;
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z') === s ? ms : null;
}

/**
 * Einen Auftrag lesen und alles pruefen, was ohne Knoten geht.
 * [eigeneAdresse]: die der App (oeffentlich) -- daran erkennt sie ihren
 * Schluessel, ohne zu entsperren. [jetztMs]: Uhr des Geraets.
 */
export function lesen(code: string, eigeneAdresse: string, jetztMs: number): Lesung {
  try {
    return { ok: true, auftrag: lesenOderAbbruch(String(code).trim(), eigeneAdresse, jetztMs) };
  } catch (e) {
    if (e instanceof Abbruch) return { ok: false, fehler: e.fehler };
    return { ok: false, fehler: 'DATEN' };
  }
}

function lesenOderAbbruch(t: string, eigeneAdresse: string, jetztMs: number): Gelesen {
  pruefe(istOtcCode(t), 'FORMAT');
  const p = abfrage(t.slice(t.indexOf('?') + 1));
  if (!p) throw new Abbruch('FORMAT');
  pruefe([...p.keys()].every(k => k === 'v' || k === 'auftrag' || k === 'd' || k === 'cb'), 'FORMAT');
  pruefe([...p.values()].every(v => v.length === 1), 'FORMAT');
  pruefe(p.get('v')?.[0] === '1', 'VERSION');
  const artText = p.get('auftrag')?.[0];
  const art = (['hash', 'sperren', 'einloesen', 'zurueck'] as const).find(a => a === artText);
  if (!art) throw new Abbruch('ART');
  const dRoh = p.get('d')?.[0];
  const djson = dRoh === undefined ? null : base64urlText(dRoh);
  if (djson === null) throw new Abbruch('DATEN');
  const o = flachLesen(djson);
  if (!o) throw new Abbruch('DATEN');
  const erwartet = FELDER[art];
  pruefe(o.size === erwartet.length && erwartet.every(k => o.has(k)), 'DATEN');

  const cb = p.get('cb')?.[0];
  if (art !== 'hash') pruefe(cb === undefined, 'RUECKRUF');

  switch (art) {
    case 'hash': {
      const rueckruf = cb === undefined ? null : base64urlText(cb);
      if (rueckruf === null) throw new Abbruch('RUECKRUF');
      const ablehnung = rueckrufErlaubt(rueckruf, DOMAIN);
      if (ablehnung) throw new Abbruch(ablehnung);
      const kennung = hex32(o, 'kennung');
      const adresse = text(o, 'adresse');
      pruefe(isValidAddress(adresse) && adresse === eigeneAdresse, 'ADRESSE_FREMD');
      const betrag = ysrBetrag(o);
      const [g, m] = gegen(o);
      const ablaufText = text(o, 'ablauf');
      const ablaufMs = zeitLesen(ablaufText);
      if (ablaufMs === null) throw new Abbruch('DATEN');
      pruefe(ablaufMs > jetztMs, 'ABGELAUFEN');
      pruefe(ablaufMs - jetztMs <= GUELTIG_MAX_MS, 'ZU_LANGE');
      return { art, kennung, adresse, ysr: betrag, gegen: g, gegenMenge: m, ablaufMs, ablaufText, rueckruf };
    }
    case 'sperren': {
      const s = sperreLesen(o);
      pruefe(istEigen(s.teile.verkaeufer, eigeneAdresse), 'NICHT_BETEILIGT');
      const n = bestaetigungsZahl(o);
      const [g, m] = gegen(o);
      const gs = text(o, 'gegenSperre');
      pruefe(GEGEN_SPERRE.test(gs), 'DATEN');
      return { art, sperre: s, n, gegen: g, gegenMenge: m, gegenSperre: gs };
    }
    case 'einloesen': {
      const s = sperreLesen(o);
      pruefe(istEigen(s.teile.kaeufer, eigeneAdresse), 'NICHT_BETEILIGT');
      return { art, sperre: s, n: bestaetigungsZahl(o) };
    }
    case 'zurueck': {
      const s = sperreLesen(o);
      pruefe(istEigen(s.teile.verkaeufer, eigeneAdresse), 'NICHT_BETEILIGT');
      return { art, sperre: s };
    }
  }
}

// ------------------------------------------------------------------- hash

/**
 * Die Nachricht, die der Kaeufer fuer `hash` unterschreibt -- gleiche Form
 * wie die Anmeldung, eigener Zweck. Heraus geht nur h, nie x.
 */
export function hashNachricht(a: Extract<Gelesen, { art: 'hash' }>, seed: Uint8Array, konto = 0): string {
  const { h } = geheimnisAusSeed(seed, a.kennung, konto);
  return `${KOPFZEILE}\n`
    + 'purpose: otc-hash\n'
    + `domain: ${DOMAIN}\n`
    + `address: ${a.adresse}\n`
    + `swap: ${toHex(a.kennung)}\n`
    + `hash: ${toHex(h)}\n`
    + `expires: ${a.ablaufText}`;
}

/** Schluessel, wie ihn der Kern liefert (keypairFromSeed / keypairFromMnemonic). */
export interface Schluessel { address: string; publicKey: Uint8Array; privateKey: Uint8Array }

export type HashErgebnis = { ok: true; auftrag: Extract<Gelesen, { art: 'hash' }>; signiert: Signiert } | { ok: false; fehler: Fehler };

/**
 * Den hash-Auftrag unmittelbar vor dem Unterschreiben NOCH EINMAL lesen
 * (die Zeit laeuft) und h unterschreiben. Heraus geht nur h.
 */
export function hashUnterschreiben(code: string, seed: Uint8Array, schluessel: Schluessel, jetztMs: number): HashErgebnis {
  const l = lesen(code, schluessel.address, jetztMs);
  if (!l.ok) return l;
  if (l.auftrag.art !== 'hash') return { ok: false, fehler: 'ART' };
  const nachricht = hashNachricht(l.auftrag, seed);
  const sig = sign(new TextEncoder().encode(nachricht), schluessel.privateKey);
  return {
    ok: true, auftrag: l.auftrag,
    signiert: { address: schluessel.address, publicKey: toHex(schluessel.publicKey), signature: toHex(sig), message: nachricht },
  };
}

// ---------------------------------------------------------------- sperren

/**
 * Darf der Verkaeufer bei dieser Hoehe sperren? [spitze]: letzter Block.
 * Die Sperre landet fruehestens im naechsten Block. Gesendet wird danach
 * eine gewoehnliche Ueberweisung an die Skriptadresse ueber den Sendeweg
 * der App -- mit allen Pruefungen, die jede Ueberweisung hat.
 */
export function sperrenPruefen(a: Extract<Gelesen, { art: 'sperren' }>, spitze: number): Fehler | null {
  const naechste = spitze + 1;
  const t = a.sperre.teile;
  if (naechste + Number(a.n) + EINLOESE_RAND > t.einloeseSchluss) return 'ZU_KNAPP';
  if (t.frist - naechste > SPERRE_MAX_BLOECKE) return 'ZU_LANG';
  return null;
}

// ---------------------------------------------------- einloesen / zurueck

/** Was der Knoten ueber das Skriptkonto sagt. */
export interface Skriptkonto {
  guthaben: bigint;
  naechsteNonce: bigint;
  /** Hoehen der Bloecke mit Eingaengen auf das Skriptkonto. */
  eingaenge: number[];
  wartend: boolean;
}

/** Bestaetigungen des JUENGSTEN Eingangs -- der knappste zaehlt. 0 ohne Eingang. */
export function bestaetigungen(k: Skriptkonto, spitze: number): number {
  if (k.eingaenge.length === 0) return 0;
  const juengster = Math.max(...k.eingaenge);
  return juengster > spitze ? 0 : spitze - juengster + 1;
}

export type Bau =
  | { ok: true; entwurf: Omit<ScriptSpend, 'witness'>; einloesen: boolean; bytes: number }
  | { ok: false; fehler: Fehler };

/** Groesse der fertigen Transaktion -- die Witness-Form hat feste Laenge. */
export function groesse(e: Omit<ScriptSpend, 'witness'>, einloesen: boolean): number {
  return serializeTx({ ...e, witness: new Uint8Array(einloesen ? WITNESS_EINLOESEN : WITNESS_ZURUECK) } as ScriptSpend).length;
}

/** Erst ohne Gebuehr bauen, um die Groesse zu kennen, dann mit der Gebuehr fuer diese Groesse. */
export function mitGebuehr(gebuehrFuer: (bytes: number) => bigint, baue: (gebuehr: bigint) => Bau): Bau {
  const probe = baue(0n);
  if (!probe.ok) return probe;
  return baue(gebuehrFuer(probe.bytes));
}

/** Das Geheimnis fuer diesen Tausch; null, wenn es nicht zum Hash im Skript passt. */
export function geheimnisFuer(a: Extract<Gelesen, { art: 'einloesen' }>, seed: Uint8Array, konto = 0): Uint8Array | null {
  const { x } = geheimnisAusSeed(seed, a.sperre.kennung, konto);
  return passtGeheimnis(x, a.sperre.teile.hash) ? x : null;
}

/**
 * Einloesen bauen (Kaeufer). Ziel ist immer die eigene Adresse, Betrag das
 * ganze Guthaben des Skriptkontos abzueglich der Gebuehr. [erwartetYsr]:
 * der Betrag, den das Tauschbuch beim hash-Auftrag gemerkt hat.
 */
export function einloesenBauen(
  a: Extract<Gelesen, { art: 'einloesen' }>, eigeneAdresse: string, konto: Skriptkonto,
  spitze: number, gebuehr: bigint, erwartetYsr: bigint | null,
): Bau {
  const s = a.sperre;
  if (erwartetYsr !== null && erwartetYsr !== s.ysr) return { ok: false, fehler: 'BETRAG' };
  if (spitze + 1 + EINLOESE_RAND > s.teile.einloeseSchluss) return { ok: false, fehler: 'ZU_SPAET' };
  if (konto.wartend) return { ok: false, fehler: 'WARTEND' };
  if (bestaetigungen(konto, spitze) < Number(a.n)) return { ok: false, fehler: 'UNBESTAETIGT' };
  if (konto.guthaben < s.ysr) return { ok: false, fehler: 'GUTHABEN' };
  return bauen(s, eigeneAdresse, konto, gebuehr, true, 0, s.teile.einloeseSchluss);
}

/** Zurueckholen bauen (Verkaeufer). Erst ab der Frist; Ziel die eigene Adresse. */
export function zurueckBauen(
  a: Extract<Gelesen, { art: 'zurueck' }>, eigeneAdresse: string, konto: Skriptkonto,
  spitze: number, gebuehr: bigint,
): Bau {
  const s = a.sperre;
  if (spitze + 1 < s.teile.frist) return { ok: false, fehler: 'ZU_FRUEH' };
  if (konto.wartend) return { ok: false, fehler: 'WARTEND' };
  return bauen(s, eigeneAdresse, konto, gebuehr, false, s.teile.frist, 0);
}

function bauen(
  s: Sperre, eigeneAdresse: string, konto: Skriptkonto, gebuehr: bigint,
  einloesen: boolean, validFrom: number, validUntil: number,
): Bau {
  if (gebuehr < 0n) throw new Error('Gebuehr negativ');
  const betrag = konto.guthaben - gebuehr;
  if (betrag < DUST_LIMIT) return { ok: false, fehler: 'GUTHABEN' };
  const entwurf = unsignedScriptSpend({
    script: sperreBytes(s.teile), to: decodeAddress(eigeneAdresse),
    amount: betrag, fee: gebuehr, nonce: konto.naechsteNonce, validFrom, validUntil,
  });
  return { ok: true, entwurf, einloesen, bytes: groesse(entwurf, einloesen) };
}

// ------------------------------------------------------------ Unterschrift

export interface Fertig { roh: Uint8Array; rohHex: string; txidHex: string }

/**
 * Unterschreiben -- der Entwurf geht unveraendert hinein. Gegenproben wie
 * in der Wallet, jede bricht ab statt zu senden:
 *   1. das Skript des Entwurfs ergibt die angezeigte Skriptadresse,
 *   2. die eigene Signatur ist gueltig,
 *   3. die echte Groesse ist nicht groesser als die berechnete,
 *   4. (zusaetzlich hier) die volle Konsenspruefung bei [hoehe] -- dem
 *      Block, in den die Transaktion fruehestens kommt.
 * [geheimnis]: genau beim Einloesen, aus geheimnisFuer.
 */
export function unterschreiben(
  s: Sperre, bau: Extract<Bau, { ok: true }>, schluessel: Schluessel,
  geheimnis: Uint8Array | null, hoehe: number,
): Fertig {
  const e = bau.entwurf;
  if (addressForScript(e.script) !== s.skriptAdresse) throw new Error('Gegenprobe 1: Skriptadresse weicht ab');
  if ((geheimnis !== null) !== bau.einloesen) throw new Error('Geheimnis nur beim Einloesen');
  if (geheimnis !== null && !passtGeheimnis(geheimnis, s.teile.hash)) throw new Error('Geheimnis passt nicht');
  const eigener = bau.einloesen ? s.teile.kaeufer : s.teile.verkaeufer;
  if (!gleich(schluessel.publicKey, eigener)) throw new Error('Schluessel gehoert nicht in diesen Zweig');
  const sighash = scriptSpendSighash(e);
  const sig = sign(sighash, schluessel.privateKey);
  if (!verifySignature(sig, sighash, schluessel.publicKey)) throw new Error('Gegenprobe 2: eigene Signatur ungueltig');
  const slots: WitnessSlot[] = bau.einloesen
    ? [{ kind: 'sig', signature: sig }, { kind: 'preimage', preimage: geheimnis! }, { kind: 'claim' }, { kind: 'absent' }, { kind: 'absent' }]
    : [{ kind: 'absent' }, { kind: 'absent' }, { kind: 'absent' }, { kind: 'sig', signature: sig }, { kind: 'claim' }];
  if (!decodeScript(e.script)) throw new Error('Skript nicht lesbar');
  const tx: ScriptSpend = { ...e, witness: encodeWitness(slots) };
  const roh = serializeTx(tx);
  if (roh.length > bau.bytes) throw new Error('Gegenprobe 3: groesser als berechnet');
  const pruefung = checkScriptSpend(tx, hoehe);
  if (pruefung) throw new Error(`Gegenprobe 4: ${pruefung}`);
  return { roh, rohHex: toHex(roh), txidHex: toHex(txid(tx)) };
}

// ---------------------------------------------------------------- Gebuehr

/** Die Teile von /api/v2/fees, die hier gebraucht werden (wie Send.tsx). */
export interface MarktStufe { fee: string; jeByte?: string }
export interface Markt {
  minFee?: string;
  mindestJeByte?: string | null;
  fassung?: number;
  sendepause?: boolean;
  stufen?: Partial<Record<'langsam' | 'normal' | 'schnell', MarktStufe>>;
}

/**
 * Gebuehr der Stufe „normal" fuer [bytes] -- wie Fassung.gebuehrFuer der
 * Wallet und die Rechnung in Send.tsx: Stufe je Byte (aufgerundet), nie
 * unter dem Weiterleitungs-Satz je Byte; ohne Auskunft die Mindestgebuehr.
 */
export function gebuehrFuer(markt: Markt | null, bytes: number, minFee: bigint): bigint {
  const s = markt?.stufen?.normal;
  if (!markt || !s) return minFee;
  const jeByte = s.jeByte !== undefined && s.jeByte !== null ? Number(s.jeByte) : null;
  const ausStufe = jeByte !== null && Number.isFinite(jeByte) ? BigInt(Math.ceil(jeByte * bytes)) : BigInt(s.fee);
  const boden = markt.mindestJeByte ? BigInt(markt.mindestJeByte) * BigInt(bytes) : 0n;
  return ausStufe > boden ? ausStufe : boden;
}
