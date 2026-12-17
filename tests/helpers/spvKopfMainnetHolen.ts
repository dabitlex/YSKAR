/**
 * Holt echte Mainnet-Header von einem laufenden Knoten und schreibt sie als
 * feste Testdaten nach tests/fixtures/spv-kopf-mainnet.json. Einmalig; die
 * Tests lesen nur die Datei und brauchen kein Netz.
 *
 * Die Abschnitte liegen um die Grenzen der Fassungen, an denen sich die
 * Kopf-Regeln aendern: 6.000 (Difficulty-Feld, floorDifficulty),
 * 7.000 (Zeitstempel nicht vor dem Vorgaenger), 10.000 (Header-Version 6),
 * dazu ein juengerer Abschnitt.
 *
 *   node --experimental-strip-types tests/helpers/spvKopfMainnetHolen.ts [http://127.0.0.1:8645]
 */
import { writeFileSync } from 'node:fs';
import { ankerLaenge, ankerPruefen, kopfKettePruefen } from '../../src/lib/core/kopfKette.ts';
import { fromHex, toHex } from '../../src/lib/core/codec.ts';

const knoten = process.argv[2] ?? 'http://127.0.0.1:8645';
const ABSCHNITTE: [number, number][] = [[6000, 6060], [7000, 7060], [10000, 10060], [13001, 13300]];

async function koepfe(von: number, bis: number): Promise<{ height: number; hash: string; kopf: string }[]> {
  const out: { height: number; hash: string; kopf: string }[] = [];
  for (let f = von; f <= bis; f += 200) {
    const r = await (await fetch(`${knoten}/api/v2/sync?from=${f}&count=${Math.min(200, bis - f + 1)}`)).json() as
      { blocks: { height: number; hash: string; body: string }[] };
    for (const b of r.blocks) out.push({ height: b.height, hash: b.hash, kopf: b.body.slice(0, 272) });
  }
  if (out.length !== bis - von + 1) throw new Error(`Luecke zwischen ${von} und ${bis}`);
  return out;
}

const n = ankerLaenge();
const jetzt = BigInt(Math.floor(Date.now() / 1000));
const segmente = [];
for (const [erster, letzter] of ABSCHNITTE) {
  const k = await koepfe(erster - n, letzter);
  const anker = k.slice(0, n);
  const neu = k.slice(n);
  const a = ankerPruefen(anker.map(x => fromHex(x.kopf)), fromHex(anker[n - 1].hash));
  if (!a.ok) throw new Error(`Anker ${erster}: ${a.grund}`);
  const r = kopfKettePruefen(a.stand, neu.map(x => fromHex(x.kopf)), jetzt);
  if (!r.ok) throw new Error(`Abschnitt ${erster}: ${r.grund} bei Index ${r.index}`);
  if (toHex(r.stand.tipHash) !== neu[neu.length - 1].hash) throw new Error(`Abschnitt ${erster}: Hash weicht ab`);
  segmente.push({
    anker: anker.map(x => x.kopf), ankerHash: anker[n - 1].hash, neu: neu.map(x => x.kopf),
    tipHeight: letzter, tipHash: neu[neu.length - 1].hash, arbeitSeitAnker: r.stand.arbeitSeitAnker.toString(),
  });
}

const ziel = new URL('../fixtures/spv-kopf-mainnet.json', import.meta.url);
writeFileSync(ziel, JSON.stringify({
  format: 'yskar-header-mainnet-1',
  hinweis: 'Echte Mainnet-Header, geholt mit tests/helpers/spvKopfMainnetHolen.ts. Jeder Abschnitt: Anker (ankerLaenge Header, letzter Hash vertraut), danach die zu pruefenden Header.',
  jetzt: jetzt.toString(),
  segmente,
}, null, 2) + '\n');
console.log(`geschrieben: ${ziel.pathname} (${segmente.length} Abschnitte)`);
