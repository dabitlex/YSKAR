/**
 * Header-Kette (SPV, Phase 2): core/kopfKette.ts (Anker, Anhaengen),
 * GET /headers in der ReadApi, die Testvektoren fuer die Kotlin-Wallet
 * und echte Mainnet-Header um die Fassungsgrenzen.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { ankerLaenge, ankerPruefen, kopfAnhaengen, kopfKettePruefen } from '../src/lib/core/kopfKette.ts';
import { headerHash, deserializeHeader } from '../src/lib/core/block.ts';
import { effectiveDifficulty, medianTimePast } from '../src/lib/core/difficulty.ts';
import { expectedDifficulty } from '../src/lib/core/validate.ts';
import { decodeDifficulty, floorDifficulty } from '../src/lib/core/params.ts';
import { MAINNET, REGTEST_V6 } from '../src/lib/core/networks.ts';
import { fromHex, toHex } from '../src/lib/core/codec.ts';
import { KOEPFE_FORMAT, KOEPFE_MAX } from '../src/lib/node/fullnode/ReadApi.ts';
import { baueSpvKette } from './helpers/spvKette.ts';
import { KOPF_VEKTOREN_FORMAT } from './helpers/spvKopfVektoren.ts';

const V = JSON.parse(readFileSync(new URL('./fixtures/spv-kopf-vektoren.json', import.meta.url), 'utf8'));
const M = JSON.parse(readFileSync(new URL('./fixtures/spv-kopf-mainnet.json', import.meta.url), 'utf8'));
/** JSON mit BigInt -- fuer Fehlermeldungen. */
const j = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
const netzVon = (name: string) => (name === MAINNET.network ? MAINNET : REGTEST_V6);

// ------------------------------------------------------------ Vektoren

test('Kopf-Vektoren: Einzelrechnungen stimmen mit dem Kern ueberein', () => {
  assert.equal(V.format, KOPF_VEKTOREN_FORMAT);
  for (const d of V.funktionen.decode) {
    let wert: string;
    try { wert = decodeDifficulty(d.feld, d.height).toString(); } catch { wert = 'unlesbar'; }
    assert.equal(wert, d.wert, `decode ${d.feld} @${d.height}`);
  }
  for (const f of V.funktionen.floor) assert.equal(floorDifficulty(BigInt(f.v)).toString(), f.f);
  for (const l of V.funktionen.lwma) {
    const t = l.timings.map(([d, s]: [string, string]) => ({ difficulty: BigInt(d), solveSeconds: BigInt(s) }));
    assert.equal(expectedDifficulty(t, netzVon(l.netz)).toString(), l.next);
  }
  for (const e of V.funktionen.notfall) {
    assert.equal(effectiveDifficulty(BigInt(e.base), BigInt(e.elapsed), MAINNET).toString(), e.eased);
  }
  for (const m of V.funktionen.median) assert.equal(medianTimePast(m.zeiten.map(BigInt)).toString(), m.median);
  // Die Vektoren muessen Faelle enthalten, die etwas pruefen.
  assert.ok(V.funktionen.decode.some((d: { wert: string }) => d.wert === 'unlesbar'));
  assert.ok(V.funktionen.lwma.some((l: { timings: unknown[] }) => l.timings.length === 0));
  assert.ok(V.funktionen.notfall.some((e: { base: string; eased: string }) => e.base !== e.eased));
});

test('Kopf-Vektoren: Regtest-Kette mit Notfallblock wird angenommen, jede Faelschung mit ihrem Grund abgelehnt', () => {
  const p = REGTEST_V6;
  const jetzt = BigInt(V.jetzt);
  const a = ankerPruefen(V.kette.anker.map(fromHex), fromHex(V.kette.ankerHash), p);
  assert.ok(a.ok, j(a));
  const r = kopfKettePruefen(a.stand, V.kette.neu.map(fromHex), jetzt, p);
  assert.ok(r.ok, j(r.ok ? '' : { i: r.index, g: r.grund, d: r.detail }));
  assert.equal(toHex(r.stand.tipHash), V.kette.tipHash);
  assert.equal(r.stand.koepfe.at(-1)!.height, V.kette.tipHeight);
  assert.equal(r.stand.arbeitSeitAnker.toString(), V.kette.arbeitSeitAnker);

  // Der Notfallblock liegt UNTER der regulaeren Difficulty.
  const koepfe = [...V.kette.anker, ...V.kette.neu].map((h: string) => deserializeHeader(fromHex(h)));
  assert.ok(koepfe.some((h, i) => i > 0 && h.timestamp - koepfe[i - 1].timestamp > 1800n));

  assert.ok(kopfAnhaengen(r.stand, fromHex(V.gueltigerFolgekopf), jetzt, p).ok);
  const gruende = new Set<string>();
  for (const f of V.falsch) {
    const e = kopfAnhaengen(r.stand, fromHex(f.kopf), jetzt, p);
    assert.equal(e.ok, false, f.name);
    assert.equal(!e.ok && e.grund, f.grund, f.name);
    if (f.detail) assert.equal(!e.ok && e.detail, f.detail, f.name);
    gruende.add(f.grund);
  }
  for (const g of ['pow_failed', 'bad_version', 'higher_revision', 'height', 'prev_hash', 'timestamp', 'difficulty']) {
    assert.ok(gruende.has(g), `kein Vektor fuer ${g}`);
  }
});

test('Mainnet: echte Header um 6.000, 7.000 und 10.000 und ein juengerer Abschnitt -- angenommen, Hash und Arbeit stimmen', () => {
  const jetzt = BigInt(M.jetzt);
  assert.ok(M.segmente.length >= 4);
  for (const s of M.segmente) {
    assert.equal(s.anker.length, ankerLaenge(MAINNET));
    const a = ankerPruefen(s.anker.map(fromHex), fromHex(s.ankerHash), MAINNET);
    assert.ok(a.ok, j(a));
    const r = kopfKettePruefen(a.stand, s.neu.map(fromHex), jetzt, MAINNET);
    assert.ok(r.ok, `Abschnitt bis ${s.tipHeight}: ${r.ok ? '' : r.grund + ' ' + r.index}`);
    assert.equal(toHex(r.stand.tipHash), s.tipHash);
    assert.equal(r.stand.arbeitSeitAnker.toString(), s.arbeitSeitAnker);

    // Mit falscher Uhr (Header aus der Zukunft) faellt derselbe Abschnitt durch.
    const fruehe = kopfKettePruefen(a.stand, s.neu.map(fromHex), 1_000_000_000n, MAINNET);
    assert.equal(fruehe.ok, false);
    assert.equal(!fruehe.ok && fruehe.grund, 'timestamp');
  }
});

test('ankerPruefen: falscher Hash, Luecke, falsche Laenge, unlesbar', () => {
  const s = M.segmente[0];
  const anker: Uint8Array[] = s.anker.map(fromHex);
  const hash = fromHex(s.ankerHash);
  assert.ok(ankerPruefen(anker, hash).ok);
  const fremd = hash.slice(); fremd[0] ^= 1;
  assert.deepEqual(ankerPruefen(anker, fremd), { ok: false, grund: 'anker_hash' });
  assert.deepEqual(ankerPruefen(anker.slice(1), hash), { ok: false, grund: 'laenge' });
  assert.deepEqual(ankerPruefen([...anker.slice(0, 10), ...anker.slice(11)], hash), { ok: false, grund: 'height' });
  const vertauscht = anker.slice(); vertauscht[5] = fromHex(M.segmente[1].anker[5]);
  assert.equal(ankerPruefen(vertauscht, hash).ok, false);
  assert.deepEqual(ankerPruefen([...anker.slice(0, 46), anker[46].slice(0, 135)], hash), { ok: false, grund: 'unlesbar' });
  assert.deepEqual(ankerPruefen([], hash), { ok: false, grund: 'leer' });
  // Mitten in der Kette (nicht ab Genesis) darf der Anker nicht kuerzer sein.
  assert.deepEqual(ankerPruefen(anker.slice(-5), hash), { ok: false, grund: 'laenge' });
});

test('kopfAnhaengen: falsche Laenge und Muell -- abgelehnt, wirft nicht', () => {
  const s = M.segmente[3];
  const a = ankerPruefen(s.anker.map(fromHex), fromHex(s.ankerHash));
  assert.ok(a.ok);
  const jetzt = BigInt(M.jetzt);
  assert.equal(kopfAnhaengen(a.stand, new Uint8Array(135), jetzt).ok, false);
  assert.equal(kopfAnhaengen(a.stand, new Uint8Array(136), jetzt).ok, false);
  assert.equal(kopfAnhaengen(a.stand, 'kein header' as unknown as Uint8Array, jetzt).ok, false);
  // Der Stand haelt hoechstens ankerLaenge Header.
  const r = kopfKettePruefen(a.stand, s.neu.map(fromHex), jetzt);
  assert.ok(r.ok && r.stand.koepfe.length === ankerLaenge(MAINNET));
});

// ------------------------------------------------------------ Endpunkt

function frage(api: ReturnType<typeof baueSpvKette>['api'], q: string) {
  const r = api.behandle('GET', '/headers', new URLSearchParams(q));
  assert.ok(r);
  return r as { status: number; body: any };
}

test('GET /headers: rohe Header der aktiven Kette, Grenzen und Fehler', () => {
  const { api, chain, store, P } = baueSpvKette(60);
  const tip = chain.tip()!;

  const alle = frage(api, '');
  assert.equal(alle.status, 200);
  assert.equal(alle.body.format, KOEPFE_FORMAT);
  assert.equal(alle.body.from, 0);
  assert.equal(alle.body.tip, tip.height);
  assert.equal(alle.body.tipHash, toHex(tip.hash));
  assert.equal(alle.body.headers.length, 60);
  for (let h = 0; h < 60; h++) {
    const b = store.mainAt(h)!;
    const kopf = fromHex(alle.body.headers[h]);
    assert.equal(kopf.length, 136);
    assert.equal(toHex(headerHash(deserializeHeader(kopf))), toHex(b.hash), `Hoehe ${h}`);
  }

  // Ein Client prueft die gelieferte Kette ab Genesis selbst.
  const roh: Uint8Array[] = alle.body.headers.map(fromHex);
  const a = ankerPruefen(roh.slice(0, 1), store.mainAt(0)!.hash, P);
  assert.ok(a.ok);
  const r = kopfKettePruefen(a.stand, roh.slice(1), 2_000_000_000n, P);
  assert.ok(r.ok, j(r.ok ? '' : r));
  assert.equal(toHex(r.stand.tipHash), toHex(tip.hash));

  const teil = frage(api, 'from=10&count=5');
  assert.equal(teil.status, 200);
  assert.deepEqual(teil.body.headers, alle.body.headers.slice(10, 15));
  assert.equal(frage(api, 'from=58&count=100').body.headers.length, 2);
  assert.deepEqual(frage(api, 'from=60').body.headers, []);
  assert.deepEqual(frage(api, 'from=999999').body.headers, []);
  assert.equal(frage(api, `from=0&count=${KOEPFE_MAX * 10}`).body.headers.length, 60);

  for (const q of ['from=-1', 'from=1.5', 'from=abc', 'from=01', 'from=99999999999']) {
    assert.equal(frage(api, q).status, 400, q);
    assert.equal(frage(api, q).body.error, 'bad_from', q);
  }
  for (const q of ['count=0', 'count=-3', 'count=x', 'count=007']) {
    assert.equal(frage(api, q).status, 400, q);
    assert.equal(frage(api, q).body.error, 'bad_count', q);
  }
  assert.equal(api.behandle('POST', '/headers', new URLSearchParams()), null);
});

test('GET /headers: hoechstens KOEPFE_MAX je Abruf', () => {
  assert.equal(KOEPFE_MAX, 2000);
  const { store } = baueSpvKette(5);
  // Die Grenze greift in der Datenbank: mainHeaders liest nur den Bereich.
  assert.equal(store.mainHeaders(0, 2).length, 3);
  assert.equal(store.mainHeaders(3, 100).length, 2);
  assert.equal(store.mainHeaders(10, 20).length, 0);
});
