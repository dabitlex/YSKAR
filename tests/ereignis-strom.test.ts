/**
 * Ereignis-Strom GET /api/v2/events und die Lese-Grenze (--api-limits).
 *
 * Alles ueber echte HTTP-Verbindungen zu einem Regtest-Knoten: So wird auch
 * geprueft, was ein Client wirklich zu sehen bekommt -- Reihenfolge,
 * Kennungen, Kopfzeilen.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ChainStore } from '../src/lib/node/fullnode/ChainStore.ts';
import { ChainManager } from '../src/lib/node/fullnode/ChainManager.ts';
import { TxPool } from '../src/lib/node/fullnode/TxPool.ts';
import { MiningCoordinator } from '../src/lib/node/fullnode/MiningCoordinator.ts';
import { MiningServer, type ServerOptionen } from '../src/lib/node/fullnode/MiningServer.ts';
import { REGTEST } from '../src/lib/core/networks.ts';
import { encodeAddress } from '../src/lib/core/address.ts';
import { toHex } from '../src/lib/core/codec.ts';
import { baueKette, zweig, mineBlock, MINER_A, MINER_B, zeig, type Kette } from './helpers/regtest.ts';

const A = encodeAddress(MINER_A);
const B = encodeAddress(MINER_B);

/** Eine Kette mit `gesamt` Bloecken; angenommen sind die ersten `start`. */
async function knoten(port: number, start: number, gesamt: number, opt: Partial<ServerOptionen> = {}) {
  const store = new ChainStore(':memory:', { network: REGTEST.network, chainId: REGTEST.chainId });
  const chain = new ChainManager(store, REGTEST);
  const kette = baueKette(gesamt);
  for (const b of kette.bloecke.slice(0, start)) assert.ok(chain.accept(b.body).ok);
  const pool = new TxPool();
  const mining = new MiningCoordinator(chain, store, pool, REGTEST, () => 1_788_912_000n);
  const server = new MiningServer({ chain, store, pool, mining },
    { params: REGTEST, strom: { taktMs: 20, pingMs: 60_000 }, ...opt });
  await server.listen('127.0.0.1', port);
  let naechster = start;
  return {
    url: `http://127.0.0.1:${port}/api/v2`,
    kette, chain,
    /** Die naechsten n Bloecke der vorbereiteten Kette annehmen. */
    weiter(n = 1) {
      for (let i = 0; i < n; i++) {
        const r = chain.accept(kette.bloecke[naechster++].body);
        assert.ok(r.ok, zeig(r));
      }
    },
    annehmen(body: Uint8Array) { const r = chain.accept(body); assert.ok(r.ok, zeig(r)); },
    async zu() { await server.close(); store.close(); },
  };
}

interface Meldung { id: string | null; event: string; data: any }

/** Ein SSE-Client: sammelt Meldungen, bis er geschlossen wird. */
async function lausche(url: string, kopf: Record<string, string> = {}) {
  const ab = new AbortController();
  const res = await fetch(url, { headers: kopf, signal: ab.signal });
  const meldungen: Meldung[] = [];
  const fertig = (async () => {
    if (!res.body || res.status !== 200) return;
    const leser = res.body.getReader();
    const dec = new TextDecoder();
    let rest = '';
    try {
      for (;;) {
        const { value, done } = await leser.read();
        if (done) break;
        rest += dec.decode(value, { stream: true });
        let i: number;
        while ((i = rest.indexOf('\n\n')) >= 0) {
          const block = rest.slice(0, i); rest = rest.slice(i + 2);
          let id: string | null = null, event = 'message', data = '';
          for (const z of block.split('\n')) {
            if (z.startsWith('id: ')) id = z.slice(4);
            else if (z.startsWith('event: ')) event = z.slice(7);
            else if (z.startsWith('data: ')) data += z.slice(6);
          }
          if (data) meldungen.push({ id, event, data: JSON.parse(data) });
        }
      }
    } catch { /* abgebrochen */ }
  })();
  return {
    res, meldungen,
    async warte(bedingung: (m: Meldung[]) => boolean, ms = 3_000) {
      const bis = Date.now() + ms;
      while (!bedingung(meldungen)) {
        if (Date.now() > bis) throw new Error('Zeit um. Bisher: ' + JSON.stringify(meldungen.map(m => [m.event, m.id, m.data?.height ?? m.data?.reason])));
        await new Promise(r => setTimeout(r, 10));
      }
    },
    async zu() { ab.abort(); await fertig; },
  };
}

const arten = (m: Meldung[]) => m.map(x => x.event);
const hex = (k: Kette, h: number) => toHex(k.bloecke[h].hash);

test('hello zuerst: Format, Kopf, Adressen; kein Block ohne neuen Block', async () => {
  const k = await knoten(18_901, 3, 3);
  const s = await lausche(`${k.url}/events?addresses=${A}`);
  try {
    assert.equal(s.res.status, 200);
    assert.match(s.res.headers.get('content-type') ?? '', /^text\/event-stream/);
    assert.equal(s.res.headers.get('cache-control'), 'no-cache, no-transform');
    await s.warte(m => m.length >= 1);
    await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(arten(s.meldungen), ['hello']);
    const h = s.meldungen[0].data;
    assert.equal(h.format, 1);
    assert.deepEqual(h.tip, { height: 2, hash: hex(k.kette, 2) });
    assert.deepEqual(h.addresses, [A]);
  } finally { await s.zu(); await k.zu(); }
});

test('Neuer Block: block-Meldung mit Kennung, ohne Zahlungen im Rumpf', async () => {
  const k = await knoten(18_902, 3, 5);
  const s = await lausche(`${k.url}/events`);
  try {
    await s.warte(m => m.length >= 1);
    k.weiter(2);
    await s.warte(m => m.filter(x => x.event === 'block').length >= 2);
    const bl = s.meldungen.filter(x => x.event === 'block');
    assert.deepEqual(bl.map(b => b.data.height), [3, 4]);
    assert.equal(bl[0].data.hash, hex(k.kette, 3));
    assert.equal(bl[0].data.prevHash, hex(k.kette, 2));
    assert.equal(bl[0].data.txCount, 1);
    assert.equal('txs' in bl[0].data, false, 'grosse Bloecke wuerden sonst jeden Client fluten');
    assert.match(bl[0].id!, /^[0-9a-z]+-\d+$/);
    assert.notEqual(bl[0].id, bl[1].id);
    // Ohne Adressen keine Zahlungs-Meldungen.
    assert.equal(s.meldungen.some(x => x.event === 'tx'), false);
  } finally { await s.zu(); await k.zu(); }
});

test('Mit Adresse: Zahlung kommt VOR ihrem Block, nur fuer beobachtete Adressen', async () => {
  const k = await knoten(18_903, 3, 4);
  const mitA = await lausche(`${k.url}/events?addresses=${A}`);
  const mitB = await lausche(`${k.url}/events?addresses=${B}`);
  try {
    await mitA.warte(m => m.length >= 1);
    await mitB.warte(m => m.length >= 1);
    k.weiter();
    await mitA.warte(m => m.some(x => x.event === 'block'));
    await mitB.warte(m => m.some(x => x.event === 'block'));

    assert.deepEqual(arten(mitA.meldungen), ['hello', 'tx', 'block']);
    const tx = mitA.meldungen[1];
    assert.equal(tx.id, null, 'Zahlungen haben keine eigene Kennung');
    assert.equal(tx.data.type, 'coinbase');
    assert.equal(tx.data.to, A);
    assert.equal(tx.data.height, 3);
    assert.equal(tx.data.blockHash, hex(k.kette, 3));
    assert.deepEqual(tx.data.addresses, [A]);
    assert.equal(typeof tx.data.idx, 'number');

    assert.deepEqual(arten(mitB.meldungen), ['hello', 'block']);
  } finally { await mitA.zu(); await mitB.zu(); await k.zu(); }
});

test('Reorg: zurueckgenommene Bloecke, dann die neuen', async () => {
  const k = await knoten(18_904, 4, 4);
  const s = await lausche(`${k.url}/events?addresses=${B}`);
  try {
    await s.warte(m => m.length >= 1);
    // Zweig ab Hoehe 2 mit drei Bloecken: mehr Arbeit, Bloecke 2 und 3 fallen weg.
    for (const g of zweig(k.kette, 2, 3)) k.annehmen(g.body);
    await s.warte(m => m.filter(x => x.event === 'block').length >= 3);

    const ohneTx = s.meldungen.filter(x => x.event !== 'tx');
    assert.deepEqual(arten(ohneTx), ['hello', 'reorg', 'block', 'block', 'block']);
    const r = ohneTx[1].data;
    assert.equal(r.forkHeight, 1);
    assert.deepEqual(r.removed, [
      { height: 3, hash: hex(k.kette, 3) },
      { height: 2, hash: hex(k.kette, 2) },
    ]);
    assert.equal(r.tip.height, 4);
    assert.deepEqual(ohneTx.slice(2).map(b => b.data.height), [2, 3, 4]);
    // Die Zahlungen des neuen Zweigs gehen an B.
    assert.equal(s.meldungen.filter(x => x.event === 'tx').length, 3);
  } finally { await s.zu(); await k.zu(); }
});

test('Wiederaufnahme: Last-Event-ID liefert genau das Verpasste nach', async () => {
  const k = await knoten(18_905, 3, 7);
  const erst = await lausche(`${k.url}/events`);
  await erst.warte(m => m.length >= 1);
  k.weiter();
  await erst.warte(m => m.some(x => x.event === 'block'));
  const letzte = erst.meldungen.find(x => x.event === 'block')!.id!;
  await erst.zu();

  k.weiter(2);                        // verpasst: Hoehen 4 und 5
  await new Promise(r => setTimeout(r, 100));

  const zwei = await lausche(`${k.url}/events?addresses=${A}`, { 'last-event-id': letzte });
  // Dasselbe ueber den Parameter, fuer Programme ohne eigenen Kopf.
  const drei = await lausche(`${k.url}/events?lastEventId=${encodeURIComponent(letzte)}`);
  try {
    await zwei.warte(m => m.filter(x => x.event === 'block').length >= 2);
    await drei.warte(m => m.filter(x => x.event === 'block').length >= 2);
    assert.deepEqual(arten(zwei.meldungen), ['hello', 'tx', 'block', 'tx', 'block']);
    assert.deepEqual(zwei.meldungen.filter(x => x.event === 'block').map(b => b.data.height), [4, 5]);
    assert.deepEqual(drei.meldungen.filter(x => x.event === 'block').map(b => b.data.height), [4, 5]);
  } finally { await zwei.zu(); await drei.zu(); await k.zu(); }
});

test('Unbekannte oder zu alte Kennung: reset statt stiller Luecke', async () => {
  const k = await knoten(18_906, 3, 3);
  const fremd = await lausche(`${k.url}/events`, { 'last-event-id': 'altlauf-5' });
  const zuNeu = await lausche(`${k.url}/events?lastEventId=x-1`);
  try {
    await fremd.warte(m => m.length >= 2);
    assert.deepEqual(arten(fremd.meldungen), ['hello', 'reset']);
    assert.equal(fremd.meldungen[1].data.reason, 'unknown_event_id');
    assert.equal(fremd.meldungen[1].data.tip.height, 2);
    await zuNeu.warte(m => m.length >= 2);
    assert.equal(zuNeu.meldungen[1].event, 'reset');
  } finally { await fremd.zu(); await zuNeu.zu(); await k.zu(); }
});

test('Viele Bloecke auf einmal: ein reset statt hundert Meldungen', async () => {
  const k = await knoten(18_907, 3, 9, { strom: { taktMs: 20, maxNachholen: 3 } });
  const s = await lausche(`${k.url}/events`);
  try {
    await s.warte(m => m.length >= 1);
    k.weiter(6);
    await s.warte(m => m.some(x => x.event === 'reset'));
    await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(arten(s.meldungen), ['hello', 'reset']);
    assert.equal(s.meldungen[1].data.reason, 'catch_up');
    assert.equal(s.meldungen[1].data.fromHeight, 3);
    assert.equal(s.meldungen[1].data.tip.height, 8);
    // Danach geht es normal weiter.
  } finally { await s.zu(); await k.zu(); }
});

test('Grenzen: Adressen, Verbindungen insgesamt und je Absender', async () => {
  const k = await knoten(18_908, 3, 3, { absender: 'proxy', strom: { maxStroeme: 3, maxJeAbsender: 2, maxAdressen: 2 } });
  const offen: Awaited<ReturnType<typeof lausche>>[] = [];
  try {
    const zuViele = await fetch(`${k.url}/events?addresses=${A},${B},${encodeAddress(new Uint8Array(20).fill(7))}`);
    assert.equal(zuViele.status, 400);
    assert.equal((await zuViele.json() as any).error, 'too_many_addresses');

    const kaputt = await fetch(`${k.url}/events?addresses=ysr1kaputt`);
    assert.equal(kaputt.status, 400);
    assert.equal((await kaputt.json() as any).error, 'bad_address');

    const ip = { 'x-forwarded-for': '203.0.113.5' };
    offen.push(await lausche(`${k.url}/events`, ip), await lausche(`${k.url}/events`, ip));
    const dritte = await fetch(`${k.url}/events`, { headers: ip });
    assert.equal(dritte.status, 429);
    assert.equal(dritte.headers.get('retry-after'), '30');
    assert.equal((await dritte.json() as any).error, 'too_many_streams');

    offen.push(await lausche(`${k.url}/events`, { 'x-forwarded-for': '203.0.113.6' }));
    const voll = await fetch(`${k.url}/events`, { headers: { 'x-forwarded-for': '203.0.113.7' } });
    assert.equal(voll.status, 503);

    // Nach dem Schliessen ist wieder Platz.
    await offen.pop()!.zu();
    await new Promise(r => setTimeout(r, 50));
    const wieder = await lausche(`${k.url}/events`, { 'x-forwarded-for': '203.0.113.7' });
    offen.push(wieder);
    assert.equal(wieder.res.status, 200);

    const status = await (await fetch(`${k.url}/status`)).json() as any;
    assert.equal(status.events.streams, 3);
    assert.equal(status.events.rejected, 2);
  } finally { for (const s of offen) await s.zu(); await k.zu(); }
});

test('Lese-Grenze je Absender: 429 mit Retry-After, andere Absender unberuehrt', async () => {
  const k = await knoten(18_909, 3, 3, { absender: 'proxy', leseGrenzen: { rate: 1, vorrat: 3 } });
  try {
    const hole = (ip: string) => fetch(`${k.url}/summary`, { headers: { 'x-forwarded-for': ip } });
    const status: number[] = [];
    for (let i = 0; i < 4; i++) status.push((await hole('198.51.100.1')).status);
    assert.deepEqual(status, [200, 200, 200, 429]);
    const r = await hole('198.51.100.1');
    assert.equal(r.status, 429);
    assert.ok(Number(r.headers.get('retry-after')) >= 1);
    const j = await r.json() as any;
    assert.equal(j.error, 'rate_limited');
    assert.match(j.detail, /client/);
    assert.equal((await hole('198.51.100.2')).status, 200);
  } finally { await k.zu(); }
});

test('Ohne bekannten Absender oder mit --api-limits off: keine Lese-Grenze', async () => {
  const ohneAbsender = await knoten(18_910, 3, 3, { leseGrenzen: { rate: 1, vorrat: 1 } });
  const aus = await knoten(18_911, 3, 3, { absender: 'proxy', leseGrenzen: false });
  try {
    for (let i = 0; i < 5; i++) {
      assert.equal((await fetch(`${ohneAbsender.url}/summary`)).status, 200);
      assert.equal((await fetch(`${aus.url}/summary`, { headers: { 'x-forwarded-for': '198.51.100.9' } })).status, 200);
    }
  } finally { await ohneAbsender.zu(); await aus.zu(); }
});

test('Leere Kette beim Start: schon der Genesis-Block wird gemeldet', async () => {
  const k = await knoten(18_913, 0, 2);
  const s = await lausche(`${k.url}/events?addresses=${A}`);
  try {
    await s.warte(m => m.length >= 1);
    assert.equal(s.meldungen[0].data.tip, null);
    k.weiter(2);
    await s.warte(m => m.filter(x => x.event === 'block').length >= 2);
    assert.deepEqual(s.meldungen.filter(x => x.event === 'block').map(b => b.data.height), [0, 1]);
    assert.deepEqual(arten(s.meldungen), ['hello', 'tx', 'block', 'tx', 'block']);
  } finally { await s.zu(); await k.zu(); }
});

test('Viele Bloecke werden ueber mehrere Takte verteilt, Reihenfolge bleibt', async () => {
  const k = await knoten(18_914, 3, 10, { strom: { taktMs: 20, jeTakt: 2 } });
  const s = await lausche(`${k.url}/events`);
  try {
    await s.warte(m => m.length >= 1);
    k.weiter(7);
    await s.warte(m => m.filter(x => x.event === 'block').length >= 7);
    assert.deepEqual(s.meldungen.filter(x => x.event === 'block').map(b => b.data.height), [3, 4, 5, 6, 7, 8, 9]);
    assert.equal(s.meldungen.some(x => x.event === 'reset'), false);
  } finally { await s.zu(); await k.zu(); }
});

test('Pool-Auszahlung: jeder Empfaenger der Coinbase bekommt seine Meldung', async () => {
  const k = await knoten(18_915, 3, 3);
  const C = encodeAddress(new Uint8Array(20).fill(0xcc));
  const s = await lausche(`${k.url}/events?addresses=${C}`);
  try {
    await s.warte(m => m.length >= 1);
    const g = mineBlock({
      height: 3, prevHash: k.kette.bloecke[2].hash, state: k.kette.state,
      timestamp: k.kette.zeit, extra: 'pool',
      anteile: brutto => [{ to: MINER_A, amount: brutto / 2n }, { to: new Uint8Array(20).fill(0xcc), amount: brutto - brutto / 2n }],
    });
    k.annehmen(g.body);
    await s.warte(m => m.some(x => x.event === 'block'));
    assert.deepEqual(arten(s.meldungen), ['hello', 'tx', 'block']);
    const tx = s.meldungen[1].data;
    assert.equal(tx.type, 'coinbase');
    assert.deepEqual(tx.addresses, [C]);
    assert.ok(tx.recipients.some((r: any) => r.address === C));
  } finally { await s.zu(); await k.zu(); }
});

test('Nachliefern mit Adressen ist begrenzt; ohne Adressen nicht', async () => {
  const k = await knoten(18_916, 3, 6, { strom: { taktMs: 20, maxNachliefernMitAdressen: 1 } });
  const erst = await lausche(`${k.url}/events`);
  await erst.warte(m => m.length >= 1);
  k.weiter();
  await erst.warte(m => m.some(x => x.event === 'block'));
  const letzte = erst.meldungen.find(x => x.event === 'block')!.id!;
  await erst.zu();
  k.weiter(2);
  await new Promise(r => setTimeout(r, 100));

  const mit = await lausche(`${k.url}/events?addresses=${A}&lastEventId=${letzte}`);
  const ohne = await lausche(`${k.url}/events?lastEventId=${letzte}`);
  try {
    await mit.warte(m => m.length >= 2);
    assert.deepEqual(arten(mit.meldungen), ['hello', 'reset']);
    assert.equal(mit.meldungen[1].data.reason, 'too_old');
    await ohne.warte(m => m.filter(x => x.event === 'block').length >= 2);
    assert.deepEqual(ohne.meldungen.filter(x => x.event === 'block').map(b => b.data.height), [4, 5]);
  } finally { await mit.zu(); await ohne.zu(); await k.zu(); }
});

test('Schliessen des Knotens beendet offene Stroeme', async () => {
  const k = await knoten(18_912, 3, 3);
  const s = await lausche(`${k.url}/events`);
  await s.warte(m => m.length >= 1);
  await k.zu();
  await s.zu();
});
