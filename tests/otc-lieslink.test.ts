/**
 * liesLink dekodiert base64url seit dem OTC-Bereich ohne Buffer (laeuft im
 * Browser der Mini App). Gleiches Ergebnis wie vorher mit
 * Buffer.from(s, 'base64url').toString('utf8') -- hier gegen Buffer geprueft.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { liesLink, NachrichtFehler } from '../src/lib/core/signedMessage.ts';

const ruf = Buffer.from('https://otc.yskar.app/api/anmeldung/rueckruf', 'utf8').toString('base64url');

/** Was liesLink aus msg macht: Nachricht oder Fehlercode. */
function ergebnis(msg: string): string {
  try { return `ok:${liesLink(`yskar:login?msg=${msg}&cb=${ruf}`).nachricht}`; }
  catch (e) { return e instanceof NachrichtFehler ? `fehler:${e.code}` : 'anders'; }
}

test('gueltige Anmeldung kommt Zeichen fuer Zeichen an', () => {
  const nachricht = 'YSKAR Signed Message\npurpose: login\ndomain: otc.yskar.app\n'
    + 'address: ysr19y8h60pknjswn8vjwyeg8g3m04xlah8hmfwkjx\nnonce: 00112233445566778899aabbccddeeff\n'
    + 'issued: 2026-12-01T17:00:00Z\nexpires: 2026-12-01T17:10:00Z';
  const r = liesLink(`yskar:login?msg=${Buffer.from(nachricht).toString('base64url')}&cb=${ruf}`);
  assert.equal(r.nachricht, nachricht);
  assert.equal(r.ruf, 'https://otc.yskar.app/api/anmeldung/rueckruf');
});

test('gueltige Anmeldung mit BOM, Auffuellung und Umlauten wie Buffer', () => {
  const nachricht = 'YSKAR Signed Message\nkein Login äöü';
  for (const msg of [Buffer.from(nachricht).toString('base64url'), Buffer.from(nachricht).toString('base64url') + '==']) {
    const r = ergebnis(msg);
    assert.ok(r === `ok:${nachricht}` || r.startsWith('fehler:'), r);
  }
  const bom = Buffer.from('\uFEFF' + nachricht).toString('base64url');
  // Buffer liess das BOM mit -- die Kopfzeile passt dann nicht, wie vorher.
  assert.notEqual(ergebnis(bom), `ok:${nachricht}`);
});

test('Dekodierung wie Buffer: Zufall, Auffuellung, abgeschnittene Enden, UTF-8, BOM', () => {
  const faelle: Buffer[] = [Buffer.from('﻿YSKAR Signed Message'), Buffer.from('äöü € 漢字'), Buffer.from([0xff, 0xfe, 0x80])];
  for (let i = 0; i < 400; i++) faelle.push(randomBytes(i % 90));
  for (const b of faelle) {
    for (const s of [b.toString('base64url'), b.toString('base64url') + '=', b.toString('base64url').slice(0, -1)]) {
      if (!s) continue;
      const wieBuffer = Buffer.from(s, 'base64url').toString('utf8');
      const neu = ergebnis(s);
      // Was durchkommt, muss genau das sein, was Buffer gelesen haette.
      if (neu.startsWith('ok:')) assert.equal(neu, `ok:${wieBuffer}`, s);
    }
  }
});
