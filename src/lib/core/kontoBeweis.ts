/**
 * Kontobeweis (SPV, Phase 1): Was ein leichter Client mit der Antwort von
 * GET /api/v2/beweis/konto/<adresse> pruefen muss -- die Referenz, der die
 * Kotlin-Seite folgt. Format und Kodierung: docs/SPV_PROOFS.md.
 *
 * Was diese Pruefung zusichert: Der Header ist genau dieser (Hash), seine
 * Zustandswurzel enthaelt dieses Konto mit diesem Stand -- oder enthaelt es
 * nicht (Guthaben 0, Nonce 0). Was sie NICHT zusichert: dass der Header zur
 * Kette mit der meisten Arbeit gehoert. Das muss der Client getrennt pruefen
 * (Header-Kette, Phase 2) -- oder `expectedBlockHash` aus einer Quelle
 * uebergeben, der er schon traut.
 */
import { sha256d } from './hash.ts';
import { decodeAddress, splitRaw } from './address.ts';
import { smtKey, smtProofFromJson, strictHex, verifySmtProof } from './smt.ts';

export const KONTO_BEWEIS_FORMAT = 'yskar-account-proof-1';
export const ACCOUNT_RECORD_BYTES = 81;
export const HEADER_BYTES = 136;
/** Lage der Zustandswurzel im Header (Byte 72 bis 103). */
export const HEADER_STATE_ROOT_OFFSET = 72;

export interface KontoStand { balance: bigint; nonce: bigint }

const U64_MAX = 0xffffffffffffffffn;

function u64le(b: Uint8Array, o: number): bigint {
  let v = 0n;
  for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(b[o + i]);
  return v;
}

function u32le(b: Uint8Array, o: number): number {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}

function gleich(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a[i] ^ b[i];
  return x === 0;
}

/**
 * Kontoeintrag der Fassung 1 (CONSENSUS_V6.md 5.1) streng lesen:
 * 81 Byte, recordVersion 1, codeHash und storageRoot null, und nicht
 * beides null (leere Konten stehen nie im Baum). Sonst null.
 */
export function decodeAccountRecord(v: Uint8Array): KontoStand | null {
  if (!(v instanceof Uint8Array) || v.length !== ACCOUNT_RECORD_BYTES || v[0] !== 1) return null;
  for (let i = 17; i < ACCOUNT_RECORD_BYTES; i++) if (v[i] !== 0) return null;
  const balance = u64le(v, 1);
  const nonce = u64le(v, 9);
  if (balance === 0n && nonce === 0n) return null;
  return { balance, nonce };
}

export type KontoBeweisErgebnis =
  | { ok: true; height: number; blockHash: Uint8Array; stateRoot: Uint8Array;
      rawAddress: Uint8Array; included: boolean; balance: bigint; nonce: bigint }
  | { ok: false; reason: string };

function dezimalU64(s: unknown): bigint | null {
  if (typeof s !== 'string' || !/^(0|[1-9][0-9]{0,19})$/.test(s)) return null;
  const v = BigInt(s);
  return v <= U64_MAX ? v : null;
}

/**
 * Eine Antwort des Endpunkts vollstaendig pruefen. Wirft nie.
 *
 * PFLICHT: `expected.address` oder `expected.rawAddress` -- die Adresse,
 * nach der gefragt wurde. Fehlt beides, ist eines leer, vom falschen Typ
 * oder nicht dekodierbar, oder widersprechen sich beide: { ok: false,
 * reason: 'address_erwartet' }; sonst koennte ein Knoten ein anderes Konto
 * beweisen. `expected.blockHash` (32 Byte) und `expected.height`
 * (ganze Zahl >= 0) sind optional, werden aber ebenso streng geprueft.
 */
export function verifyKontoBeweis(
  antwort: unknown,
  expected: { address?: string; rawAddress?: Uint8Array; blockHash?: Uint8Array; height?: number } = {},
): KontoBeweisErgebnis {
  try {
    return pruefe(antwort, expected);
  } catch {
    return { ok: false, reason: 'unlesbar' };
  }
}

/**
 * Die erfragte Adresse als Rohform, streng: `address` (falls angegeben)
 * eine nicht leere, dekodierbare Textadresse; `rawAddress` (falls
 * angegeben) ein Uint8Array in gueltiger Rohform (20 Byte, oder 33 Byte mit
 * Version 1). Mindestens eines muss da sein; sind beide da, muessen sie
 * dieselbe Adresse sein. Sonst null.
 */
function erwarteteRohadresse(ex: unknown): Uint8Array | null {
  if (typeof ex !== 'object' || ex === null || Array.isArray(ex)) return null;
  const { address, rawAddress } = ex as { address?: unknown; rawAddress?: unknown };
  let ausText: Uint8Array | null = null;
  let roh: Uint8Array | null = null;
  if (address !== undefined) {
    if (typeof address !== 'string' || address.length === 0) return null;
    try { ausText = decodeAddress(address); } catch { return null; }
  }
  if (rawAddress !== undefined) {
    if (!(rawAddress instanceof Uint8Array) || rawAddress.length === 0) return null;
    try { splitRaw(rawAddress); } catch { return null; }
    roh = rawAddress.slice();
  }
  if (ausText && roh) return gleich(ausText, roh) ? roh : null;
  return ausText ?? roh;
}

function pruefe(
  j: unknown,
  ex: { address?: string; rawAddress?: Uint8Array; blockHash?: Uint8Array; height?: number },
): KontoBeweisErgebnis {
  const nein = (reason: string): KontoBeweisErgebnis => ({ ok: false, reason });
  if (typeof j !== 'object' || j === null || Array.isArray(j)) return nein('form');
  const a = j as Record<string, unknown>;
  if (a.format !== KONTO_BEWEIS_FORMAT) return nein('format');
  // Ohne die erfragte Adresse koennte ein Knoten einfach ein anderes Konto beweisen.
  const erwartet = erwarteteRohadresse(ex);
  if (!erwartet) return nein('address_erwartet');
  if (ex.blockHash !== undefined && !(ex.blockHash instanceof Uint8Array && ex.blockHash.length === 32)) {
    return nein('block_hash_erwartet');
  }
  if (ex.height !== undefined && !(typeof ex.height === 'number' && Number.isSafeInteger(ex.height) && ex.height >= 0)) {
    return nein('hoehe_erwartet');
  }

  // Header: 136 Byte, Hash, Hoehe, Zustandswurzel.
  const header = strictHex(a.header, HEADER_BYTES);
  if (!header) return nein('header');
  const blockHash = strictHex(a.blockHash, 32);
  if (!blockHash || !gleich(sha256d(header), blockHash)) return nein('block_hash');
  if (ex.blockHash && !gleich(ex.blockHash, blockHash)) return nein('block_hash_erwartet');
  const height = a.height;
  if (typeof height !== 'number' || !Number.isSafeInteger(height) || height < 0 || height !== u32le(header, 4)) {
    return nein('hoehe');
  }
  if (ex.height !== undefined && ex.height !== height) return nein('hoehe_erwartet');
  const stateRoot = header.slice(HEADER_STATE_ROOT_OFFSET, HEADER_STATE_ROOT_OFFSET + 32);
  const rootFeld = strictHex(a.stateRoot, 32);
  if (!rootFeld || !gleich(rootFeld, stateRoot)) return nein('state_root');

  // Adresse -> Rohform -> Schluessel.
  const raw = strictHex(a.rawAddress);
  if (!raw) return nein('raw_address');
  try { splitRaw(raw); } catch { return nein('raw_address'); }
  if (typeof a.address !== 'string') return nein('address');
  let ausAdresse: Uint8Array;
  try { ausAdresse = decodeAddress(a.address); } catch { return nein('address'); }
  if (!gleich(ausAdresse, raw)) return nein('address');
  if (!gleich(erwartet, raw)) return nein('address_erwartet');
  const key = smtKey(raw);
  const keyFeld = strictHex(a.key, 32);
  if (!keyFeld || !gleich(keyFeld, key)) return nein('key');

  // Der Beweis selbst.
  const proof = smtProofFromJson(a.proof);
  if (!proof) return nein('proof_form');
  const r = verifySmtProof(stateRoot, key, proof, { valueLength: ACCOUNT_RECORD_BYTES });
  if (!r.ok) return nein(`proof:${r.reason}`);

  let stand: KontoStand = { balance: 0n, nonce: 0n };
  if (r.included) {
    const s = decodeAccountRecord(r.value);
    if (!s) return nein('record');
    stand = s;
  }

  // Die Klartextfelder muessen zum Bewiesenen passen.
  if (a.included !== r.included) return nein('included');
  if (typeof a.account !== 'object' || a.account === null) return nein('account');
  const acc = a.account as Record<string, unknown>;
  if (dezimalU64(acc.balance) !== stand.balance || dezimalU64(acc.nonce) !== stand.nonce) return nein('account');

  return { ok: true, height, blockHash, stateRoot, rawAddress: raw, included: r.included,
           balance: stand.balance, nonce: stand.nonce };
}
