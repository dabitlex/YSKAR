/**
 * Kontobeweise (SPV, Phase 1): smt.ts (Beweis + verifySmtProof),
 * kontoBeweis.ts (Pruefung der Antwort), beweisBaum.ts und der Endpunkt
 * GET /beweis/konto/<a>?hoehe= in der ReadApi -- alles im Regtest.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sha256 } from '@noble/hashes/sha2.js';

import {
  SmtBaum, smtRoot, smtLeaf, smtNode, SMT_EMPTY, verifySmtProof, smtProofToJson, smtProofFromJson,
  type SmtProof, type SmtEntry,
} from '../src/lib/core/smt.ts';
import { verifyKontoBeweis, decodeAccountRecord } from '../src/lib/core/kontoBeweis.ts';
import { serializeAccount, emptyState, stateRootV6Voll } from '../src/lib/core/state.ts';
import { BeweisBaum } from '../src/lib/node/fullnode/beweisBaum.ts';
import { encodeAddress } from '../src/lib/core/address.ts';
import { toHex } from '../src/lib/core/codec.ts';
import { REGTEST } from '../src/lib/core/networks.ts';
import { baueSpvKette, SPV_M, SPV_A, SPV_R, SPV_FEHLT } from './helpers/spvKette.ts';
import { mineBlock, zeig } from './helpers/regtest.ts';

// ------------------------------------------------------------ Referenz

const bitVon = (k: Uint8Array, d: number) => (k[d >> 3] >> (7 - (d & 7))) & 1;

/** hash(d, S) aus CONSENSUS_V6.md 5.2, direkt nach Definition. */
function hashD(d: number, S: SmtEntry[]): Uint8Array {
  if (S.length === 0) return SMT_EMPTY;
  if (S.length === 1) return smtLeaf(S[0].key, S[0].value);
  return smtNode(hashD(d + 1, S.filter(e => bitVon(e.key, d) === 0)), hashD(d + 1, S.filter(e => bitVon(e.key, d) === 1)));
}

/** Beweis nach Definition -- unabhaengig vom SmtBaum. */
function refBeweis(S: SmtEntry[], key: Uint8Array): SmtProof {
  const siblings: Uint8Array[] = [];
  for (let d = 0; ; d++) {
    if (S.length === 0) return { siblings, terminal: { type: 'empty' } };
    if (S.length === 1) return { siblings, terminal: { type: 'leaf', key: S[0].key, value: S[0].value } };
    const b = bitVon(key, d);
    siblings.push(hashD(d + 1, S.filter(e => bitVon(e.key, d) !== b)));
    S = S.filter(e => bitVon(e.key, d) === b);
  }
}

const gleicherBeweis = (a: SmtProof, b: SmtProof) =>
  assert.deepEqual(smtProofToJson(a), smtProofToJson(b));

let zaehler = 0;
const zufallsKey = () => sha256(new TextEncoder().encode(`spv-${zaehler++}`));
const wert = (i: number) => serializeAccount({ balance: BigInt(i + 1), nonce: BigInt(i % 3) });

function baumAus(S: SmtEntry[]): SmtBaum {
  const t = new SmtBaum({ werteBehalten: true });
  for (const e of S) t.set(e.key, e.value);
  return t;
}

function pruefeAlle(S: SmtEntry[], fremde: Uint8Array[]) {
  const t = baumAus(S);
  const root = t.wurzel();
  assert.equal(toHex(root), toHex(smtRoot(S)));
  for (const e of S) {
    const p = t.proof(e.key);
    gleicherBeweis(p, refBeweis(S, e.key));
    const r = verifySmtProof(root, e.key, p, { valueLength: 81 });
    assert.ok(r.ok && r.included && toHex(r.value) === toHex(e.value), 'Einschluss');
  }
  for (const k of fremde) {
    const p = t.proof(k);
    gleicherBeweis(p, refBeweis(S, k));
    const r = verifySmtProof(root, k, p, { valueLength: 81 });
    assert.ok(r.ok && !r.included, 'Nichteinschluss');
  }
}

// ---------------------------------------------------------- smt.ts

test('SMT-Beweis: leerer Baum -- Nichteinschluss gegen EMPTY, sonst nichts', () => {
  const t = new SmtBaum({ werteBehalten: true });
  const k = zufallsKey();
  const p = t.proof(k);
  assert.deepEqual(smtProofToJson(p), { siblings: [], terminal: { type: 'empty' } });
  assert.deepEqual(verifySmtProof(SMT_EMPTY, k, p), { ok: true, included: false });
  assert.equal(verifySmtProof(zufallsKey(), k, p).ok, false, 'gegen eine andere Wurzel ungueltig');
});

test('SMT-Beweis: ein Eintrag -- kompaktiertes Blatt in Tiefe 0, Einschluss und Nichteinschluss', () => {
  const S = [{ key: zufallsKey(), value: wert(0) }];
  pruefeAlle(S, [zufallsKey(), zufallsKey()]);
  const p = baumAus(S).proof(zufallsKey());
  assert.equal(p.siblings.length, 0);
  assert.equal(p.terminal.type, 'leaf', 'Nichteinschluss ueber das fremde Blatt');
});

test('SMT-Beweis: zufaellige Mengen -- gleich der Referenz nach Definition, alle gueltig', () => {
  for (const n of [2, 3, 5, 17, 64, 300]) {
    const S = Array.from({ length: n }, (_, i) => ({ key: zufallsKey(), value: wert(i) }));
    pruefeAlle(S, Array.from({ length: 20 }, zufallsKey));
  }
});

test('SMT-Beweis: Huellen (lange gemeinsame Praefixe) und Unterschied erst im letzten Bit (Tiefe 256)', () => {
  const basis = zufallsKey();
  const mit = (bitNr: number) => { const k = basis.slice(); k[bitNr >> 3] ^= 0x80 >> (bitNr & 7); return k; };
  const S = [basis, mit(255), mit(200), mit(9), mit(0)].map((key, i) => ({ key, value: wert(i) }));
  const fremd = [mit(254), mit(100), mit(201), (() => { const k = mit(200); k[31] ^= 1; return k; })()];
  pruefeAlle(S, fremd);
  const t = baumAus(S);
  assert.equal(t.proof(basis).siblings.length, 256, 'Blatt in Tiefe 256');
  // Huelle: EMPTY-Geschwister zwischen den Trennbits.
  assert.ok(t.proof(basis).siblings.slice(10, 200).every(s => toHex(s) === toHex(SMT_EMPTY)));
  // Ein Nichteinschluss, der in einer Huelle abzweigt, endet mit 'empty'.
  assert.equal(t.proof(mit(100)).terminal.type, 'empty');
});

test('SMT-Beweis: nach Aendern und Loeschen weiter gleich der Referenz', () => {
  const S = Array.from({ length: 40 }, (_, i) => ({ key: zufallsKey(), value: wert(i) }));
  const t = baumAus(S);
  for (let i = 0; i < 40; i += 3) t.delete(S[i].key);
  for (let i = 1; i < 40; i += 3) { S[i] = { key: S[i].key, value: wert(i + 100) }; t.set(S[i].key, S[i].value); }
  const rest = S.filter((_, i) => i % 3 !== 0);
  assert.equal(toHex(t.wurzel()), toHex(smtRoot(rest)));
  for (const e of S) gleicherBeweis(t.proof(e.key), refBeweis(rest, e.key));
});

test('SMT-Beweis: ohne werteBehalten gibt es keine Beweise', () => {
  const t = new SmtBaum();
  t.set(zufallsKey(), wert(0));
  assert.throws(() => t.proof(zufallsKey()));
});

test('verifySmtProof: jede Verfaelschung wird abgelehnt', () => {
  const S = Array.from({ length: 50 }, (_, i) => ({ key: zufallsKey(), value: wert(i) }));
  const t = baumAus(S);
  const root = t.wurzel();
  const k = S[7].key;
  const echt = t.proof(k);
  const kopie = (): SmtProof => smtProofFromJson(smtProofToJson(echt))!;
  const abgelehnt = (p: unknown, r: unknown = root, key: unknown = k, grund?: string) => {
    const e = verifySmtProof(r, key, p, { valueLength: 81 });
    assert.equal(e.ok, false, JSON.stringify(e));
    if (grund && !e.ok) assert.equal(e.reason, grund);
  };
  assert.ok(verifySmtProof(root, k, echt, { valueLength: 81 }).ok);

  // Jedes Byte jedes Geschwisters.
  for (let i = 0; i < echt.siblings.length; i++) {
    for (const byte of [0, 31]) { const p = kopie(); p.siblings[i][byte] ^= 1; abgelehnt(p); }
  }
  // Wert, Schluessel, Wurzel.
  { const p = kopie(); if (p.terminal.type === 'leaf') p.terminal.value[5] ^= 1; abgelehnt(p, root, k, 'wurzel_falsch'); }
  { const p = kopie(); if (p.terminal.type === 'leaf') p.terminal.key[31] ^= 1; abgelehnt(p); }
  { const r = root.slice(); r[0] ^= 1; abgelehnt(echt, r, k, 'wurzel_falsch'); }
  abgelehnt(echt, root, S[8].key);                                     // Beweis fuer einen anderen Schluessel
  // Ein Einschluss laesst sich nicht in einen Nichteinschluss umdeuten.
  { const p = kopie(); p.terminal = { type: 'empty' }; abgelehnt(p); }
  // Geschwister weg, dazu, vertauscht.
  { const p = kopie(); p.siblings.pop(); abgelehnt(p); }
  { const p = kopie(); p.siblings.push(zufallsKey()); abgelehnt(p); }
  { const p = kopie(); p.siblings.unshift(zufallsKey()); abgelehnt(p); }
  if (echt.siblings.length >= 2) { const p = kopie(); [p.siblings[0], p.siblings[1]] = [p.siblings[1], p.siblings[0]]; abgelehnt(p); }
  // Nicht kanonisch: letztes Geschwister EMPTY (Kompaktierung verletzt).
  { const p = kopie(); p.siblings.push(SMT_EMPTY.slice()); abgelehnt(p, root, k, 'nicht_kanonisch'); }
  // Form.
  abgelehnt(null); abgelehnt([]); abgelehnt('x'); abgelehnt({ siblings: [] });
  abgelehnt({ ...kopie(), extra: 1 }, root, k, 'felder');
  { const p = kopie() as unknown as { siblings: unknown[] }; p.siblings[0] = new Uint8Array(31); abgelehnt(p, root, k, 'sibling_form'); }
  { const p = kopie() as unknown as { siblings: unknown[] }; p.siblings[0] = Array.from(echt.siblings[0]); abgelehnt(p, root, k, 'sibling_form'); }
  { const p = kopie(); (p.terminal as { type: string }).type = 'node'; abgelehnt(p, root, k, 'terminal_art'); }
  { const p = kopie(); (p.terminal as Record<string, unknown>).extra = 1; abgelehnt(p, root, k, 'felder'); }
  { const p = kopie(); if (p.terminal.type === 'leaf') p.terminal.value = p.terminal.value.slice(0, 80); abgelehnt(p, root, k, 'blatt_wert_laenge'); }
  abgelehnt({ siblings: Array.from({ length: 257 }, zufallsKey), terminal: { type: 'empty' } }, root, k, 'zu_tief');
  abgelehnt(echt, root.slice(0, 31), k, 'wurzel'); abgelehnt(echt, root, k.slice(0, 31), 'schluessel');
  // Blatt abseits des Pfads: ein fremdes Blatt als "Nichteinschluss" in Tiefe 0 eines Ein-Blatt-Baums.
  {
    const a = { key: zufallsKey(), value: wert(1) };
    const ziel = a.key.slice(); ziel[0] ^= 0x80;                         // weicht im ersten Bit ab
    const rootA = smtLeaf(a.key, a.value);
    const sib = zufallsKey();
    const gefaelscht: SmtProof = { siblings: [sib], terminal: { type: 'leaf', key: a.key, value: a.value } };
    const r = bitVon(ziel, 0) === 0 ? smtNode(rootA, sib) : smtNode(sib, rootA);
    abgelehnt(gefaelscht, r, ziel, 'blatt_abseits');
  }
  // 'empty' in Tiefe 256 kann es nicht geben.
  abgelehnt({ siblings: Array.from({ length: 256 }, zufallsKey), terminal: { type: 'empty' } }, root, k, 'nicht_kanonisch');
});

test('JSON-Form: streng -- Grossbuchstaben, falsche Laengen, fremde Felder -> null', () => {
  const S = Array.from({ length: 5 }, (_, i) => ({ key: zufallsKey(), value: wert(i) }));
  const j = smtProofToJson(baumAus(S).proof(S[0].key));
  assert.ok(smtProofFromJson(j));
  assert.ok(smtProofFromJson(JSON.parse(JSON.stringify(j))), 'uebersteht JSON');
  const v = (f: (x: any) => void) => { const x = JSON.parse(JSON.stringify(j)); f(x); return smtProofFromJson(x); };
  assert.equal(v(x => { x.siblings[0] = x.siblings[0].toUpperCase(); }), null);
  assert.equal(v(x => { x.siblings[0] = x.siblings[0].slice(2); }), null);
  assert.equal(v(x => { x.siblings[0] = x.siblings[0] + '0'; }), null);
  assert.equal(v(x => { x.terminal.key = '0x' + x.terminal.key.slice(2); }), null);
  assert.equal(v(x => { x.terminal.value = 7; }), null);
  assert.equal(v(x => { x.extra = true; }), null);
  assert.equal(v(x => { x.terminal.extra = true; }), null);
  assert.equal(v(x => { x.siblings = 'ab'; }), null);
});

test('decodeAccountRecord: nur die Fassung-1-Form', () => {
  const gut = serializeAccount({ balance: 5n, nonce: 2n });
  assert.deepEqual(decodeAccountRecord(gut), { balance: 5n, nonce: 2n });
  const f = (i: number) => { const v = gut.slice(); v[i] ^= 1; return decodeAccountRecord(v); };
  assert.equal(f(0), null, 'recordVersion');
  assert.equal(f(17), null, 'codeHash');
  assert.equal(f(80), null, 'storageRoot');
  assert.equal(decodeAccountRecord(gut.slice(0, 80)), null);
  assert.equal(decodeAccountRecord(serializeAccount({ balance: 0n, nonce: 0n })), null, 'leeres Konto steht nie im Baum');
});

test('BeweisBaum: zieht Zustaende nach (Unterschiede und Neuaufbau), Wurzel gleich stateRootV6Voll', () => {
  const s = emptyState();
  const b = new BeweisBaum();
  b.nachziehen(s);
  assert.equal(toHex(b.wurzel()), toHex(SMT_EMPTY));
  for (let i = 0; i < 30; i++) s.set(toHex(new Uint8Array(20).fill(i + 1)), { balance: BigInt(i + 1), nonce: 0n });
  b.nachziehen(s);
  assert.equal(toHex(b.wurzel()), toHex(stateRootV6Voll(s)));
  s.delete(toHex(new Uint8Array(20).fill(3)));
  s.set(toHex(new Uint8Array(20).fill(4)), { balance: 99n, nonce: 7n });
  b.nachziehen(s);
  assert.equal(toHex(b.wurzel()), toHex(stateRootV6Voll(s)));
  const plain = new Map(s);
  const c = new BeweisBaum(); c.nachziehen(plain);
  assert.equal(toHex(c.wurzel()), toHex(stateRootV6Voll(s)), 'gewoehnliche Map: Neuaufbau');
});

// --------------------------------------------------- Endpunkt (Regtest)

type Antwort = { status: number; body: any };
const frage = (api: { behandle: Function }, adr: string, hoehe?: string): Antwort =>
  api.behandle('GET', `/beweis/konto/${adr}`, new URLSearchParams(hoehe === undefined ? {} : { hoehe }));

test('Endpunkt (Regtest V6, 203 Bloecke): Kopf, Marken 0 und 200, fehlende Hoehen, Grenzen, Faelschungen', () => {
  let uhr = 1_000_000;
  const { api, chain, store } = baueSpvKette(203, { readApi: { jetzt: () => uhr } });
  const tip = chain.tip()!;
  assert.equal(tip.height, 202);

  // Kopf: alle Konten, mit Stand gleich /account.
  for (const raw of [SPV_M.addressRaw, ...SPV_A, SPV_R]) {
    const adr = encodeAddress(raw);
    const r = frage(api, adr);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const v = verifyKontoBeweis(JSON.parse(JSON.stringify(r.body)), { address: adr, height: 202 });
    assert.ok(v.ok, zeig(v));
    assert.ok(v.ok && v.included);
    const konto = api.account(adr).body as { balance: string; nonce: string };
    assert.equal(r.body.account.balance, konto.balance);
    assert.equal(r.body.account.nonce, konto.nonce);
    assert.equal(r.body.header.length, 272);
    assert.equal(r.body.blockHash, toHex(tip.hash));
  }
  assert.equal(frage(api, encodeAddress(SPV_M.addressRaw)).body.account.nonce, '1', 'Nonce nach der Ueberweisung');

  // Fehlendes Konto: Nichteinschluss, Stand 0/0.
  const fehlt = frage(api, encodeAddress(SPV_FEHLT));
  assert.equal(fehlt.status, 200);
  const vf = verifyKontoBeweis(fehlt.body, { address: encodeAddress(SPV_FEHLT) });
  assert.ok(vf.ok && !vf.included && vf.balance === 0n && vf.nonce === 0n);

  // Hoehe 0 (Marke): nur M im Baum -- kompaktiertes Blatt in Tiefe 0.
  const h0 = frage(api, encodeAddress(SPV_M.addressRaw), '0');
  assert.equal(h0.status, 200, JSON.stringify(h0.body));
  assert.equal(h0.body.proof.siblings.length, 0);
  assert.equal(h0.body.blockHash, toHex(store.mainAt(0)!.hash));
  assert.ok(verifyKontoBeweis(h0.body, { address: encodeAddress(SPV_M.addressRaw), height: 0 }).ok);
  uhr += 10_000;
  const h0fremd = frage(api, encodeAddress(SPV_R), '0');      // aus dem gemerkten Baum, kein neuer Bau
  assert.equal(h0fremd.status, 200);
  const v0 = verifyKontoBeweis(h0fremd.body, { address: encodeAddress(SPV_R) });
  assert.ok(v0.ok && !v0.included, 'R gab es an Hoehe 0 noch nicht');
  assert.equal(h0fremd.body.proof.terminal.type, 'leaf', 'Nichteinschluss ueber Ms Blatt');

  // Hoehe 200 (Marke): Stand unterscheidet sich vom Kopf.
  const h200 = frage(api, encodeAddress(SPV_M.addressRaw), '200');
  assert.equal(h200.status, 200, JSON.stringify(h200.body));
  const v200 = verifyKontoBeweis(h200.body, { rawAddress: SPV_M.addressRaw, height: 200 });
  assert.ok(v200.ok && v200.included);
  assert.equal(h200.body.stateRoot, toHex(store.mainAt(200)!.stateRoot));
  assert.notEqual(h200.body.stateRoot, toHex(tip.stateRoot));
  // Block 201 ging an A1, 202 an A2: deren Guthaben an 200 kleiner als am Kopf.
  const a1Kopf = BigInt(frage(api, encodeAddress(SPV_A[0])).body.account.balance);
  const a1h200 = BigInt(frage(api, encodeAddress(SPV_A[0]), '200').body.account.balance);
  assert.ok(a1h200 < a1Kopf);

  // Neuer Bau zu frueh: 503, kein stiller Kopf-Stand. Gemerkte Baeume gehen weiter.
  const zuFrueh = frage(api, encodeAddress(SPV_M.addressRaw), '0');
  assert.equal(zuFrueh.status, 200, 'Hoehe 0 noch gemerkt (zwei Baeume)');

  // Hoehen ohne Marke: 422, nie der Kopf.
  for (const h of ['1', '100', '199', '201']) {
    const r = frage(api, encodeAddress(SPV_M.addressRaw), h);
    assert.equal(r.status, 422, h);
    assert.equal(r.body.error, 'hoehe_nicht_verfuegbar');
    assert.equal(r.body.snapshotInterval, 200);
  }
  // Ueber dem Kopf, unlesbar, falsche Adresse.
  assert.equal(frage(api, encodeAddress(SPV_M.addressRaw), '203').status, 404);
  for (const h of ['-1', '1.5', 'abc', '01', '', '99999999999']) {
    assert.equal(frage(api, encodeAddress(SPV_M.addressRaw), h).status, 400, `hoehe=${h}`);
  }
  assert.equal(frage(api, 'ysr1kaputt').status, 400);
  assert.equal(frage(api, encodeAddress(SPV_M.addressRaw, 'rysr')).status, 400, 'fremdes Praefix');

  // Faelschungen an der Antwort.
  const echt = frage(api, encodeAddress(SPV_R)).body;
  const falsch = (f: (x: any) => void, ex: Parameters<typeof verifyKontoBeweis>[1] = { address: encodeAddress(SPV_R) }) => {
    const x = JSON.parse(JSON.stringify(echt)); f(x);
    const v = verifyKontoBeweis(x, ex);
    assert.equal(v.ok, false, zeig(v));
  };
  assert.ok(verifyKontoBeweis(echt, { address: encodeAddress(SPV_R) }).ok);
  falsch(x => { x.account.balance = String(BigInt(x.account.balance) + 1n); });
  falsch(x => { x.account.nonce = '1'; });
  falsch(x => { x.included = false; });
  falsch(x => { x.header = x.header.slice(0, 200) + (x.header[200] === '0' ? '1' : '0') + x.header.slice(201); });
  falsch(x => { x.blockHash = x.blockHash.replace(/^./, (c: string) => (c === '0' ? '1' : '0')); });
  falsch(x => { x.stateRoot = toHex(SMT_EMPTY); });
  falsch(x => { x.height = 201; });
  falsch(x => { x.key = toHex(sha256(SPV_FEHLT)); });
  falsch(x => { x.proof.siblings[0] = x.proof.siblings[0].replace(/^./, (c: string) => (c === '0' ? '1' : '0')); });
  falsch(x => { x.proof.terminal.value = x.proof.terminal.value.slice(0, -2) + '01'; });
  falsch(x => { x.format = 'yskar-account-proof-2'; });
  falsch(() => {}, { address: encodeAddress(SPV_M.addressRaw) });      // Beweis fuer das falsche Konto
  falsch(() => {}, { address: encodeAddress(SPV_R), blockHash: store.mainAt(200)!.hash });
  // Antwort eines anderen Kontos unter dieser Adresse.
  const anderes = frage(api, encodeAddress(SPV_M.addressRaw)).body;
  falsch(x => { x.proof = anderes.proof; });
  store.close();
});

test('Endpunkt: Neubau aus Marke hoechstens alle BEWEIS_BAU_ABSTAND_MS', () => {
  let uhr = 5_000_000;
  const { api, store } = baueSpvKette(3, { readApi: { jetzt: () => uhr } });
  // Hoehe 0 ist eine Marke, aber nicht der Kopf (2).
  assert.equal(frage(api, encodeAddress(SPV_M.addressRaw), '0').status, 200);
  // Baeume verdraengen sich nur ueber mehrere Marken; hier pruefen wir die Sperre direkt:
  (api as any).markenBaeume.clear();
  const r = frage(api, encodeAddress(SPV_M.addressRaw), '0');
  assert.equal(r.status, 503);
  assert.equal(r.body.error, 'beschaeftigt');
  uhr += 2_000;
  assert.equal(frage(api, encodeAddress(SPV_M.addressRaw), '0').status, 200);
  store.close();
});

test('Endpunkt: vor Fassung 6 kein Beweis (flache Wurzel) -- 422', () => {
  const { api, store } = baueSpvKette(2, { params: REGTEST });
  const r = frage(api, encodeAddress(SPV_M.addressRaw));
  assert.equal(r.status, 422);
  assert.equal(r.body.error, 'vor_fassung_6');
  store.close();
});

test('Endpunkt: Antwort folgt neuen Bloecken (Kopfbaum zieht nach)', () => {
  const { api, store, chain, state, P } = baueSpvKette(4);
  const vorher = frage(api, encodeAddress(SPV_FEHLT));
  assert.ok(verifyKontoBeweis(vorher.body, { address: encodeAddress(SPV_FEHLT) }).ok);
  assert.equal(vorher.body.included, false);
  // Block 4 geht an SPV_FEHLT: danach Einschluss an Hoehe 4.
  const g = mineBlock({ height: 4, prevHash: chain.tip()!.hash, state, params: P, miner: SPV_FEHLT,
    timestamp: 1_788_912_000n + 4n * P.targetBlockTime, extra: 'spv' });
  assert.ok(chain.accept(g.body).ok);
  const nachher = frage(api, encodeAddress(SPV_FEHLT));
  const v = verifyKontoBeweis(nachher.body, { address: encodeAddress(SPV_FEHLT), height: 4 });
  assert.ok(v.ok && v.included && v.balance > 0n);
  // Leere Kette: 404.
  const leer = baueSpvKette(0);
  assert.equal(frage(leer.api, encodeAddress(SPV_R)).status, 404);
  leer.store.close();
  store.close();
});

// ------------------------------------------- Befunde aus der Codex-Pruefung

test('Befund 1: verifyKontoBeweis verlangt die erfragte Adresse', () => {
  const { api, store } = baueSpvKette(3);
  const body = frage(api, encodeAddress(SPV_R)).body;
  for (const ex of [undefined, {}, { height: 2 }, { blockHash: store.mainAt(2)!.hash }]) {
    assert.deepEqual(verifyKontoBeweis(body, ex), { ok: false, reason: 'address_erwartet' }, zeig(ex));
  }
  assert.ok(verifyKontoBeweis(body, { address: encodeAddress(SPV_R) }).ok);
  assert.ok(verifyKontoBeweis(body, { rawAddress: SPV_R }).ok);
  assert.deepEqual(verifyKontoBeweis(body, { rawAddress: SPV_M.addressRaw }), { ok: false, reason: 'address_erwartet' });
  store.close();
});

test('Befund 2: fehlende oder falsche Marke sperrt das Bauintervall nicht', () => {
  const uhr = 7_000_000;                                  // Uhr steht still: jeder echte Bau sperrt
  const { api, store } = baueSpvKette(3, { readApi: { jetzt: () => uhr } });
  const adr = encodeAddress(SPV_M.addressRaw);
  const b0 = store.mainAt(0)!;
  const marke = store.getSnapshot(b0.hash)!;
  assert.ok(marke);

  // Marke fehlt: 422, mehrfach, und danach geht der Bau sofort.
  store.dropSnapshotsAbove(-1);
  assert.equal(frage(api, adr, '0').status, 422);
  assert.equal(frage(api, adr, '0').body.error, 'hoehe_nicht_verfuegbar');
  assert.equal((api as any).letzterMarkenBau, -Infinity, 'kein Stempel ohne Marke');

  // Marke mit falscher Hoehe unter dem Hash: ebenfalls kein Stempel.
  store.putSnapshot({ ...marke, height: 1 });
  assert.equal(frage(api, adr, '0').status, 422);
  assert.equal((api as any).letzterMarkenBau, -Infinity, 'kein Stempel bei falscher Marke');

  // putSnapshot aendert bei bestehendem Hash nur die Konten -- darum erst entfernen.
  store.dropSnapshotsAbove(-1);
  store.putSnapshot(marke);
  const r = frage(api, adr, '0');
  assert.equal(r.status, 200, zeig(r.body));
  assert.ok(verifyKontoBeweis(r.body, { address: adr, height: 0 }).ok);
  assert.equal((api as any).letzterMarkenBau, uhr, 'erst der echte Bau stempelt');
  store.close();
});

test('Befund 3: zu grosse Marke wird vor dem vollen Laden abgefangen', () => {
  const { api, store } = baueSpvKette(3, { readApi: { beweisMarkeMaxKonten: 0 } });
  const adr = encodeAddress(SPV_M.addressRaw);
  const b0 = store.mainAt(0)!;

  // ChainStore.snapshotKopf zaehlt, ohne zu laden.
  assert.deepEqual(store.snapshotKopf(b0.hash), { height: 0, konten: 1 });
  assert.equal(store.snapshotKopf(new Uint8Array(32)), null);

  let geladen = 0, gezaehlt = 0;
  const laden = store.getSnapshot.bind(store), zaehlen = store.snapshotKopf.bind(store);
  store.getSnapshot = (h: Uint8Array) => { geladen++; return laden(h); };
  store.snapshotKopf = (h: Uint8Array) => { gezaehlt++; return zaehlen(h); };

  for (let i = 0; i < 3; i++) {
    const r = frage(api, adr, '0');
    assert.equal(r.status, 422);
    assert.equal(r.body.detail, 'Zustandsmarke zu gross.');
  }
  assert.equal(geladen, 0, 'getSnapshot (voller Parse) nie aufgerufen');
  assert.equal(gezaehlt, 1, 'als zu gross gemerkt, nur einmal gezaehlt');
  assert.equal((api as any).letzterMarkenBau, -Infinity, 'kein Stempel');

  // Groessere Marke: Zaehlung stimmt; unlesbares JSON gilt als nicht vorhanden.
  const marke = laden(b0.hash)!;
  const viele = Array.from({ length: 5 }, (_, i) => [toHex(new Uint8Array(20).fill(i + 1)), { balance: 1n, nonce: 0n }] as [string, { balance: bigint; nonce: bigint }]);
  store.putSnapshot({ ...marke, accounts: viele });
  assert.deepEqual(zaehlen(b0.hash), { height: 0, konten: 5 });
  (store as any).db.prepare('UPDATE snapshots SET accounts = ? WHERE hash = ?').run('[["ab",', b0.hash);
  assert.equal(zaehlen(b0.hash), null);
  store.close();
});

// --------------------------------------- Feinheiten aus der zweiten Pruefung

test('Feinheit 1: erwartete Adresse und Rohform streng -- Typen, Leere, Rohform, Widerspruch', () => {
  const { api, store } = baueSpvKette(3);
  const body = frage(api, encodeAddress(SPV_R)).body;
  const adresse = encodeAddress(SPV_R);
  const nein = (ex: unknown, grund = 'address_erwartet') =>
    assert.deepEqual(verifyKontoBeweis(body, ex as any), { ok: false, reason: grund }, zeig(ex));

  // Adresse: leer, falscher Typ, nicht dekodierbar, falsches Praefix.
  for (const address of ['', 123, null, {}, 'ysr1kaputt', encodeAddress(SPV_R, 'rysr'), ' ' + adresse]) nein({ address });
  // Rohform: leer, falsche Laenge, Version-1-Laenge mit falschem Versionsbyte, kein Uint8Array.
  const v1falsch = new Uint8Array(33); v1falsch[0] = 2;
  for (const rawAddress of [new Uint8Array(0), new Uint8Array(19), new Uint8Array(21), v1falsch,
                            Array.from(SPV_R), toHex(SPV_R), null]) nein({ rawAddress });
  // Beide angegeben: muessen dieselbe Adresse sein.
  assert.ok(verifyKontoBeweis(body, { address: adresse, rawAddress: SPV_R }).ok);
  nein({ address: adresse, rawAddress: SPV_M.addressRaw });
  nein({ address: encodeAddress(SPV_M.addressRaw), rawAddress: SPV_R });
  nein({ address: adresse, rawAddress: new Uint8Array(19) });
  nein({ address: '', rawAddress: SPV_R });
  // Erwartung selbst kein Objekt.
  for (const ex of [null, 'x', [adresse]]) nein(ex);
  // Optionale Felder ebenso streng.
  for (const blockHash of [new Uint8Array(31), toHex(store.mainAt(2)!.hash), null]) nein({ address: adresse, blockHash }, 'block_hash_erwartet');
  for (const height of [-1, 1.5, '2', NaN, null]) nein({ address: adresse, height }, 'hoehe_erwartet');
  // Die Rohform wird kopiert: spaeteres Aendern des Arrays beeinflusst nichts.
  const roh = SPV_R.slice();
  assert.ok(verifyKontoBeweis(body, { rawAddress: roh }).ok);
  store.close();
});

test('Feinheit 2: fehlende/ungueltige Marke liefert 422 auch waehrend der Drosselung; Stempel erst nach Bau', () => {
  let uhr = 9_000_000;
  const { api, store } = baueSpvKette(3, { readApi: { jetzt: () => uhr } });
  const adr = encodeAddress(SPV_M.addressRaw);
  const b0 = store.mainAt(0)!;
  const marke = store.getSnapshot(b0.hash)!;
  const intern = api as any;
  const vergiss = () => { intern.markenBaeume.clear(); intern.markenKopf.clear(); };

  // Ein echter Bau: Stempel gesetzt, Drosselung aktiv.
  assert.equal(frage(api, adr, '0').status, 200);
  assert.equal(intern.letzterMarkenBau, uhr);
  vergiss();

  // Marke fehlt -- waehrend der Drosselung: 422, nicht 503.
  store.dropSnapshotsAbove(-1);
  let r = frage(api, adr, '0');
  assert.equal(r.status, 422, zeig(r.body));
  assert.equal(r.body.error, 'hoehe_nicht_verfuegbar');

  // Marke mit falscher Hoehe bzw. kein Array: ebenfalls 422.
  store.putSnapshot({ ...marke, height: 1 });
  assert.equal(frage(api, adr, '0').status, 422);
  store.dropSnapshotsAbove(-1);
  store.putSnapshot(marke);
  (store as any).db.prepare('UPDATE snapshots SET accounts = ? WHERE hash = ?').run('{"a":1}', b0.hash);
  assert.equal(frage(api, adr, '0').status, 422);

  // Gute Marke, aber gedrosselt: jetzt (und nur jetzt) 503.
  store.dropSnapshotsAbove(-1);
  store.putSnapshot(marke);
  r = frage(api, adr, '0');
  assert.equal(r.status, 503);
  assert.equal(r.body.error, 'beschaeftigt');

  // Scheitert das Laden nach bestandener Vorpruefung, wird nicht gestempelt.
  uhr += 5_000;
  const stempelVorher = intern.letzterMarkenBau;
  const laden = store.getSnapshot.bind(store);
  store.getSnapshot = () => { throw new Error('Ablage kaputt'); };
  assert.equal(frage(api, adr, '0').status, 422);
  assert.equal(intern.letzterMarkenBau, stempelVorher, 'kein Stempel ohne Bau');
  store.getSnapshot = laden;

  // Danach baut er sofort -- und stempelt erst jetzt.
  r = frage(api, adr, '0');
  assert.equal(r.status, 200, zeig(r.body));
  assert.equal(intern.letzterMarkenBau, uhr);
  assert.ok(verifyKontoBeweis(r.body, { address: adr, height: 0 }).ok);
  store.close();
});

test('Feinheit 3: snapshotKopf -- JSON, das kein Array ist, gilt nicht als 0 Konten', () => {
  const { api, store } = baueSpvKette(3);
  const b0 = store.mainAt(0)!;
  const setze = (json: string) =>
    (store as any).db.prepare('UPDATE snapshots SET accounts = ? WHERE hash = ?').run(json, b0.hash);

  for (const json of ['{}', '{"a":[1,2]}', '5', '"[]"', 'null', 'true']) {
    setze(json);
    assert.equal(store.snapshotKopf(b0.hash), null, json);
  }
  setze('[]');
  assert.deepEqual(store.snapshotKopf(b0.hash), { height: 0, konten: 0 }, 'leeres Array ist lesbar');
  setze('[["ab","1","0"],["cd","2","0"]]');
  assert.deepEqual(store.snapshotKopf(b0.hash), { height: 0, konten: 2 });

  // Ueber den Endpunkt: ein Objekt als Marke ergibt 422, kein Laden.
  setze('{}');
  let geladen = 0;
  const laden = store.getSnapshot.bind(store);
  store.getSnapshot = (h: Uint8Array) => { geladen++; return laden(h); };
  const r = frage(api, encodeAddress(SPV_M.addressRaw), '0');
  assert.equal(r.status, 422);
  assert.equal(r.body.error, 'hoehe_nicht_verfuegbar');
  assert.equal(geladen, 0);
  store.close();
});
