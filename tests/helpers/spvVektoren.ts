/**
 * Testvektoren fuer Kontobeweise (Kotlin-Gegenstueck). Deterministisch:
 * feste Schluessel, feste Regtest-Kette. Geschrieben nach
 * tests/fixtures/spv-konto-beweis-vektoren.json; tests/spv-vektoren.test.ts
 * vergleicht die Datei bei jedem Lauf mit einer Neuerzeugung.
 *
 * Neu schreiben (nur nach bewusster Formataenderung):
 *   node --experimental-strip-types tests/helpers/spvVektorenSchreiben.ts
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { SmtBaum, SMT_EMPTY, smtProofToJson, type SmtProofJson } from '../../src/lib/core/smt.ts';
import { serializeAccount } from '../../src/lib/core/state.ts';
import { encodeAddress } from '../../src/lib/core/address.ts';
import { toHex } from '../../src/lib/core/codec.ts';
import { baueSpvKette, SPV_M, SPV_R, SPV_FEHLT, SPV_A } from './spvKette.ts';

const key = (s: string) => sha256(new TextEncoder().encode(`yskar-spv-vektor-${s}`));
const wert = (b: bigint, n: bigint) => serializeAccount({ balance: b, nonce: n });
const kopie = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const kippe = (hex: string, i: number) => hex.slice(0, i) + (hex[i] === '0' ? '1' : '0') + hex.slice(i + 1);

function baum(eintraege: [Uint8Array, Uint8Array][]): SmtBaum {
  const t = new SmtBaum({ werteBehalten: true });
  for (const [k, v] of eintraege) t.set(k, v);
  return t;
}

interface SmtFall {
  name: string; root: string; key: string; valueLength: number; proof: unknown;
  expect: { ok: true; included: boolean; value?: string } | { ok: false; reason: string };
}

function gut(name: string, t: SmtBaum, k: Uint8Array): SmtFall {
  const p = t.proof(k);
  const included = p.terminal.type === 'leaf' && toHex(p.terminal.key) === toHex(k);
  return {
    name, root: toHex(t.wurzel()), key: toHex(k), valueLength: 81, proof: smtProofToJson(p),
    expect: included && p.terminal.type === 'leaf'
      ? { ok: true, included: true, value: toHex(p.terminal.value) }
      : { ok: true, included: false },
  };
}

function schlecht(name: string, basis: SmtFall, f: (p: SmtProofJson, fall: SmtFall) => void, reason: string): SmtFall {
  const fall = kopie(basis);
  fall.name = name;
  f(fall.proof as SmtProofJson, fall);
  fall.expect = { ok: false, reason };
  return fall;
}

/** Einen Schluessel suchen, dessen Beweis mit der gewuenschten Art endet (deterministisch). */
function fremderMit(t: SmtBaum, art: 'empty' | 'leaf', praefix: string): Uint8Array {
  for (let i = 0; i < 10_000; i++) {
    const k = key(`${praefix}-${i}`);
    if (t.proof(k).terminal.type === art) return k;
  }
  throw new Error(`kein Schluessel mit Ende ${art}`);
}

export function smtFaelle(): SmtFall[] {
  const f: SmtFall[] = [];
  const leer = baum([]);
  f.push(gut('leerer Baum: Nichteinschluss', leer, key('a')));

  const eins = baum([[key('einzeln'), wert(5_000_000_000n, 0n)]]);
  f.push(gut('ein Eintrag: Einschluss, kompaktiertes Blatt in Tiefe 0', eins, key('einzeln')));
  f.push(gut('ein Eintrag: Nichteinschluss ueber fremdes Blatt in Tiefe 0', eins, key('fehlt')));

  const acht = baum(Array.from({ length: 8 }, (_, i) => [key(`acht-${i}`), wert(BigInt(i + 1) * 100_000_000n, BigInt(i))] as [Uint8Array, Uint8Array]));
  f.push(gut('acht Eintraege: Einschluss', acht, key('acht-3')));
  f.push(gut('acht Eintraege: Einschluss mit Nonce', acht, key('acht-7')));
  f.push(gut('acht Eintraege: Nichteinschluss, Ende leer', acht, fremderMit(acht, 'empty', 'acht-leer')));
  f.push(gut('acht Eintraege: Nichteinschluss, Ende fremdes Blatt', acht, fremderMit(acht, 'leaf', 'acht-blatt')));

  // Huellen und Tiefe 256: Schluessel, die sich erst spaet unterscheiden.
  const b = key('huelle');
  const mit = (bitNr: number) => { const k = b.slice(); k[bitNr >> 3] ^= 0x80 >> (bitNr & 7); return k; };
  const tief = baum([b, mit(255), mit(200), mit(9)].map((k, i) => [k, wert(BigInt(i + 1), 0n)] as [Uint8Array, Uint8Array]));
  f.push(gut('Huellen: Einschluss in Tiefe 256 (Unterschied im letzten Bit)', tief, b));
  f.push(gut('Huellen: Einschluss in Tiefe 201', tief, mit(200)));
  f.push(gut('Huellen: Nichteinschluss, Abzweig mitten in einer Huelle', tief, mit(100)));

  const basis = f[3];
  f.push(schlecht('falsch: Geschwister 0 verfaelscht', basis, p => { p.siblings[0] = kippe(p.siblings[0], 0); }, 'wurzel_falsch'));
  f.push(schlecht('falsch: Wert verfaelscht', basis, p => { if (p.terminal.type === 'leaf') p.terminal.value = kippe(p.terminal.value, 4); }, 'wurzel_falsch'));
  f.push(schlecht('falsch: Wurzel verfaelscht', basis, (_p, fall) => { fall.root = kippe(fall.root, 63); }, 'wurzel_falsch'));
  f.push(schlecht('falsch: Schluessel eines anderen Eintrags', basis, (_p, fall) => { fall.key = toHex(key('acht-4')); }, 'blatt_abseits'));
  f.push(schlecht('falsch: Einschluss als leer ausgegeben', basis, p => { p.terminal = { type: 'empty' }; }, 'wurzel_falsch'));
  f.push(schlecht('falsch: Geschwister entfernt', basis, p => { p.siblings.pop(); }, 'wurzel_falsch'));
  f.push(schlecht('falsch: EMPTY als letztes Geschwister angehaengt (nicht kanonisch)', basis, p => { p.siblings.push(toHex(SMT_EMPTY)); }, 'nicht_kanonisch'));
  f.push(schlecht('falsch: Wert 80 statt 81 Byte', basis, p => { if (p.terminal.type === 'leaf') p.terminal.value = p.terminal.value.slice(0, 160); }, 'blatt_wert_laenge'));
  f.push(schlecht('falsch: leer in Tiefe 256', basis, p => { p.siblings = Array.from({ length: 256 }, (_, i) => toHex(key(`z-${i}`))); p.terminal = { type: 'empty' }; }, 'nicht_kanonisch'));
  f.push(schlecht('falsch: 257 Geschwister', basis, p => { p.siblings = Array.from({ length: 257 }, (_, i) => toHex(key(`z-${i}`))); }, 'json'));
  f.push(schlecht('falsch: Hex in Grossbuchstaben', basis, p => { p.siblings[0] = p.siblings[0].toUpperCase(); }, 'json'));
  f.push(schlecht('falsch: fremdes Feld', basis, p => { (p as unknown as Record<string, unknown>).depth = 3; }, 'json'));
  f.push(schlecht('falsch: unbekannte Endart', basis, p => { (p.terminal as { type: string }).type = 'node'; }, 'json'));
  return f;
}

interface KontoFall {
  name: string;
  expected: { address?: string; height?: number; blockHash?: string };
  response: unknown;
  expect: { ok: true; included: boolean; balance: string; nonce: string; height: number } | { ok: false; reason: string };
}

export function kontoFaelle(): KontoFall[] {
  const { api, store } = baueSpvKette(6);
  const frage = (raw: Uint8Array, hoehe?: number) => {
    const r = api.behandle('GET', `/beweis/konto/${encodeAddress(raw)}`,
      new URLSearchParams(hoehe === undefined ? {} : { hoehe: String(hoehe) }));
    if (!r || r.status !== 200) throw new Error(`Vektor: ${JSON.stringify(r)}`);
    return kopie(r.body) as Record<string, any>;
  };
  const gutFall = (name: string, raw: Uint8Array, hoehe?: number): KontoFall => {
    const response = frage(raw, hoehe);
    return {
      name, expected: { address: encodeAddress(raw), height: response.height }, response,
      expect: { ok: true, included: response.included, balance: response.account.balance,
                nonce: response.account.nonce, height: response.height },
    };
  };
  const f: KontoFall[] = [
    gutFall('Kopf: Konto M (Nonce 1 nach Ueberweisung)', SPV_M.addressRaw),
    gutFall('Kopf: Konto R (Empfaenger)', SPV_R),
    gutFall('Kopf: Konto A1 (nur Coinbase)', SPV_A[0]),
    gutFall('Kopf: fehlendes Konto (Nichteinschluss)', SPV_FEHLT),
    gutFall('Hoehe 0: einziges Konto M, Blatt in Tiefe 0', SPV_M.addressRaw, 0),
  ];
  // Hoehe 0 ein zweites Mal: der Baum ist gemerkt, kein neuer Bau.
  f.push(gutFall('Hoehe 0: R noch nicht vorhanden (Nichteinschluss ueber Ms Blatt)', SPV_R, 0));

  const basis = f[1];
  const schlechtFall = (name: string, aendern: (x: KontoFall) => void, reason: string) => {
    const x = kopie(basis); x.name = name; aendern(x); x.expect = { ok: false, reason }; f.push(x);
  };
  const r = (x: KontoFall) => x.response as Record<string, any>;
  schlechtFall('falsch: Guthaben erhoeht', x => { r(x).account.balance = String(BigInt(r(x).account.balance) + 1n); }, 'account');
  schlechtFall('falsch: included=false bei Einschluss', x => { r(x).included = false; }, 'included');
  schlechtFall('falsch: Header-Byte (Zeitstempel) geaendert', x => { r(x).header = kippe(r(x).header, 210); }, 'block_hash');
  schlechtFall('falsch: stateRoot-Feld passt nicht zum Header', x => { r(x).stateRoot = toHex(SMT_EMPTY); }, 'state_root');
  schlechtFall('falsch: Hoehe passt nicht zum Header', x => { r(x).height = 4; x.expected.height = undefined; }, 'hoehe');
  schlechtFall('falsch: Geschwister verfaelscht', x => { r(x).proof.siblings[0] = kippe(r(x).proof.siblings[0], 10); }, 'proof:wurzel_falsch');
  schlechtFall('falsch: Beweis eines anderen Kontos', x => { r(x).proof = kopie((f[0].response as Record<string, any>).proof); }, 'proof:blatt_abseits');
  schlechtFall('falsch: Antwort fuer eine andere als die erfragte Adresse', x => { x.expected.address = encodeAddress(SPV_M.addressRaw); }, 'address_erwartet');
  schlechtFall('falsch: erwarteter Blockhash weicht ab', x => { x.expected.blockHash = toHex(store.mainAt(0)!.hash); }, 'block_hash_erwartet');
  schlechtFall('falsch: Client nennt keine erwartete Adresse (Pflicht)', x => { x.expected = {}; }, 'address_erwartet');
  schlechtFall('falsch: Formatkennung', x => { r(x).format = 'yskar-account-proof-2'; }, 'format');
  store.close();
  return f;
}

export function erzeugeVektoren() {
  return {
    format: 'yskar-spv-vektoren-1',
    doku: 'docs/SPV_PROOFS.md',
    hinweis: 'expect.ok ist verbindlich; reason ist der Grund der TS-Referenz und nur informativ. reason "json" heisst: smtProofFromJson lehnt schon die JSON-Form ab.',
    smt: smtFaelle(),
    account: kontoFaelle(),
  };
}
