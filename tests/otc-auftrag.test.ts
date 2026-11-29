/**
 * OTC-Auftraege in der Mini App -- dieselben Faelle wie AuftragTest,
 * AuftragJsonTest und TauschbuchTest der YSKAR Wallet 3.1.
 *
 * Grundlage ist Fall 0 aus otc-vergleichswerte.json (byte-gleich mit der
 * Datei in yskar-otc und der Wallet). Einloesen und Zurueckholen muessen
 * hier Byte fuer Byte dieselbe Transaktion ergeben wie dort.
 *
 * Schluessel: nur die oeffentlichen BIP39-Testvektoren.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keypairFromMnemonic, seedFromMnemonic, verifySignature } from '../src/lib/core/wallet.ts';
import { fromHex, toHex } from '../src/lib/core/codec.ts';
import {
  lesen, textBase64url, base64urlText, hashNachricht, hashUnterschreiben, sperrenPruefen, einloesenBauen,
  zurueckBauen, geheimnisFuer, unterschreiben, bestaetigungen, mitGebuehr, gebuehrFuer, istOtcCode,
  istAnmeldeCode, rueckrufErlaubt, type Fehler, type Gelesen, type Lesung, type Skriptkonto,
} from '../src/lib/otc/auftrag.ts';
import { flachLesen, MAX_ZEICHEN } from '../src/lib/otc/json.ts';
import { geheimnisAusWoertern } from '../src/lib/otc/geheimnis.ts';
import * as buchFn from '../src/lib/otc/tauschbuch.ts';
import { uebergabeAusStart } from '../src/lib/otc/netz.ts';

const fall = JSON.parse(readFileSync(new URL('./fixtures/otc-vergleichswerte.json', import.meta.url), 'utf8'))[0];
const k = keypairFromMnemonic(fall.kaeuferWoerter);
const v = keypairFromMnemonic(fall.verkaeuferWoerter);
const kSeed = seedFromMnemonic(fall.kaeuferWoerter);
const jetzt = Date.parse('2026-11-22T12:00:00Z');
const cb = 'https://otc.yskar.app/api/tausch/hash';

type D = Record<string, string | number>;

/** JSON-Text in fester Reihenfolge -- Zahlen als Zahl, Text als Text. */
function json(d: D): string {
  return `{${Object.entries(d).map(([a, b]) => `${JSON.stringify(a)}:${typeof b === 'number' ? b : JSON.stringify(b)}`).join(',')}}`;
}
function code(art: string, d: D | string, rueckruf?: string, ver = '1'): string {
  let s = `yskar:otc?v=${ver}&auftrag=${art}&d=${textBase64url(typeof d === 'string' ? d : json(d))}`;
  if (rueckruf !== undefined) s += `&cb=${textBase64url(rueckruf)}`;
  return s;
}
function sperrDaten(n: number | null = 72): D {
  const d: D = {
    kennung: fall.tauschKennung, kaeufer: fall.kaeuferPub, verkaeufer: fall.verkaeuferPub, hash: fall.hash,
    frist: fall.frist, schluss: fall.schluss,
  };
  if (n !== null) d.n = n;
  d.ysr = fall.einloesen.betrag;
  d.skriptAdresse = fall.skriptAdresse;
  return d;
}
const sperrenDaten = (): D => ({ ...sperrDaten(), gegen: 'USDC', gegenMenge: '12.5', gegenSperre: '0xabc123' });
const hashDaten = (): D => ({
  kennung: fall.tauschKennung, adresse: k.address, ysr: '15000000000', gegen: 'BTC', gegenMenge: '0.0004',
  ablauf: '2026-11-22T12:10:00Z',
});

const alsK = (t: string) => lesen(t, k.address, jetzt);
const alsV = (t: string) => lesen(t, v.address, jetzt);
const fehler = (l: Lesung): Fehler | null => (l.ok ? null : l.fehler);
function ok<A extends Gelesen['art']>(l: Lesung, art: A): Extract<Gelesen, { art: A }> {
  assert.ok(l.ok, `abgelehnt: ${fehler(l)}`);
  assert.equal(l.auftrag.art, art);
  return l.auftrag as Extract<Gelesen, { art: A }>;
}

// ------------------------------------------------------------ Grundlagen

test('Fall 0 passt zu den Schluesseln der Testwoerter', () => {
  assert.equal(toHex(k.publicKey), fall.kaeuferPub);
  assert.equal(toHex(v.publicKey), fall.verkaeuferPub);
  const g = geheimnisAusWoertern(fall.kaeuferWoerter, fromHex(fall.tauschKennung));
  assert.equal(toHex(g.x), fall.geheimnis);
  assert.equal(toHex(g.h), fall.hash);
});

test('base64url wie die Wallet: ohne Auffuellung, streng, ungueltiges UTF-8 ist ein Fehler', () => {
  for (const s of ['', 'a', 'äöü €', 'YSKAR Signed Message\npurpose: x', '{"a":1}'.repeat(30)]) {
    assert.equal(base64urlText(textBase64url(s)), s);
    assert.equal(textBase64url(s), Buffer.from(s, 'utf8').toString('base64url'));
  }
  assert.equal(base64urlText('ab='), null);       // Auffuellung gehoert nicht dazu
  assert.equal(base64urlText('abcde'), null);     // Laenge % 4 == 1
  assert.equal(base64urlText('a+b/'), null);      // kein base64url
  assert.equal(base64urlText(textBase64url('x').slice(0, 1) + '_8'), null); // 0xff... kein UTF-8
});

test('Codes erkennen', () => {
  assert.ok(istOtcCode(' yskar:otc?v=1'));
  assert.ok(istOtcCode('YSKAR://OTC?v=1'));
  assert.ok(!istOtcCode('yskar:login?msg=a'));
  assert.ok(istAnmeldeCode('yskar:login?msg=a&cb=b'));
  assert.ok(!istAnmeldeCode('ysr1abc'));
});

test('Rueckruf nur https an otc.yskar.app', () => {
  assert.equal(rueckrufErlaubt(cb), null);
  assert.equal(rueckrufErlaubt('http://otc.yskar.app/x'), 'RUECKRUF');
  assert.equal(rueckrufErlaubt('https://otc.yskar.app:444/x'), 'RUECKRUF');
  assert.equal(rueckrufErlaubt('https://u@otc.yskar.app/x'), 'RUECKRUF');
  assert.equal(rueckrufErlaubt('https://lab.yskar.app/x'), 'RUECKRUF_HOST');
  assert.equal(rueckrufErlaubt('https://otc.yskar.app.boese.example/x'), 'RUECKRUF_HOST');
});

// ------------------------------------------------------------------ hash

test('hash gibt nur den Fingerabdruck heraus', () => {
  const a = ok(alsK(code('hash', hashDaten(), cb)), 'hash');
  assert.equal(a.ysr, 15_000_000_000n);
  const n = hashNachricht(a, kSeed);
  assert.equal(n, 'YSKAR Signed Message\npurpose: otc-hash\ndomain: otc.yskar.app\n'
    + `address: ${k.address}\nswap: ${fall.tauschKennung}\nhash: ${fall.hash}\nexpires: 2026-11-22T12:10:00Z`);
  assert.ok(!n.includes(fall.geheimnis));
  const e = hashUnterschreiben(code('hash', hashDaten(), cb), kSeed, k, jetzt);
  assert.ok(e.ok);
  assert.equal(e.signiert.message, n);
  assert.equal(e.signiert.address, k.address);
  assert.ok(verifySignature(fromHex(e.signiert.signature), new TextEncoder().encode(n), k.publicKey));
  assert.ok(!JSON.stringify(e.signiert).includes(fall.geheimnis));
  // Unmittelbar vor dem Unterschreiben neu gelesen: abgelaufen ist abgelaufen.
  const spaet = hashUnterschreiben(code('hash', hashDaten(), cb), kSeed, k, Date.parse('2026-11-22T12:10:00Z'));
  assert.deepEqual(spaet, { ok: false, fehler: 'ABGELAUFEN' });
});

test('hash: Ablehnungen wie in der Wallet', () => {
  const mit = (p: Partial<D>) => ({ ...hashDaten(), ...p }) as D;
  assert.equal(fehler(alsV(code('hash', hashDaten(), cb))), 'ADRESSE_FREMD');
  assert.equal(fehler(alsK(code('hash', hashDaten()))), 'RUECKRUF');
  assert.equal(fehler(alsK(code('hash', hashDaten(), 'http://otc.yskar.app/x'))), 'RUECKRUF');
  assert.equal(fehler(alsK(code('hash', hashDaten(), 'https://lab.yskar.app/x'))), 'RUECKRUF_HOST');
  assert.equal(fehler(alsK(code('hash', hashDaten(), 'https://otc.yskar.app.boese.example/x'))), 'RUECKRUF_HOST');
  assert.equal(fehler(alsK(code('hash', mit({ ablauf: '2026-11-22T12:00:00Z' }), cb))), 'ABGELAUFEN');
  assert.equal(fehler(alsK(code('hash', mit({ ablauf: '2026-11-22T12:15:01Z' }), cb))), 'ZU_LANGE');
  assert.equal(fehler(alsK(code('hash', mit({ ablauf: '2026-02-30T12:05:00Z' }), cb))), 'DATEN');
  assert.equal(fehler(alsK(code('hash', mit({ ablauf: '2026-11-22T24:00:00Z' }), cb))), 'DATEN');
  assert.equal(fehler(alsK(code('hash', mit({ gegen: 'ETH' }), cb))), 'DATEN');
  assert.equal(fehler(alsK(code('hash', mit({ extra: 1 }), cb))), 'DATEN');
  assert.equal(fehler(alsK(code('hash', mit({ ysr: '0' }), cb))), 'BETRAG');
  assert.equal(fehler(alsK(code('hash', mit({ ysr: '1.5' }), cb))), 'BETRAG');
  assert.equal(fehler(alsK(code('hash', mit({ ysr: '9223372036854775808' }), cb))), 'BETRAG');
  assert.equal(fehler(alsK(code('hash', hashDaten(), cb, '2'))), 'VERSION');
  assert.equal(fehler(alsK(code('bezahlen', hashDaten(), cb))), 'ART');
  assert.equal(fehler(alsK('yskar:login?msg=a&cb=b')), 'FORMAT');
  assert.equal(fehler(alsK(code('hash', hashDaten(), cb) + '&v=1')), 'FORMAT');
  assert.equal(fehler(alsK(code('hash', hashDaten(), cb) + '&x=1')), 'FORMAT');
  assert.equal(fehler(alsK('yskar:otc?v=1&auftrag=hash&d=%zz')), 'FORMAT');
});

// --------------------------------------------------------------- sperren

test('sperren nur fuer den Verkaeufer', () => {
  const a = ok(alsV(code('sperren', sperrenDaten())), 'sperren');
  assert.equal(a.sperre.skriptAdresse, fall.skriptAdresse);
  assert.equal(a.n, 72n);
  assert.equal(fehler(alsK(code('sperren', sperrenDaten()))), 'NICHT_BETEILIGT');
});

test('sperren: Ablehnungen wie in der Wallet', () => {
  const mit = (p: Partial<D>) => ({ ...sperrenDaten(), ...p }) as D;
  const fremdeAdresse = 'ysr1p0a26fjuj2s2t8wr240e8x56k753c67x00694a5f59m2tnm2zpuest2dxr5';
  assert.equal(fehler(alsV(code('sperren', mit({ skriptAdresse: fremdeAdresse })))), 'SKRIPT');
  assert.equal(fehler(alsV(code('sperren', mit({ frist: 10_501, schluss: 10_489 })))), 'SKRIPT');
  assert.equal(fehler(alsV(code('sperren', mit({ schluss: 10_480 })))), 'FRISTEN');
  assert.equal(fehler(alsV(code('sperren', mit({ frist: 0x1_0000_0000 })))), 'FRISTEN');
  assert.equal(fehler(alsV(code('sperren', mit({ n: 5 })))), 'DATEN');
  assert.equal(fehler(alsV(code('sperren', mit({ n: 145 })))), 'DATEN');
  assert.equal(fehler(alsV(code('sperren', mit({ frist: '10500' })))), 'DATEN');
  assert.equal(fehler(alsV(code('sperren', mit({ hash: fall.hash.toUpperCase() })))), 'DATEN');
  assert.equal(fehler(alsV(code('sperren', mit({ kaeufer: fall.verkaeuferPub })))), 'DATEN');
  assert.equal(fehler(alsV(code('sperren', mit({ gegenSperre: 'a b' })))), 'DATEN');
  assert.equal(fehler(alsV(code('sperren', sperrenDaten(), cb))), 'RUECKRUF');
});

test('sperren: Zeitfenster', () => {
  const a = ok(alsV(code('sperren', sperrenDaten())), 'sperren');
  // Schluss 10488: naechster Block + 72 + 6 darf hoechstens 10488 sein.
  assert.equal(sperrenPruefen(a, 10_409), null);
  assert.equal(sperrenPruefen(a, 10_410), 'ZU_KNAPP');
  // Frist 10500: hoechstens 300 Bloecke gebunden.
  assert.equal(sperrenPruefen(a, 10_199), null);
  assert.equal(sperrenPruefen(a, 10_198), 'ZU_LANG');
});

// ------------------------------------------------------------- einloesen

const kontoMit = (guthaben: bigint, eingang = 10_400, wartend = false): Skriptkonto =>
  ({ guthaben, naechsteNonce: 0n, eingaenge: [eingang], wartend });
const vollesKonto = 15_000_000_400n;

test('einloesen wie der Kern -- Byte fuer Byte', () => {
  const a = ok(alsK(code('einloesen', sperrDaten())), 'einloesen');
  const bau = einloesenBauen(a, k.address, kontoMit(vollesKonto), 10_481, 400n, 15_000_000_000n);
  assert.ok(bau.ok, `abgelehnt: ${!bau.ok && bau.fehler}`);
  assert.equal(bau.entwurf.validUntil, fall.einloesen.validUntil);
  assert.equal(toHex(bau.entwurf.to), fall.einloesen.an);
  const x = geheimnisFuer(a, kSeed)!;
  assert.equal(toHex(x), fall.geheimnis);
  const fertig = unterschreiben(a.sperre, bau, k, x, 10_482);
  assert.equal(fertig.rohHex, fall.einloesen.roh);
  assert.equal(fertig.txidHex, fall.einloesen.txid);
  assert.equal(fertig.roh.length, bau.bytes);
});

test('einloesen: Ablehnungen wie in der Wallet', () => {
  assert.equal(fehler(alsV(code('einloesen', sperrDaten()))), 'NICHT_BETEILIGT');
  assert.equal(fehler(alsK(code('einloesen', sperrDaten(null)))), 'DATEN');
  const a = ok(alsK(code('einloesen', sperrDaten())), 'einloesen');
  const bau = (konto = kontoMit(vollesKonto), spitze = 10_481, erwartet: bigint | null = null) => {
    const b = einloesenBauen(a, k.address, konto, spitze, 400n, erwartet);
    return b.ok ? null : b.fehler;
  };
  // Anderes Konto derselben Woerter: anderes Geheimnis, passt nicht.
  assert.equal(geheimnisFuer(a, kSeed, 1), null);
  const gebaut = einloesenBauen(a, k.address, kontoMit(vollesKonto), 10_481, 400n, null);
  assert.ok(gebaut.ok);
  assert.throws(() => unterschreiben(a.sperre, gebaut, k, new Uint8Array(32), 10_482));
  assert.throws(() => unterschreiben(a.sperre, gebaut, k, null, 10_482));
  assert.equal(bau(undefined, undefined, 14_999_999_999n), 'BETRAG');
  assert.equal(bau(undefined, 10_482), 'ZU_SPAET');
  assert.equal(bau(kontoMit(vollesKonto, 10_400, true)), 'WARTEND');
  // Eingang bei 10410, Spitze 10481: 72 Bestaetigungen genuegen, 71 nicht.
  assert.equal(bau(kontoMit(vollesKonto, 10_410)), null);
  assert.equal(bau(kontoMit(vollesKonto, 10_411)), 'UNBESTAETIGT');
  assert.equal(bau({ guthaben: vollesKonto, naechsteNonce: 0n, eingaenge: [], wartend: false }), 'UNBESTAETIGT');
  assert.equal(bau(kontoMit(14_999_999_999n)), 'GUTHABEN');
});

test('Gegenprobe 4: Konsenspruefung bei der Zielhoehe', () => {
  const a = ok(alsK(code('einloesen', sperrDaten())), 'einloesen');
  const gebaut = einloesenBauen(a, k.address, kontoMit(vollesKonto), 10_481, 400n, null);
  assert.ok(gebaut.ok);
  // Nach dem Einloese-Schluss waere die Transaktion abgelaufen: nicht senden.
  assert.throws(() => unterschreiben(a.sperre, gebaut, k, geheimnisFuer(a, kSeed), 10_489), /Gegenprobe 4/);
});

// --------------------------------------------------------------- zurueck

test('zurueck wie der Kern -- Byte fuer Byte', () => {
  const a = ok(alsV(code('zurueck', sperrDaten(null))), 'zurueck');
  const frueh = zurueckBauen(a, v.address, kontoMit(vollesKonto), 10_498, 400n);
  assert.equal(frueh.ok ? null : frueh.fehler, 'ZU_FRUEH');
  const bau = zurueckBauen(a, v.address, kontoMit(vollesKonto), 10_499, 400n);
  assert.ok(bau.ok);
  assert.equal(bau.entwurf.validFrom, fall.zurueck.validFrom);
  const fertig = unterschreiben(a.sperre, bau, v, null, 10_500);
  assert.equal(fertig.rohHex, fall.zurueck.roh);
  assert.equal(fertig.txidHex, fall.zurueck.txid);
  assert.equal(fehler(alsK(code('zurueck', sperrDaten(null)))), 'NICHT_BETEILIGT');
  assert.equal(fehler(alsV(code('zurueck', sperrDaten()))), 'DATEN');
});

test('Staub wird nicht gebaut, fremder Schluessel unterschreibt nicht', () => {
  const a = ok(alsV(code('zurueck', sperrDaten(null))), 'zurueck');
  const staub = zurueckBauen(a, v.address, kontoMit(499n), 10_499, 400n);
  assert.equal(staub.ok ? null : staub.fehler, 'GUTHABEN');
  const bau = zurueckBauen(a, v.address, kontoMit(vollesKonto), 10_499, 400n);
  assert.ok(bau.ok);
  assert.throws(() => unterschreiben(a.sperre, bau, k, null, 10_500));
});

test('Bestaetigungen zaehlen den juengsten Eingang', () => {
  const konto: Skriptkonto = { guthaben: 1n, naechsteNonce: 0n, eingaenge: [100, 150, 120], wartend: false };
  assert.equal(bestaetigungen(konto, 150), 1);
  assert.equal(bestaetigungen(konto, 200), 51);
  assert.equal(bestaetigungen(konto, 149), 0);
});

test('Gebuehr: erst Groesse, dann Gebuehr fuer genau diese Groesse', () => {
  const a = ok(alsK(code('einloesen', sperrDaten())), 'einloesen');
  const markt = { mindestJeByte: '1', stufen: { normal: { fee: '999', jeByte: '1.5' } } };
  const bau = mitGebuehr(b => gebuehrFuer(markt, b, 400n), g => einloesenBauen(a, k.address, kontoMit(vollesKonto), 10_481, g, null));
  assert.ok(bau.ok);
  assert.equal(bau.entwurf.fee, BigInt(Math.ceil(1.5 * bau.bytes)));
  assert.equal(gebuehrFuer(null, 300, 400n), 400n);
  assert.equal(gebuehrFuer({ mindestJeByte: '3', stufen: { normal: { fee: '10' } } }, 300, 400n), 900n);
});

// ------------------------------------------------ strenger JSON-Leser (Regel 43)

const roh = json(sperrDaten());
const einloesen = (d: string) => alsK(code('einloesen', d));
const sperren = (d: string) => alsV(code('sperren', d));
const mehr = (d: string, feld: string) => `${d.slice(0, -1)},${feld}}`;
function ersetze(d: string, name: string, neu: string): string {
  const r = new RegExp(`"${name}":("[^"]*"|\\d+)`, 'g');
  assert.equal([...d.matchAll(r)].length, 1, `${name} steht nicht genau einmal in ${d}`);
  return d.replace(r, `"${name}":${neu}`);
}
const abgelehnt = (was: string, l: Lesung) => assert.equal(fehler(l), 'DATEN', `${was} wurde nicht mit DATEN abgelehnt`);

test('ohne Eingriff angenommen -- sonst bewiesen die Faelle unten nichts', () => {
  assert.ok(einloesen(roh).ok);
  assert.ok(sperren(json(sperrenDaten())).ok);
  assert.ok(einloesen(` \n\t${roh}\r\n `).ok);
});

test('doppelte Felder, fremde Zahlen, andere Werte, Rahmen', () => {
  abgelehnt('zweites ysr', einloesen(mehr(roh, '"ysr":"1"')));
  abgelehnt('zweites ysr beim Sperren', sperren(mehr(json(sperrenDaten()), '"ysr":"1"')));
  abgelehnt('zweites n', einloesen(mehr(roh, '"n":6')));
  abgelehnt('frist 0x', einloesen(ersetze(roh, 'frist', '0x' + fall.frist.toString(16))));
  abgelehnt('frist 0…', einloesen(ersetze(roh, 'frist', '0' + fall.frist.toString(8))));
  abgelehnt('n 0x48', einloesen(ersetze(roh, 'n', '0x48')));
  abgelehnt('n 0110', einloesen(ersetze(roh, 'n', '0110')));
  abgelehnt('n 72.0', einloesen(ersetze(roh, 'n', '72.0')));
  abgelehnt('n 7.2e1', einloesen(ersetze(roh, 'n', '7.2e1')));
  abgelehnt('frist 1e3', einloesen(ersetze(roh, 'frist', '1e3')));
  abgelehnt('frist -1', einloesen(ersetze(roh, 'frist', '-1')));
  abgelehnt('frist +', einloesen(ersetze(roh, 'frist', '+' + fall.frist)));
  abgelehnt('frist ueber Long', einloesen(ersetze(roh, 'frist', '9223372036854775808')));
  abgelehnt('frist Objekt', einloesen(ersetze(roh, 'frist', '{"a":1}')));
  abgelehnt('frist Array', einloesen(ersetze(roh, 'frist', '[10500]')));
  abgelehnt('n true', einloesen(ersetze(roh, 'n', 'true')));
  abgelehnt('n null', einloesen(ersetze(roh, 'n', 'null')));
  abgelehnt('Feld extra', einloesen(mehr(roh, '"extra":"1"')));
  abgelehnt('Text nach }', einloesen(`${roh} x`));
  abgelehnt('zwei Objekte', einloesen(`${roh}{}`));
  abgelehnt('{}', einloesen('{}'));
  const a = fall.skriptAdresse as string;
  abgelehnt('Zeilenumbruch im String', einloesen(ersetze(roh, 'skriptAdresse', `"${a.slice(0, 10)}\n${a.slice(10)}"`)));
  // y ist "y": dieselbe Adresse, anders geschrieben.
  assert.ok(a.startsWith('y'));
  assert.ok(einloesen(ersetze(roh, 'skriptAdresse', `"\\u0079${a.slice(1)}"`)).ok);
});

test('flachLesen: Form und Grenzen', () => {
  assert.equal(flachLesen('{"n":72}')!.get('n'), 72n);
  assert.deepEqual([...flachLesen('{"z":1,"a":2,"m":3}')!.keys()], ['z', 'a', 'm']);
  assert.equal(flachLesen('{"a":"\\x"}'), null);
  assert.equal(flachLesen('{"a":"\\u00g0"}'), null);
  assert.equal(flachLesen('{"a":1,}'), null);
  assert.equal(flachLesen('[]'), null);
  const rahmen = '{"s":""}'.length;
  const passt = `{"s":"${'a'.repeat(MAX_ZEICHEN - rahmen)}"}`;
  assert.equal(passt.length, MAX_ZEICHEN);
  assert.equal((flachLesen(passt)!.get('s') as string).length, MAX_ZEICHEN - rahmen);
  assert.equal(flachLesen(`{"s":"${'a'.repeat(MAX_ZEICHEN - rahmen + 1)}"}`), null);
});

// ------------------------------------------------------------- Tauschbuch

test('Kaeufer: vom hash-Auftrag bis zum neu gebauten Einloese-Auftrag', () => {
  const h = ok(alsK(code('hash', hashDaten(), cb)), 'hash');
  let buch = buchFn.merkeHash([], h, 100);
  assert.equal(buchFn.erwartetYsr(buch, fromHex(fall.tauschKennung)), 15_000_000_000n);
  assert.equal(buchFn.auftrag(buch[0]), null);
  // Zweiter hash-Auftrag mit anderem Betrag aendert nichts.
  buch = buchFn.merkeHash(buch, { ...h, ysr: 1n }, 200);
  assert.equal(buch[0].ysr, 15_000_000_000n);
  assert.equal(buch[0].gegen, 'BTC');
  const e = ok(alsK(code('einloesen', sperrDaten())), 'einloesen');
  buch = buchFn.merkeSperre(buch, e.sperre, 'kaeufer', e.n, 300, 'LTC', '1');
  assert.equal(buch.length, 1);
  assert.equal(buch[0].gegen, 'BTC');
  assert.equal(buch[0].seit, 100);
  const neu = ok(alsK(buchFn.auftrag(buch[0])!), 'einloesen');
  assert.equal(neu.sperre.skriptAdresse, fall.skriptAdresse);
  assert.equal(neu.n, 72n);
});

test('Verkaeufer bekommt den Zurueck-Auftrag; Stand und Speichern', () => {
  const s = ok(alsV(code('sperren', sperrenDaten())), 'sperren');
  let buch = buchFn.merkeSperre([], s.sperre, 'verkaeufer', null, 100, s.gegen, s.gegenMenge);
  buch = buchFn.setzeStand(buch, fall.tauschKennung, 'verkaeufer', 'gesperrt', 'aa'.repeat(32));
  assert.ok(ok(alsV(buchFn.auftrag(buch[0])!), 'zurueck'));
  assert.equal(buchFn.offen(buch).length, 1);
  const zurueck = buchFn.ausText(buchFn.alsText(buch));
  assert.equal(zurueck.length, 1);
  assert.equal(buchFn.auftrag(zurueck[0]), buchFn.auftrag(buch[0]));
  assert.equal(zurueck[0].stand, 'gesperrt');
  buch = buchFn.setzeStand(buch, fall.tauschKennung, 'verkaeufer', 'zurueck', 'bb'.repeat(32));
  assert.equal(buchFn.offen(buch).length, 0);
  assert.equal(buch[0].txid, 'bb'.repeat(32));
});

test('Tauschbuch: kaputte Zeilen fallen weg, hoechstens 50', () => {
  const s = ok(alsV(code('sperren', sperrenDaten())), 'sperren');
  const gut = JSON.parse(buchFn.alsText(buchFn.merkeSperre([], s.sperre, 'verkaeufer', null, 1)));
  assert.equal(buchFn.ausText(JSON.stringify([...gut, { kennung: 'x' }, null, { ...gut[0], rolle: 'dieb' }])).length, 1);
  assert.equal(buchFn.ausText('kein json').length, 0);
  let buch: buchFn.Eintrag[] = [];
  for (let i = 0; i < 60; i++) {
    const kennung = i.toString(16).padStart(64, '0');
    buch = buchFn.merkeSperre(buch, { ...s.sperre, kennungHex: kennung }, 'verkaeufer', null, i);
    if (i < 30) buch = buchFn.setzeStand(buch, kennung, 'verkaeufer', 'zurueck', null);
  }
  assert.ok(buch.length <= buchFn.MAX);
  assert.ok(buch.some(e => e.seit === 59));
  assert.equal(buchFn.offen(buch).length, 30);
});

// -------------------------------------------------------------- Uebergabe

test('Start-Parameter otc_<32 Hex>', () => {
  assert.equal(uebergabeAusStart('otc_' + 'ab'.repeat(16)), 'ab'.repeat(16));
  assert.equal(uebergabeAusStart('otc_' + 'AB'.repeat(16)), null);
  assert.equal(uebergabeAusStart('otc_' + 'ab'.repeat(15)), null);
  assert.equal(uebergabeAusStart('ref_abc'), null);
  assert.equal(uebergabeAusStart(null), null);
});
