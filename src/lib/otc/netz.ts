/**
 * Netzwege des OTC-Bereichs: Auftrag von otc.yskar.app abholen, Skriptkonto
 * und Marktlage beim Knoten lesen, fertige Transaktion einreichen.
 *
 * Getrennt von auftrag.ts, damit das Lesen und Pruefen ohne Netz testbar
 * bleibt. Jede Antwort wird hier in genau die Form gebracht, die die reinen
 * Funktionen erwarten -- unbekannt ist ein Fehler, keine Null.
 */
import { auskunftHolen } from '../wallet/gebuehrAuskunft.ts';
import { istAnmeldeCode, istOtcCode, type Markt, type Skriptkonto } from './auftrag.ts';

/** Siehe Send.tsx -- leer heisst: derselbe Server wie die App. */
const MINING_BASIS = (process.env.NEXT_PUBLIC_MINING_BASE ?? '').trim().replace(/\/+$/, '');

/** Die OTC-Seite. Feste Adresse: Rueckrufe gehen ohnehin nur an otc.yskar.app. */
export const OTC_BASIS = 'https://otc.yskar.app';

const FRIST_MS = 15_000;

function frist(): { signal?: AbortSignal } {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? { signal: AbortSignal.timeout(FRIST_MS) } : {};
}

export type NetzCode = 'seite' | 'abgelaufen' | 'knoten' | 'fassung' | 'abgelehnt';

export class NetzFehler extends Error {
  readonly code: NetzCode;
  constructor(code: NetzCode, text: string = code) { super(text); this.code = code; }
}

// ------------------------------------------------------------------ Uebergabe

const START = /^otc_([0-9a-f]{32})$/;

/** Kennung aus dem Start-Parameter `otc_<32 Hex>`, sonst null. */
export function uebergabeAusStart(p: string | null): string | null {
  const m = p ? START.exec(p) : null;
  return m ? m[1] : null;
}

/**
 * Den Auftrag zu einer Uebergabe-Kennung holen. Die Kennung oeffnet nur den
 * Code, nichts weiter: Er enthaelt nichts Geheimes und geht danach durch
 * dieselbe Pruefung wie ein gescannter Code.
 */
export async function uebergabeHolen(kennung: string, abruf: typeof fetch = (...a) => fetch(...a)): Promise<string> {
  if (!/^[0-9a-f]{32}$/.test(kennung)) throw new NetzFehler('abgelaufen');
  let antwort: Response;
  try {
    antwort = await abruf(`${OTC_BASIS}/api/uebergabe/${kennung}`, { ...frist(), redirect: 'error', credentials: 'omit' });
  } catch {
    throw new NetzFehler('seite');
  }
  if (antwort.status === 404 || antwort.status === 410) throw new NetzFehler('abgelaufen');
  if (!antwort.ok) throw new NetzFehler('seite');
  const d = await antwort.json().catch(() => null) as { code?: unknown } | null;
  const code = typeof d?.code === 'string' ? d.code : '';
  if (code.length > 8192 || !(istOtcCode(code) || istAnmeldeCode(code))) throw new NetzFehler('seite');
  return code;
}

// ------------------------------------------------------------------ Knoten

/** Marktlage wie beim Senden: erst die Route der App, dann der Knoten. */
export async function marktHolen(): Promise<(Markt & { hoehe?: number }) | null> {
  return auskunftHolen<Markt & { hoehe?: number; error?: unknown }>(MINING_BASIS);
}

interface KontoAntwort {
  balance?: unknown; nextNonce?: unknown; nonce?: unknown;
  pending?: unknown; pendingSource?: unknown;
  history?: { kind?: unknown; height?: unknown }[];
}

/**
 * Skriptkonto lesen. Ohne Auskunft des Knotens ueber den Wartebereich
 * (pendingSource != fullnode) gilt das Konto als unbekannt: Sonst koennte
 * die App ein Einloesen bauen, waehrend schon eines wartet.
 */
export async function skriptkontoHolen(adresse: string, abruf: typeof fetch = (...a) => fetch(...a)): Promise<Skriptkonto> {
  let d: KontoAntwort;
  try {
    const r = await abruf(`/api/v2/account/${encodeURIComponent(adresse)}`, { ...frist(), cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    d = await r.json() as KontoAntwort;
  } catch {
    throw new NetzFehler('knoten');
  }
  const zahl = (v: unknown) => (typeof v === 'string' && /^\d{1,20}$/.test(v) ? BigInt(v) : null);
  const guthaben = zahl(d.balance);
  const nonce = zahl(d.nextNonce) ?? zahl(d.nonce);
  if (guthaben === null || nonce === null || d.pendingSource !== 'fullnode' || !Array.isArray(d.pending)) {
    throw new NetzFehler('knoten');
  }
  const eingaenge = (Array.isArray(d.history) ? d.history : [])
    .filter(e => e && e.kind === 'in' && Number.isInteger(e.height))
    .map(e => e.height as number);
  return { guthaben, naechsteNonce: nonce, eingaenge, wartend: d.pending.length > 0 };
}

export interface Eingereicht { txid: string }

/** Fertige Bytes an den Knoten, der die Bloecke baut (wie Send.tsx). */
export async function einreichen(rohHex: string, abruf: typeof fetch = (...a) => fetch(...a)): Promise<Eingereicht> {
  let body: { accepted?: unknown; txid?: unknown; reason?: unknown };
  try {
    const r = await abruf(`${MINING_BASIS}/api/v2/tx`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ raw: rohHex }),
    });
    body = await r.json();
  } catch {
    throw new NetzFehler('knoten');
  }
  if (body.accepted !== true) {
    throw new NetzFehler('abgelehnt', typeof body.reason === 'string' ? body.reason.slice(0, 60) : 'abgelehnt');
  }
  return { txid: typeof body.txid === 'string' ? body.txid : '' };
}
