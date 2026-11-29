/**
 * Die offenen Tausche dieser Mini App -- nur auf diesem Geraet, wie das
 * Tauschbuch der YSKAR Wallet (Tauschbuch.kt, Plan C vom 22.11.2026).
 *
 * Wozu: Einloesen und Zurueckholen sollen auch gehen, wenn otc.yskar.app
 * nicht erreichbar ist. Dafuer merkt sich die App die Teile einer Sperre,
 * sobald sie sie einmal geprueft hat, und baut daraus spaeter selbst den
 * Auftrag -- der dann wieder ganz durch `lesen` geht. Was hier liegt, ist
 * also nie ein Beweis, nur eine Abkuerzung zum selben Weg.
 *
 * Kein Geheimnis liegt hier: x wird jedes Mal neu aus den zwoelf Woertern
 * abgeleitet. Was hier steht, steht ohnehin in der Kette (Schluessel, Hash,
 * Fristen) oder auf otc.yskar.app (Betraege). Geht das Tauschbuch verloren
 * (Telegram-Cache geloescht), geht kein Geld verloren: Den Auftrag liefert
 * dann wieder die Seite.
 */
import { toHex } from '../core/codec.ts';
import { textBase64url, type Gelesen, type Sperre } from './auftrag.ts';

/** Hoechstens so viele Eintraege; die aeltesten abgeschlossenen gehen zuerst. */
export const MAX = 50;
export const SPEICHER = 'yskar.otc.tauschbuch';

export type Rolle = 'kaeufer' | 'verkaeufer';
/** Was die App zuletzt selbst getan hat. Was die Kette sagt, fragt sie neu. */
export type Stand = 'gemerkt' | 'gesperrt' | 'eingeloest' | 'zurueck';

export function abgeschlossen(s: Stand): boolean {
  return s === 'eingeloest' || s === 'zurueck';
}

/** Die Felder einer Sperre wie in `d` eines einloesen-Auftrags, ohne n. */
export interface SperrFelder {
  kennung: string; kaeufer: string; verkaeufer: string; hash: string;
  frist: number; schluss: number; ysr: string; skriptAdresse: string;
}

export interface Eintrag {
  kennung: string;
  rolle: Rolle;
  ysr: bigint;
  gegen: string | null;
  gegenMenge: string | null;
  sperre: SperrFelder | null;
  n: bigint | null;
  stand: Stand;
  txid: string | null;
  /** Unixsekunden dieses Geraets. */
  seit: number;
}

// ------------------------------------------------------------------ Merken

export function sperrFelder(s: Sperre): SperrFelder {
  return {
    kennung: s.kennungHex,
    kaeufer: toHex(s.teile.kaeufer),
    verkaeufer: toHex(s.teile.verkaeufer),
    hash: toHex(s.teile.hash),
    frist: s.teile.frist,
    schluss: s.teile.einloeseSchluss,
    ysr: s.ysr.toString(),
    skriptAdresse: s.skriptAdresse,
  };
}

function kuerzen(buch: Eintrag[]): Eintrag[] {
  if (buch.length <= MAX) return buch;
  const weg = new Set(buch.filter(e => abgeschlossen(e.stand)).sort((a, b) => a.seit - b.seit).slice(0, buch.length - MAX));
  return buch.filter(e => !weg.has(e)).slice(0, MAX);
}

function ersetze(buch: Eintrag[], neu: Eintrag): Eintrag[] {
  return kuerzen([neu, ...buch.filter(e => !(e.kennung === neu.kennung && e.rolle === neu.rolle))]);
}

function finde(buch: Eintrag[], kennung: string, rolle: Rolle): Eintrag | undefined {
  return buch.find(e => e.kennung === kennung && e.rolle === rolle);
}

/**
 * Kaeufer nach dem hash-Auftrag: Kennung, Betrag, Gegenwaehrung. Schon
 * bekannt: Der zuerst gemerkte Betrag bleibt -- das Einloesen vergleicht
 * gegen ihn.
 */
export function merkeHash(buch: Eintrag[], a: Extract<Gelesen, { art: 'hash' }>, jetzt: number): Eintrag[] {
  const k = toHex(a.kennung);
  if (finde(buch, k, 'kaeufer')) return buch;
  return ersetze(buch, {
    kennung: k, rolle: 'kaeufer', ysr: a.ysr, gegen: a.gegen, gegenMenge: a.gegenMenge,
    sperre: null, n: null, stand: 'gemerkt', txid: null, seit: jetzt,
  });
}

/** Eine gepruefte Sperre merken. Ein vorhandener Eintrag behaelt Betrag, Gegenwaehrung und Stand. */
export function merkeSperre(
  buch: Eintrag[], s: Sperre, rolle: Rolle, n: bigint | null, jetzt: number,
  gegen: string | null = null, gegenMenge: string | null = null,
): Eintrag[] {
  const alt = finde(buch, s.kennungHex, rolle);
  const felder = sperrFelder(s);
  const neu: Eintrag = alt
    ? { ...alt, sperre: felder, n: n ?? alt.n, gegen: alt.gegen ?? gegen, gegenMenge: alt.gegenMenge ?? gegenMenge }
    : { kennung: s.kennungHex, rolle, ysr: s.ysr, gegen, gegenMenge, sperre: felder, n, stand: 'gemerkt', txid: null, seit: jetzt };
  return ersetze(buch, neu);
}

export function setzeStand(buch: Eintrag[], kennung: string, rolle: Rolle, stand: Stand, txid: string | null): Eintrag[] {
  const alt = finde(buch, kennung, rolle);
  if (!alt) return buch;
  return ersetze(buch, { ...alt, stand, txid: txid ?? alt.txid });
}

/** Der beim hash-Auftrag gemerkte Betrag -- fuer den Vergleich beim Einloesen. */
export function erwartetYsr(buch: Eintrag[], kennung: Uint8Array): bigint | null {
  return finde(buch, toHex(kennung), 'kaeufer')?.ysr ?? null;
}

export function offen(buch: Eintrag[]): Eintrag[] {
  return buch.filter(e => !abgeschlossen(e.stand)).sort((a, b) => b.seit - a.seit);
}

// ------------------------------------------------------------------ Auftrag

/**
 * Den Auftrag fuer diesen Eintrag bauen -- als Text, der danach ganz normal
 * durch `lesen` geht. null, wenn die Teile fehlen. Die Feldreihenfolge ist
 * dieselbe wie in der Wallet (sperrFelder, dann n).
 */
export function auftrag(e: Eintrag): string | null {
  if (!e.sperre) return null;
  const f = e.sperre;
  const teile = [
    `"kennung":${JSON.stringify(f.kennung)}`, `"kaeufer":${JSON.stringify(f.kaeufer)}`,
    `"verkaeufer":${JSON.stringify(f.verkaeufer)}`, `"hash":${JSON.stringify(f.hash)}`,
    `"frist":${f.frist}`, `"schluss":${f.schluss}`, `"ysr":${JSON.stringify(f.ysr)}`,
    `"skriptAdresse":${JSON.stringify(f.skriptAdresse)}`,
  ];
  let art: string;
  if (e.rolle === 'kaeufer') {
    if (e.n === null) return null;
    teile.push(`"n":${e.n.toString()}`);
    art = 'einloesen';
  } else {
    art = 'zurueck';
  }
  return `yskar:otc?v=1&auftrag=${art}&d=${textBase64url(`{${teile.join(',')}}`)}`;
}

// ------------------------------------------------------------------ Speichern

const HEX64 = /^[0-9a-f]{64}$/;
const ROLLEN: Rolle[] = ['kaeufer', 'verkaeufer'];
const STAENDE: Stand[] = ['gemerkt', 'gesperrt', 'eingeloest', 'zurueck'];

export function alsText(buch: Eintrag[]): string {
  return JSON.stringify(buch.map(e => ({
    kennung: e.kennung, rolle: e.rolle, ysr: e.ysr.toString(),
    ...(e.gegen !== null ? { gegen: e.gegen } : {}),
    ...(e.gegenMenge !== null ? { gegenMenge: e.gegenMenge } : {}),
    ...(e.sperre !== null ? { sperre: e.sperre } : {}),
    ...(e.n !== null ? { n: e.n.toString() } : {}),
    stand: e.stand,
    ...(e.txid !== null ? { txid: e.txid } : {}),
    seit: e.seit,
  })));
}

function sperreAus(v: unknown): SperrFelder | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const hex = (k: string) => (typeof o[k] === 'string' && HEX64.test(o[k] as string) ? o[k] as string : null);
  const zahl = (k: string) => (Number.isInteger(o[k]) && (o[k] as number) >= 0 && (o[k] as number) <= 0xffffffff ? o[k] as number : null);
  const kennung = hex('kennung'), kaeufer = hex('kaeufer'), verkaeufer = hex('verkaeufer'), hash = hex('hash');
  const frist = zahl('frist'), schluss = zahl('schluss');
  const ysr = typeof o.ysr === 'string' && /^[1-9][0-9]{0,18}$/.test(o.ysr) ? o.ysr : null;
  const skriptAdresse = typeof o.skriptAdresse === 'string' && o.skriptAdresse.length <= 100 ? o.skriptAdresse : null;
  if (!kennung || !kaeufer || !verkaeufer || !hash || frist === null || schluss === null || !ysr || !skriptAdresse) return null;
  return { kennung, kaeufer, verkaeufer, hash, frist, schluss, ysr, skriptAdresse };
}

/** Lesen; eine kaputte Zeile faellt weg, statt falsch gelesen zu werden. */
export function ausText(text: string | null): Eintrag[] {
  if (!text) return [];
  let a: unknown;
  try { a = JSON.parse(text); } catch { return []; }
  if (!Array.isArray(a)) return [];
  const aus: Eintrag[] = [];
  for (const v of a) {
    if (!v || typeof v !== 'object') continue;
    const o = v as Record<string, unknown>;
    const kennung = typeof o.kennung === 'string' && HEX64.test(o.kennung) ? o.kennung : null;
    const rolle = ROLLEN.find(r => r === o.rolle);
    const stand = STAENDE.find(s => s === o.stand);
    const ysr = typeof o.ysr === 'string' && /^[1-9][0-9]{0,18}$/.test(o.ysr) ? BigInt(o.ysr) : null;
    const seit = Number.isInteger(o.seit) ? o.seit as number : null;
    if (!kennung || !rolle || !stand || ysr === null || seit === null) continue;
    const sperre = o.sperre === undefined ? null : sperreAus(o.sperre);
    if (o.sperre !== undefined && !sperre) continue;
    const n = typeof o.n === 'string' && /^[0-9]{1,3}$/.test(o.n) ? BigInt(o.n) : null;
    aus.push({
      kennung, rolle, ysr, stand, seit, sperre, n,
      gegen: typeof o.gegen === 'string' ? o.gegen.slice(0, 10) : null,
      gegenMenge: typeof o.gegenMenge === 'string' ? o.gegenMenge.slice(0, 40) : null,
      txid: typeof o.txid === 'string' && HEX64.test(o.txid) ? o.txid : null,
    });
  }
  return kuerzen(aus);
}

/** Aus dem Speicher des Geraets. Leer, wenn es keinen gibt (privater Modus). */
export function laden(): Eintrag[] {
  try { return ausText(localStorage.getItem(SPEICHER)); } catch { return []; }
}

export function sichern(buch: Eintrag[]): void {
  try { localStorage.setItem(SPEICHER, alsText(buch)); } catch { /* ohne Speicher bleibt es beim Weg ueber die Seite */ }
}

/** Lesen, aendern, schreiben -- in einem Schritt. */
export function aendern(f: (b: Eintrag[]) => Eintrag[]): Eintrag[] {
  const neu = f(laden());
  sichern(neu);
  return neu;
}
