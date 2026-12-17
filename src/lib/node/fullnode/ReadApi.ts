/**
 * Leseschnittstelle des Knotens.
 *
 * Alles, was Mini App und Explorer brauchen -- aus der lokalen Ablage, ohne
 * Datenbank dahinter. Erst damit laesst sich die App vom Server auf einen
 * Knoten umstellen.
 *
 * Die Antworten haben GENAU die Form der Vercel-Routen. Das ist kein
 * Zufall, sondern der Zweck: Die App soll nur eine andere Adresse bekommen,
 * keinen anderen Code. Weicht ein Feld ab, faellt es erst im Betrieb auf,
 * und dann bei jemandem, der nichts davon weiss.
 *
 * WAS HIER NICHT STEHT: Sessions, Jobs und Shares. Die gehoeren zum
 * Mining-Betrieb und liegen im MiningServer. Diese Datei liest nur die
 * Kette.
 */
import { deserializeBlock, headerHash } from '../../core/block.ts';
import { coinbaseTotal, txid, TX_COINBASE, TX_BATCH, TX_SCRIPT_SPEND, senderRaw, spendOutputs, spendAmount,
  transferVersionAt, transferBytesAt, sendepause, type Tx, type Coinbase }
  from '../../core/tx.ts';
import { encodeAddress, decodeAddress } from '../../core/address.ts';
import { toHex, fromHex } from '../../core/codec.ts';
import { stateRootAt, totalSupply, getAccount } from '../../core/state.ts';
import { MAX_SUPPLY, rewardAt, TARGET_BLOCK_TIME, UNIT } from '../../core/params.ts';
import { finderName, finderAnzeige } from '../../chain/finderName.ts';
import { marktlage, position, blockFuerSatz, vorschauInScheiben, type Marktlage } from '../../core/feemarket.ts';

/** Kennung der Antwort von GET /headers (docs/SPV_HEADERS.md). */
export const KOEPFE_FORMAT = 'yskar-headers-1';
/** Hoechstens so viele Header je Abruf -- 2.000 x 136 Byte, als Hex rund 550 KB. */
export const KOEPFE_MAX = 2000;

/** So weit rechnet die Vorschau voraus -- bei vollem Mempool rund 40 Bloecke. */
export const VORSCHAU_TIEF = 64;

/** Ab dieser Rechendauer wird die Marktlage im Hintergrund in Scheiben erneuert (siehe markt()). */
export const MARKT_IN_SCHEIBEN_AB_MS = 50;
/** So viele Bloecke nennt /fees einzeln. */
export const VORSCHAU_ANZEIGE = 12;
import { FEE_V3_HEIGHT, maxTxsAt } from '../../core/params.ts';
import { MAINNET, type ConsensusParams } from '../../core/networks.ts';
import { gemeldeteFassung, naechsteAktivierung, fassungsStatus } from '../fassung.ts';

import type { ChainManager } from './ChainManager.ts';
import type { ChainStore, StoredBlock } from './ChainStore.ts';
import type { TxPool } from './TxPool.ts';
import { KettenIndex, hoeheVon, stelleVon, artVon, ART_FUND, ART_POOL } from './kettenIndex.ts';
import { BeweisBaum } from './beweisBaum.ts';
import { SNAPSHOT_INTERVAL } from './ChainManager.ts';
import { smtKey, smtProofToJson } from '../../core/smt.ts';
import { KONTO_BEWEIS_FORMAT, HEADER_BYTES } from '../../core/kontoBeweis.ts';

/*
  Kontobeweise an frueheren Hoehen (GET /beweis/konto/<a>?hoehe=h).

  Der Knoten haelt nur den Zustand am Kopf. Fruehere Zustaende gibt es als
  Zustandsmarken alle SNAPSHOT_INTERVAL Bloecke (ChainManager). Ein Beweis
  an einer Markenhoehe baut aus der Marke einen Baum -- O(Konten) Hashes --
  und prueft seine Wurzel gegen den Header. Dazwischen muesste der Knoten
  Bloecke samt Signaturen nachrechnen; das bietet er oeffentlich NICHT an.
  Solche Hoehen bekommen 422 hoehe_nicht_verfuegbar, nie still den Kopf.

  Grenzen gegen teure Anfragen: hoechstens BEWEIS_MARKEN_MERKEN gebaute
  Baeume im Speicher, ein neuer Bau hoechstens alle BEWEIS_BAU_ABSTAND_MS
  (sonst 503 beschaeftigt), und keine Marke mit mehr als
  BEWEIS_MARKE_MAX_KONTEN Konten.
*/
export const BEWEIS_MARKEN_MERKEN = 2;
export const BEWEIS_BAU_ABSTAND_MS = 2_000;
export const BEWEIS_MARKE_MAX_KONTEN = 250_000;
/** So viele gepruefte Markenkoepfe (Existenz, Groesse) bleiben gemerkt. */
export const BEWEIS_MARKEN_KOPF_MERKEN = 16;

/**
 * Wie viele Bloecke fuer einen Kontoverlauf hoechstens durchsucht werden.
 *
 * Seit es das Verzeichnis gibt (kettenIndex.ts), kostet die Tiefe kaum noch
 * etwas -- gelesen werden nur die Bloecke, in denen die Adresse vorkommt.
 * Die Grenze bleibt trotzdem, wie sie war: Sie steht in jeder Antwort
 * (historyDepth), und blocksFound zaehlt genau innerhalb dieser Tiefe. Sie
 * zu aendern hiesse, die Zahlen in der App zu aendern -- das ist eine
 * eigene Entscheidung, keine Nebenwirkung einer Beschleunigung.
 */
export const VERLAUF_TIEFE = 5000;

export interface ReadTeile {
  chain: ChainManager;
  store: ChainStore;
  pool: TxPool;
  params?: ConsensusParams;
  /** Wird fuer die Kennzahlen gebraucht -- sonst bliebe hashrate leer. */
  hashrate?: () => number | null;
  aktiveMiner?: () => number;
  miningSessions?: () => number;
  /** Knoten mit gueltiger Statistik-Meldung, dieser eingeschlossen. */
  knoten?: () => number;
  /** Nur fuer Tests: eine kleinere Suchtiefe als VERLAUF_TIEFE. */
  verlaufTiefe?: number;
  /** Nur fuer Tests: Abstand zwischen zwei Baum-Bauten aus Marken (Vorgabe BEWEIS_BAU_ABSTAND_MS). */
  beweisBauAbstandMs?: number;
  /** Nur fuer Tests: hoechste Kontenzahl einer Marke fuer Beweise (Vorgabe BEWEIS_MARKE_MAX_KONTEN). */
  beweisMarkeMaxKonten?: number;
  /** Nur fuer Tests: Uhr in Millisekunden. */
  jetzt?: () => number;
}

export class ReadApi {
  private t: ReadTeile;
  private index: KettenIndex;
  /**
   * Was nur am Kettenkopf haengt, einmal je Kopf gerechnet: Geldmenge und
   * Hashrate aus der Kette. Vorher bei jedem /summary neu -- die Geldmenge
   * als Summe ueber ALLE Konten.
   */
  private jeKopf: { hash: string; menge: bigint; hashrate: number | null } | null = null;

  constructor(teile: ReadTeile) {
    this.t = teile;
    this.index = new KettenIndex(teile.store, teile.chain);
  }

  /**
   * Das Verzeichnis jetzt aufbauen statt bei der ersten Abfrage.
   *
   * Beim Start einmal alle Bloecke; danach je neuem Block einer. Ohne
   * diesen Aufruf passiert dasselbe bei der ersten Abfrage -- die dauert
   * dann entsprechend.
   */
  vorbereiten(): void { this.index.nachziehen(); }

  /**
   * Eine Leseanfrage beantworten.
   *
   * Rueckgabe null heisst: nicht zustaendig. Der Aufrufer versucht es dann
   * mit seinen eigenen Routen.
   */
  behandle(methode: string, pfad: string, such: URLSearchParams):
    { status: number; body: unknown } | null {

    if (methode !== 'GET') return null;

    if (pfad === '/summary') return { status: 200, body: this.summary() };
    if (pfad === '/blocks')  return { status: 200, body: this.blocks(such) };
    if (pfad === '/sync')    return { status: 200, body: this.sync(such) };
    if (pfad === '/search')  return { status: 200, body: this.search(such) };
    if (pfad === '/fees')    return { status: 200, body: this.fees(such) };

    const block = pfad.match(/^\/blocks\/(\d+)$/);
    if (block) return this.block(Number(block[1]));

    const tx = pfad.match(/^\/tx\/([0-9a-fA-F]{64})$/);
    if (tx) return this.tx(tx[1].toLowerCase());

    const konto = pfad.match(/^\/account\/(ysr1[a-z0-9]+)$/i);
    if (konto) return this.account(konto[1].toLowerCase());

    if (pfad === '/headers') return this.kopfzeilen(such);

    const beweis = pfad.match(/^\/beweis\/konto\/([^/]+)$/);
    if (beweis) return this.kontoBeweis(beweis[1], such.get('hoehe'));

    return null;
  }

  // ------------------------------------------------------------ Header

  /**
   * Rohe 136-Byte-Header der aktiven Kette ab `from`, lueckenlos und
   * hoechstens KOEPFE_MAX je Abruf (SPV, docs/SPV_HEADERS.md). Der Knoten
   * liefert nur; pruefen muss der Client selbst (core/kopfKette.ts).
   */
  kopfzeilen(such: URLSearchParams): { status: number; body: unknown } {
    const fromRoh = such.get('from') ?? '0';
    if (!/^(0|[1-9][0-9]{0,9})$/.test(fromRoh)) return { status: 400, body: { error: 'bad_from' } };
    const countRoh = such.get('count');
    if (countRoh !== null && !/^[1-9][0-9]{0,9}$/.test(countRoh)) return { status: 400, body: { error: 'bad_count' } };
    const from = Number(fromRoh);
    const count = Math.min(countRoh === null ? KOEPFE_MAX : Number(countRoh), KOEPFE_MAX);

    const tip = this.t.chain.tip();
    if (!tip) return { status: 404, body: { error: 'not_found', detail: 'Die Kette ist leer.' } };

    const zeilen = from > tip.height ? [] : this.t.store.mainHeaders(from, Math.min(tip.height, from + count - 1));
    // Nur lueckenlos ab from: eine Luecke (Reorg zwischen zwei Abfragen)
    // ergaebe eine Folge, die der Client ohnehin ablehnen muesste.
    const headers: string[] = [];
    for (let i = 0; i < zeilen.length && zeilen[i].height === from + i; i++) headers.push(toHex(zeilen[i].header));
    return { status: 200, body: { format: KOEPFE_FORMAT, from, tip: tip.height, tipHash: toHex(tip.hash), headers } };
  }

  // ------------------------------------------------------- Kontobeweise

  /** Beweisbaum am Kopf, nachgezogen je Anfrage (nur Unterschiede). */
  private kopfBaum = new BeweisBaum();
  /** Aus Marken gebaute Baeume: Blockhash (hex) -> Baum. Aelteste zuerst. */
  private markenBaeume = new Map<string, BeweisBaum>();
  private letzterMarkenBau = -Infinity;
  /** Marken (Blockhash hex), die als zu gross erkannt wurden -- nicht erneut zaehlen. */
  private zuGrosseMarken = new Set<string>();
  /** Fuer gut befundene Markenkoepfe (Hoehe, Kontenzahl) -- hoechstens BEWEIS_MARKEN_KOPF_MERKEN. */
  private markenKopf = new Map<string, { height: number; konten: number }>();

  /**
   * Einschluss- oder Nichteinschlussbeweis eines Kontos gegen die
   * Zustandswurzel im Header einer Hoehe der aktiven Kette. Format:
   * docs/SPV_PROOFS.md. Jede Wurzel wird vor der Antwort gegen den Header
   * geprueft -- passt sie nicht, gibt es 503 und keinen Beweis.
   */
  kontoBeweis(adresse: string, hoeheRoh: string | null): { status: number; body: unknown } {
    const fehler = (status: number, error: string, extra: object = {}) =>
      ({ status, body: { error, ...extra } });

    let roh: Uint8Array;
    try { roh = decodeAddress(adresse.toLowerCase()); }
    catch { return fehler(400, 'bad_address'); }

    const tip = this.t.chain.tip();
    if (!tip) return fehler(404, 'not_found', { detail: 'Die Kette ist leer.' });

    let hoehe = tip.height;
    if (hoeheRoh !== null) {
      if (!/^(0|[1-9][0-9]{0,9})$/.test(hoeheRoh)) return fehler(400, 'bad_height');
      hoehe = Number(hoeheRoh);
    }
    if (hoehe > tip.height) return fehler(404, 'not_found', { tipHeight: tip.height });
    if (hoehe < this.params.v6Height) {
      // Vor Fassung 6 ist die Wurzel ein flacher Merkle-Baum, kein SMT.
      return fehler(422, 'vor_fassung_6', { v6Height: this.params.v6Height });
    }

    const b = this.t.store.mainAt(hoehe);
    if (!b || b.height !== hoehe) return fehler(404, 'not_found');
    const hashHex = toHex(b.hash);

    let baum: BeweisBaum;
    if (hoehe === tip.height) {
      // Der gehaltene Zustand muss zum Kopf gehoeren (Kopf und Zustand
      // wechseln nicht in derselben Anfrage, aber beim Laden kurz schon).
      if (this.t.chain.height() !== tip.height || toHex(tip.hash) !== hashHex) {
        return fehler(503, 'zustand_nicht_bereit');
      }
      this.kopfBaum.nachziehen(this.t.chain.state());
      baum = this.kopfBaum;
    } else {
      const gemerkt = this.markenBaeume.get(hashHex);
      if (gemerkt) {
        baum = gemerkt;
      } else {
        const r = this.baumAusMarke(b.hash, hoehe);
        if ('status' in r) return r;
        baum = r.baum;
      }
    }

    if (toHex(baum.wurzel()) !== toHex(b.stateRoot)) {
      // Darf nie passieren; wenn doch, lieber keinen Beweis als einen falschen.
      if (hoehe === tip.height) this.kopfBaum = new BeweisBaum();
      else this.markenBaeume.delete(hashHex);
      return fehler(503, 'zustand_weicht_ab');
    }

    const proof = baum.proof(roh);
    const included = proof.terminal.type === 'leaf'
      && toHex(proof.terminal.key) === toHex(smtKey(roh));
    const konto = included && hoehe === tip.height
      ? getAccount(this.t.chain.state(), roh)
      : null;
    // Den Stand aus dem bewiesenen Wert lesen, nicht aus einer zweiten Quelle.
    let balance = 0n, nonce = 0n;
    if (included && proof.terminal.type === 'leaf') {
      const v = proof.terminal.value;
      const dv = new DataView(v.buffer, v.byteOffset, v.byteLength);
      balance = dv.getBigUint64(1, true);
      nonce = dv.getBigUint64(9, true);
    }
    if (konto && (konto.balance !== balance || konto.nonce !== nonce)) {
      return fehler(503, 'zustand_weicht_ab');
    }

    return {
      status: 200,
      body: {
        format: KONTO_BEWEIS_FORMAT,
        network: this.params.network,
        address: encodeAddress(roh),
        rawAddress: toHex(roh),
        key: toHex(smtKey(roh)),
        height: hoehe,
        tipHeight: tip.height,
        blockHash: hashHex,
        header: toHex(b.body.slice(0, HEADER_BYTES)),
        stateRoot: toHex(b.stateRoot),
        included,
        account: { balance: balance.toString(), nonce: nonce.toString() },
        proof: smtProofToJson(proof),
      },
    };
  }

  /** Beweisbaum aus der Zustandsmarke eines Blocks der aktiven Kette -- begrenzt (siehe oben). */
  private baumAusMarke(hash: Uint8Array, hoehe: number):
    { baum: BeweisBaum } | { status: number; body: unknown } {
    const nichtDa = {
      status: 422,
      body: {
        error: 'hoehe_nicht_verfuegbar',
        detail: `Beweise gibt es am Kopf und an Hoehen mit Zustandsmarke (Vielfache von ${SNAPSHOT_INTERVAL}).`,
        snapshotInterval: SNAPSHOT_INTERVAL,
        tipHeight: this.t.chain.tip()?.height ?? -1,
      },
    };
    if (hoehe % SNAPSHOT_INTERVAL !== 0) return nichtDa;

    /*
      Reihenfolge:
       1. Ohne Laden pruefen (ChainStore.snapshotKopf: Hoehe und
          Kontenzahl, von SQLite gezaehlt): Gibt es die Marke, ist sie ein
          Konten-Array, ist sie klein genug? Sonst 422 -- unabhaengig von
          der Drosselung. Zu grosse Marken werden gemerkt; eine fuer gut
          befundene Pruefung ebenso (markenKopf), damit gedrosselte
          Wiederholungen nicht jedes Mal zaehlen lassen.
       2. Erst dann die Drosselung: 503 nur, wenn wirklich gebaut wuerde.
       3. Der Zeitstempel wird erst nach einem erfolgreichen Bau gesetzt.
    */
    const hashHex = toHex(hash);
    const maxKonten = this.t.beweisMarkeMaxKonten ?? BEWEIS_MARKE_MAX_KONTEN;
    const zuGross = { status: 422, body: { error: 'hoehe_nicht_verfuegbar', detail: 'Zustandsmarke zu gross.' } };
    if (this.zuGrosseMarken.has(hashHex)) return zuGross;
    let kopf = this.markenKopf.get(hashHex) ?? null;
    if (!kopf) {
      kopf = this.t.store.snapshotKopf(hash);
      if (!kopf || kopf.height !== hoehe) return nichtDa;
      if (kopf.konten > maxKonten) {
        this.zuGrosseMarken.add(hashHex);
        return zuGross;
      }
      this.markenKopf.set(hashHex, kopf);
      while (this.markenKopf.size > BEWEIS_MARKEN_KOPF_MERKEN) {
        this.markenKopf.delete(this.markenKopf.keys().next().value!);
      }
    }

    const jetzt = (this.t.jetzt ?? Date.now)();
    const abstand = this.t.beweisBauAbstandMs ?? BEWEIS_BAU_ABSTAND_MS;
    if (jetzt - this.letzterMarkenBau < abstand) {
      return { status: 503, body: { error: 'beschaeftigt', retryAfterMs: abstand - (jetzt - this.letzterMarkenBau) } };
    }

    let marke: ReturnType<ChainStore['getSnapshot']>;
    try { marke = this.t.store.getSnapshot(hash); } catch { marke = null; }
    if (!marke || marke.height !== hoehe) { this.markenKopf.delete(hashHex); return nichtDa; }
    if (marke.accounts.length > maxKonten) {          // zwischen den Abfragen ersetzt
      this.markenKopf.delete(hashHex);
      this.zuGrosseMarken.add(hashHex);
      return zuGross;
    }

    const baum = BeweisBaum.aus(marke.accounts);
    this.letzterMarkenBau = jetzt;
    this.markenBaeume.set(hashHex, baum);
    while (this.markenBaeume.size > BEWEIS_MARKEN_MERKEN) {
      this.markenBaeume.delete(this.markenBaeume.keys().next().value!);
    }
    return { baum };
  }

  // ------------------------------------------------------------ Kennzahlen

  summary() {
    const tip = this.t.chain.tip();
    const hoehe = tip?.height ?? -1;
    const state = this.t.chain.state();

    /*
      Zustandswurzel: die des Kopfblocks. Sie steht im Header, und der
      ChainManager hat sie beim Annehmen gegen den Zustand geprueft -- ein
      Block mit falscher Wurzel kommt nicht in die Kette. Vorher wurde sie
      bei jedem Aufruf ueber ALLE Konten neu gerechnet (Befund S5), mit
      demselben Ergebnis. Nur falls Zustand und Kopf gerade nicht
      zusammenpassen, wird wie bisher gerechnet.
    */
    const kopfHash = tip ? toHex(tip.hash) : '';
    if (this.jeKopf?.hash !== kopfHash) {
      this.jeKopf = { hash: kopfHash, menge: totalSupply(state), hashrate: this.hashrateAusKette() };
    }
    const wurzel = !tip ? null
      : this.t.chain.height() === tip.height ? toHex(tip.stateRoot)
      : toHex(stateRootAt(state, this.t.chain.height(), this.params));

    return {
      token: { token_name: 'YSKAR', token_symbol: 'YSR', decimals: 8 },
      height: tip ? tip.height : null,
      nextHeight: hoehe + 1,
      // Als Zahl fuer bestehende Clients; ab 2^53 (rund 9 Billiarden) nur
      // noch gerundet. Exakt und beliebig gross: difficultyWert.
      difficulty: tip ? Number(tip.difficulty) : null,
      difficultyWert: tip ? tip.difficulty.toString() : null,
      /*
        Netz-Hashrate: aus Difficulty und Blockzeit -- die einzige Zahl, die
        jeden Miner enthaelt, auch solche an fremden Knoten, und die niemand
        melden muss. Erst ohne genug Bloecke auf die gemessene zurueck.
      */
      hashrate: this.jeKopf.hashrate ?? this.t.hashrate?.() ?? null,
      /** Gemessen: eigene Sitzungen plus Meldungen der Peers. */
      minerHashrate: this.t.hashrate?.() ?? null,
      targetBlockTime: Number(TARGET_BLOCK_TIME),
      tipHash: tip ? toHex(tip.hash) : null,
      stateHeight: this.t.chain.height(),
      stateRoot: wurzel,
      totalSupply: this.jeKopf.menge.toString(),
      maxSupply: MAX_SUPPLY.toString(),
      nextReward: rewardAt(hoehe + 1).toString(),
      mempool: this.t.pool.size(),
      activeMiners: this.t.aktiveMiner?.() ?? 0,
      // Sitzungen, nicht Adressen -- dasselbe Feld wie auf dem Server.
      miningSessions: this.t.miningSessions?.() ?? 0,
      knoten: this.t.knoten?.() ?? 1,
      // Nur der Knoten kennt sie: Die App zeigt sie nicht, der Explorer
      // koennte es. Zusaetzliche Felder stoeren nicht -- fehlende schon.
      chainWork: tip ? tip.chainWork.toString() : '0',
      /*
        Fassungsstand (CONSENSUS_V6.md 13): welche Fassung dieser Knoten
        umsetzt, welche Aktivierung er kennt, und ob er sich fuer veraltet
        haelt. Meldungen, kein Konsens -- und nicht beeinflussbar von
        aussen: `outdated` setzt nur ein Block mit gueltiger Arbeit (11.1).
      */
      revision: gemeldeteFassung(this.params),
      nextActivationHeight: naechsteAktivierung(this.params),
      revision_status: fassungsStatus(this.t.chain.hoehereFassungGesehen !== null),
    };
  }

  private get params(): ConsensusParams { return this.t.params ?? MAINNET; }

  /**
   * Hashrate aus der Kette selbst -- Arbeit geteilt durch Zeit.
   *
   * Dieselbe Rechnung wie auf dem Server. Unter drei Bloecken ist die
   * Streuung groesser als der Wert; dann lieber nichts anzeigen als etwas
   * Erfundenes.
   */
  private hashrateAusKette(): number | null {
    const tip = this.t.chain.tip();
    if (!tip || tip.height < 3) return null;

    const ab = Math.max(0, tip.height - 24);
    const erster = this.t.store.mainAt(ab);
    if (!erster) return null;

    const spanne = Number(tip.blockTime - erster.blockTime);
    if (spanne <= 0) return null;

    let arbeit = 0n;
    for (let h = ab + 1; h <= tip.height; h++) {
      const b = this.t.store.mainAt(h);
      if (b) arbeit += b.difficulty;
    }
    return Number(arbeit) * 65536 / spanne;
  }

  // ---------------------------------------------------------------- Bloecke

  blocks(such: URLSearchParams) {
    const limit = grenze(such.get('limit'), 25, 100);
    const before = such.get('before') !== null ? Number(such.get('before')) : null;
    const tip = this.t.chain.tip();
    if (!tip) return { blocks: [] };

    const start = before !== null && Number.isSafeInteger(before)
      ? Math.min(before - 1, tip.height) : tip.height;

    const out = [];
    for (let h = start; h >= 0 && out.length < limit; h--) {
      const b = this.t.store.mainAt(h);
      if (!b) break;
      out.push(this.kurz(b));
    }
    return { blocks: out };
  }

  private kurz(b: StoredBlock) {
    const block = deserializeBlock(b.body);
    const cb = block.txs[0] as Coinbase;
    return {
      height: b.height,
      hash: toHex(b.hash),
      prevHash: toHex(b.prevHash),
      timestamp: String(b.blockTime),
      difficulty: Number(b.difficulty),
      difficultyWert: b.difficulty.toString(),
      txCount: b.txCount,
      reward: coinbaseTotal(cb).toString(),
      minerAddress: cb.outputs.length === 1
        ? encodeAddress(cb.outputs[0].to) : null,
      // Wie auf dem Server: Selbstauskunft aus dem extra-Feld, meist null.
      finder: finderAnzeige(finderName(toHex(cb.extra))),
      finderRoh: finderName(toHex(cb.extra)),
      recipients: cb.outputs.length,
      sizeBytes: b.body.length,
      extranonce: String(block.header.extranonce),
      nonce: String(block.header.nonce),
    };
  }

  block(hoehe: number) {
    const b = this.t.store.mainAt(hoehe);
    if (!b) return { status: 404, body: { error: 'not_found' } };

    const block = deserializeBlock(b.body);
    return {
      status: 200,
      body: {
        ...this.kurz(b),
        version: block.header.version,
        merkleRoot: toHex(b.merkleRoot),
        stateRoot: toHex(b.stateRoot),
        header: toHex(b.body.slice(0, 136)),
        chainWork: b.chainWork.toString(),
        txs: block.txs.map((t, idx) => this.txAnsicht(t, idx, b)),
      },
    };
  }

  private txAnsicht(t: Tx, idx: number, b: StoredBlock) {
    const basis = {
      txid: toHex(txid(t)), idx,
      type: t.type === TX_COINBASE ? 'coinbase'
        : t.type === TX_SCRIPT_SPEND ? 'script_spend'
        : t.type === TX_BATCH ? 'batch' : 'transfer',
    };
    if (t.type === TX_COINBASE) {
      const mehrere = t.outputs.length > 1;
      return {
        ...basis,
        from: null,
        to: mehrere ? null : encodeAddress(t.outputs[0].to),
        amount: coinbaseTotal(t).toString(),
        fee: '0', nonce: null, memo: toHex(t.extra),
        // Bei mehreren Empfaengern gehoert die Aufteilung sichtbar hierher.
        // Nur die Summe zu zeigen saehe aus, als haette niemand etwas
        // bekommen.
        recipients: mehrere
          ? t.outputs.map(o => ({
              address: encodeAddress(o.to), amount: o.amount.toString(),
            }))
          : null,
      };
    }
    if (t.type === TX_BATCH) {
      let summe = 0n;
      for (const o of t.outputs) summe += o.amount;
      return {
        ...basis,
        from: encodeAddress(t.from),
        to: null,
        amount: summe.toString(),
        fee: t.fee.toString(),
        nonce: String(t.nonce),
        memo: toHex(t.memo),
        recipients: t.outputs.map(o => ({ address: encodeAddress(o.to), amount: o.amount.toString() })),
      };
    }
    return {
      ...basis,
      // Bei einer Skript-Ausgabe ist der Absender die Adresse der Version 1.
      from: encodeAddress(senderRaw(t)),
      to: encodeAddress(t.to),
      amount: t.amount.toString(),
      fee: t.fee.toString(),
      nonce: String(t.nonce),
      memo: toHex(t.memo),
      recipients: null,
      ...(t.type === TX_SCRIPT_SPEND ? { script: toHex(t.script) } : {}),
    };
  }

  // ------------------------------------------------------------- Gebühren

  /**
   * Marktlage -- dieselbe Form wie auf dem Server.
   *
   * KEINE Konsensregel. Wer weniger zahlt als empfohlen, wartet länger;
   * abgelehnt wird er nicht. Würde eine Empfehlung zur Regel, hätten
   * verschiedene Knoten verschiedene Regeln.
   */
  /**
   * Die Marktlage, zwischengespeichert.
   *
   * Neu gerechnet bei jedem neuen Kettenkopf. Bei neuem Mempool-Stand sofort,
   * solange das billig ist; sonst hoechstens alle zehn Rechendauern,
   * mindestens alle zwei Sekunden. Bei einer Welle von Transaktionen kostete
   * sonst jede Abfrage einen vollen Durchlauf -- und die Abfragen kommen
   * gerade dann von ueberall.
   */
  private marktSpeicher: { kopf: string; stand: number; um: number; dauer: number; m: Marktlage; hoehe: number } | null = null;

  markt(): { m: Marktlage; hoehe: number; limit: number; basis: number } {
    const hoehe = this.t.chain.height() + 1;
    const v6 = this.params.v6Height;
    // Plaetze je Block haengen an der Hoehe (2.000 bis Fassung 6, 5.000 ab v6Height).
    const limit = maxTxsAt(hoehe, v6) - 1;
    const basis = transferBytesAt(hoehe, 0, v6);
    const stand = this.t.pool.version();
    const jetzt = Date.now();
    const sp = this.marktSpeicher;
    // Kopf statt Hoehe: Ein Reorg auf gleicher Hoehe aendert den Zustand.
    const kopf = toHex(this.t.chain.tip()?.hash ?? new Uint8Array(0));
    const frisch = sp && sp.kopf === kopf
      && (sp.stand === stand || (sp.dauer >= 20 && jetzt - sp.um < Math.max(2_000, 10 * sp.dauer)));
    if (frisch) return { m: sp!.m, hoehe, limit, basis };

    /*
      Teure Rechnung (bei vollem Mempool rund eine Sekunde): nicht am Stueck
      in dieser Anfrage, sondern im Hintergrund in Scheiben
      (vorschauInScheiben). Bis sie fertig ist, gilt die letzte Marktlage --
      sie ist Sekunden alt, eine Empfehlung, keine Regel. Gerechnet wird am
      Stueck nur, wenn es noch gar keine gibt oder die letzte billig war.
    */
    if (sp && sp.dauer >= MARKT_IN_SCHEIBEN_AB_MS) {
      if (!this.marktRechnet) void this.rechneMarktInScheiben();
      return { m: sp.m, hoehe: sp.hoehe, limit, basis };
    }

    const anfang = Date.now();
    // Untergrenze fuer eine Ueberweisung ohne Notiz -- bei Andrang die
    // gestiegene des Mempools.
    const boden = this.t.pool.mindestGebuehr(hoehe, 0);
    const m = marktlage(this.t.chain.state(), this.t.pool.fuerBlock(hoehe), hoehe, limit, boden, {
      params: this.params, basisBytes: basis, bloecke: VORSCHAU_TIEF, vorgeprueft: true,
    });
    const ende = Date.now();
    this.marktSpeicher = { kopf, stand, um: ende, dauer: ende - anfang, m, hoehe };
    return { m, hoehe, limit, basis };
  }

  private marktRechnet = false;

  /** Die Marktlage im Hintergrund neu rechnen, mit Pausen (siehe markt()). */
  private async rechneMarktInScheiben(): Promise<void> {
    this.marktRechnet = true;
    try {
      const hoehe = this.t.chain.height() + 1;
      const v6 = this.params.v6Height;
      const limit = maxTxsAt(hoehe, v6) - 1;
      const basis = transferBytesAt(hoehe, 0, v6);
      const stand = this.t.pool.version();
      const kopf = toHex(this.t.chain.tip()?.hash ?? new Uint8Array(0));
      const anfang = Date.now();
      const state = this.t.chain.state();
      const mempool = this.t.pool.fuerBlock(hoehe);
      const boden = this.t.pool.mindestGebuehr(hoehe, 0);
      const opt = { params: this.params, basisBytes: basis, bloecke: VORSCHAU_TIEF, vorgeprueft: true } as const;
      // Ein neuer Block mitten in der Rechnung entwertet sie: abbrechen, beim
      // naechsten Abruf beginnt eine neue.
      const kopfAlt = () => toHex(this.t.chain.tip()?.hash ?? new Uint8Array(0)) !== kopf;
      // Als Dauer zaehlt die Rechenzeit, nicht die Wartezeit in den Pausen --
      // sonst wuerde die Marktlage bei Andrang immer seltener erneuert.
      let gewartet = 0;
      const pause = () => { const t = Date.now(); return new Promise<void>(r => setImmediate(() => { gewartet += Date.now() - t; r(); })); };
      const v = await vorschauInScheiben(state, mempool, hoehe, VORSCHAU_TIEF, limit, this.params,
        { vorgeprueft: true }, { abbrechen: kopfAlt, pause });
      if (!v || kopfAlt()) return;
      const m = marktlage(state, mempool, hoehe, limit, boden, { ...opt, vorschau: v });
      this.marktSpeicher = { kopf, stand, um: Date.now(), dauer: Date.now() - anfang - gewartet, m, hoehe };
    } catch {
      // Die naechste Abfrage versucht es neu; eine Empfehlung darf den Knoten nie stoeren.
    } finally {
      this.marktRechnet = false;
    }
  }

  /**
   * Marktlage -- dieselbe Form wie auf dem Server.
   *
   * KEINE Konsensregel. Wer weniger zahlt als empfohlen, wartet länger;
   * abgelehnt wird er nicht. Würde eine Empfehlung zur Regel, hätten
   * verschiedene Knoten verschiedene Regeln.
   */
  fees(such: URLSearchParams) {
    const { m, hoehe, limit, basis } = this.markt();
    const abV3 = hoehe >= (this.t.params?.feeV3Height ?? FEE_V3_HEIGHT);
    // Untergrenze je Byte: der Weiterleitungs-Satz, bei Andrang die
    // gestiegene Untergrenze. Auf ganze Einheiten aufgerundet -- wer damit
    // rechnet, liegt nie darunter.
    const untergrenze = Math.ceil(this.t.pool.untergrenzeJeByte());
    const jeByte = abV3 ? BigInt(untergrenze) : null;
    const boden = this.t.pool.mindestGebuehr(hoehe, 0);

    const roh = such.get('fee');
    let eigene = null;
    if (roh !== null && /^\d+$/.test(roh)) {
      const p = position(this.t.pool.alle(), BigInt(roh));
      const block = blockFuerSatz(m.vorschau, Number(roh) / basis, limit, VORSCHAU_TIEF);
      eigene = { fee: roh, rang: p.rang, von: p.von, block, reicht: BigInt(roh) >= boden };
    }

    const v6 = this.params.v6Height;
    const satz = (x: number) => (Math.ceil(x * 1000) / 1000).toString();
    return {
      minFee: boden.toString(),
      /**
       * Untergrenze je Byte fuer jede Groesse. Seit Fassung 3 der
       * Weiterleitungs-Satz -- bei Andrang die gestiegene Untergrenze des
       * Mempools. Unter `mindestJeByte * Bytes` nimmt dieser Knoten nichts an.
       */
      mindestJeByte: jeByte === null ? null : jeByte.toString(),
      hoehe,
      /*
        Was eine Wallet fuer den naechsten Block bauen muss (CONSENSUS_V6.md
        3 und 16): Fassung 1 vor, 2 ab der Aktivierungshoehe; die Groesse
        ohne Notiz dazu, damit sie die Gebuehr je Byte selbst rechnet. In
        den letzten Bloecken vor der Hoehe `sendepause`: nichts einreichen.
      */
      fassung: transferVersionAt(hoehe, v6),
      basisBytes: basis,
      sendepause: sendepause(hoehe, v6),
      aktivierung: naechsteAktivierung(this.params),
      wartend: m.wartend,
      plaetzeJeBlock: m.plaetzeJeBlock,
      andrang: m.andrang,
      kappung: m.kappung?.toString() ?? null,
      stufen: {
        langsam: { fee: m.langsam.fee.toString(), block: m.langsam.block, jeByte: satz(m.langsam.jeByte) },
        normal: { fee: m.normal.fee.toString(), block: m.normal.block, jeByte: satz(m.normal.jeByte) },
        schnell: { fee: m.schnell.fee.toString(), block: m.schnell.block, jeByte: satz(m.schnell.jeByte) },
      },
      /** Die naechsten Bloecke der Warteschlange (hoechstens VORSCHAU_ANZEIGE). */
      bloecke: m.bloecke.slice(0, VORSCHAU_ANZEIGE).map(b => ({
        block: b.block, hoehe: hoehe + b.block - 1, anzahl: b.anzahl,
        minFee: b.minFee.toString(), minJeByte: satz(b.minJeByte),
      })),
      /** Wie viele Bloecke die ganze Vorschau braucht, und wie viele Transaktionen darin stehen. */
      bloeckeGesamt: m.bloecke.length,
      inVorschau: m.vorschau.plaetze.size,
      vorschauTiefe: VORSCHAU_TIEF,
      blockzeit: Number(TARGET_BLOCK_TIME),
      mempoolBytes: this.t.pool.belegt(),
      mempoolMaxBytes: this.t.pool.maxBytes,
      eigene,
      hinweis: m.andrang
        ? 'Voraussichtlich, unter der Annahme dass nichts Neues dazukommt.'
        : 'Kein Andrang -- die Mindestgebühr genügt für den nächsten Block.',
    };
  }

  /** Wo steht eine wartende Transaktion, und wann ist sie voraussichtlich dran? */
  warteplatz(hex: string): { block: number | null; hoehe: number | null; minuten: number | null } {
    const { m, hoehe } = this.markt();
    const b = m.vorschau.plaetze.get(hex) ?? null;
    return {
      block: b,
      hoehe: b === null ? null : hoehe + b - 1,
      minuten: b === null ? null : Math.round(b * Number(TARGET_BLOCK_TIME) / 60),
    };
  }

  // ---------------------------------------------------------------- Konten

  account(adresse: string) {
    let roh: Uint8Array;
    try { roh = decodeAddress(adresse); }
    catch { return { status: 400, body: { error: 'bad_address' } }; }

    const konto = getAccount(this.t.chain.state(), roh);
    const key = toHex(roh);
    const tip = this.t.chain.tip();

    const verlauf: unknown[] = [];
    let gefunden = 0;
    let poolAnteile = 0;

    /*
      ZWEI GRENZEN, DIE FRUEHER EINE WAREN

      Der Verlauf zeigt 40 Eintraege -- das ist eine Anzeigegrenze. Die
      Zaehler "gefunden" und "poolAnteile" sind etwas anderes: eine Auskunft
      ueber die ganze durchsuchte Tiefe.

      Vorher brach die Schleife ab, sobald 40 Verlaufseintraege beisammen
      waren, und nahm die Zaehler mit. blocksFound war damit nie groesser
      als 40 -- bei einer Wallet mit 1158 gefundenen Bloecken stand dort 40,
      und das sah aus wie eine Zahl und war eine Abbruchbedingung.

      Jetzt zaehlen die Zaehler ueber die volle Tiefe; nur das Anhaengen an
      den Verlauf hoert bei 40 auf.

      WAS DAS KOSTET: Frueher las jeder Aufruf bis zu VERLAUF_TIEFE Bloecke.
      Heute kommen Zaehler und Fundstellen aus dem Verzeichnis, das bei
      jedem neuen Block und jedem Reorg fortgeschrieben wird
      (kettenIndex.ts); gelesen werden nur die Bloecke fuer den Verlauf.

      UND DIE EHRLICHKEIT DAZU: Auch so ist blocksFound nicht "alle Bloecke
      seit Genesis", sondern "alle innerhalb der letzten VERLAUF_TIEFE".
      Solange die Kette kuerzer ist, ist das dasselbe. Danach nicht mehr --
      deshalb steht historyDepth in der Antwort.
    */
    const bis = tip ? Math.max(0, tip.height - (this.t.verlaufTiefe ?? VERLAUF_TIEFE)) : 0;

    /*
      Aus dem Verzeichnis (kettenIndex.ts) statt durch die Kette.

      Gezaehlt wird ueber die Eintraege -- sie tragen die Art. Gelesen werden
      nur die Bloecke, aus denen der Verlauf seine hoechstens 40 Zeilen
      nimmt. Reihenfolge wie vorher: Hoehe absteigend, innerhalb eines
      Blocks nach der Stelle im Block.
    */
    this.index.nachziehen();
    const eintraege = this.index.eintraege(key);
    let unten = eintraege.length;          // erster Eintrag innerhalb der Tiefe
    while (unten > 0 && hoeheVon(eintraege[unten - 1]) >= bis) unten--;
    for (let i = unten; i < eintraege.length; i++) {
      const art = artVon(eintraege[i]);
      if (art === ART_FUND) gefunden++;
      else if (art === ART_POOL) poolAnteile++;
    }

    /*
      idx ist die Stelle der Transaktion im Block -- dieselbe Zahl wie
      transactions.idx im Spiegel. Die Wallet erkennt einen Eintrag an
      (txid, idx, Art); ohne idx hielte sie Eintraege vom Knoten und vom
      Spiegel fuer verschiedene und meldete Bekanntes als neu.
    */
    let oben = eintraege.length;
    while (oben > unten && verlauf.length < 40) {
      const h = hoeheVon(eintraege[oben - 1]);
      let anfang = oben - 1;
      while (anfang > unten && hoeheVon(eintraege[anfang - 1]) === h) anfang--;
      const b = this.t.store.mainAt(h);
      if (b) {
        const block = deserializeBlock(b.body);
        for (let i = anfang; i < oben && verlauf.length < 40; i++) {
          const t = block.txs[stelleVon(eintraege[i])];
          if (t.type === TX_COINBASE) {
            const meiner = t.outputs.find(o => toHex(o.to) === key)!;
            verlauf.push({
              txid: toHex(txid(t)), height: h, idx: stelleVon(eintraege[i]), timestamp: String(b.blockTime),
              kind: t.outputs.length === 1 ? 'reward' : 'pool',
              counterparty: null,
              amount: meiner.amount.toString(), fee: '0', memo: toHex(t.extra),
              shares: t.outputs.length > 1 ? t.outputs.length : undefined,
            });
            continue;
          }
          // Eingang: der eigene Anteil (bei einer Sammelzahlung nur der
          // eigene Ausgang). Ausgang: die Summe; Gegenpartei nur, wenn es
          // genau eine gibt.
          const absender = senderRaw(t);
          const meine = spendOutputs(t).filter(o => toHex(o.to) === key);
          const ein = meine.length > 0 && toHex(absender) !== key;
          let eingang = 0n;
          for (const o of meine) eingang += o.amount;
          const einziger = spendOutputs(t).length === 1 ? spendOutputs(t)[0].to : null;
          verlauf.push({
            txid: toHex(txid(t)), height: h, idx: stelleVon(eintraege[i]), timestamp: String(b.blockTime),
            kind: ein ? 'in' : 'out',
            counterparty: ein ? encodeAddress(absender) : einziger ? encodeAddress(einziger) : null,
            amount: (ein ? eingang : spendAmount(t)).toString(), fee: t.fee.toString(), memo: toHex(t.memo),
          });
        }
      }
      oben = anfang;
    }

    // Wartende Transaktionen -- sie zaehlen noch nicht zum Guthaben, aber
    // der Nutzer soll sehen, dass sie unterwegs sind.
    // Beide Richtungen: Der Absender sieht, dass seine Zahlung unterwegs
    // ist -- und der Empfaenger auch, nicht erst mit dem naechsten Block.
    const wartend = this.t.pool.zuKonto(key)
      .map(t => ({
        txid: toHex(txid(t)),
        kind: toHex(senderRaw(t)) === key ? 'out' : 'in',
        from: encodeAddress(senderRaw(t)),
        to: spendOutputs(t).length === 1 ? encodeAddress(spendOutputs(t)[0].to) : null,
        amount: spendAmount(t).toString(),
        fee: t.fee.toString(),
        nonce: String(t.nonce),
        memo: toHex(t.memo),
        /** Voraussichtlich im wievielten Block (1 = naechster), null = noch nicht absehbar. */
        block: this.markt().m.vorschau.plaetze.get(toHex(txid(t))) ?? null,
      }));
    // Die Nonce, die die NAECHSTE Zahlung tragen muss: Zustand plus alles,
    // was von dieser Adresse schon wartet. Mit der reinen Zustands-Nonce
    // wuerde eine zweite Zahlung als Ersatz der ersten gelten.
    const naechsteNonce = konto.nonce + BigInt(wartend.filter(w => w.kind === 'out').length);

    return {
      status: 200,
      body: {
        address: encodeAddress(roh),
        balance: konto.balance.toString(),
        nonce: konto.nonce.toString(),
        nextNonce: naechsteNonce.toString(),
        blocksFound: gefunden,
        poolRewards: poolAnteile,
        pending: wartend,
        history: verlauf,
        // Ehrlich dazusagen, wie weit gesucht wurde -- sonst haelt jemand
        // einen abgeschnittenen Verlauf fuer vollstaendig.
        historyDepth: (tip?.height ?? -1) - bis + 1,
      },
    };
  }

  // ----------------------------------------------------------------- Suche

  search(such: URLSearchParams) {
    const q = (such.get('q') ?? '').trim().toLowerCase();
    if (!q) return { kind: 'leer' };

    if (q.startsWith('ysr1')) {
      try {
        const roh = decodeAddress(q);
        const konto = getAccount(this.t.chain.state(), roh);
        return {
          kind: 'address', address: encodeAddress(roh),
          bekannt: konto.balance > 0n || konto.nonce > 0n,
          balance: konto.balance.toString(),
        };
      } catch { return { kind: 'nichts', hinweis: 'Keine gültige YSKAR-Adresse.' }; }
    }

    if (/^\d+$/.test(q)) {
      const h = Number(q);
      return this.t.store.mainAt(h)
        ? { kind: 'block', height: h }
        : { kind: 'nichts', hinweis: `Block ${h} gibt es (noch) nicht.` };
    }

    if (/^[0-9a-f]{64}$/.test(q)) {
      const b = this.t.store.get(fromHex(q));
      if (b) return { kind: 'block', height: b.height };

      const gefunden = this.sucheTx(q);
      if (gefunden) return { kind: 'tx', txid: q, height: gefunden.hoehe };

      const offen = this.t.pool.get(q);
      if (offen) return { kind: 'tx', txid: q, height: null, pending: true };

      return { kind: 'nichts', hinweis: 'Kein Block und keine Transaktion damit.' };
    }

    return { kind: 'nichts', hinweis: 'Adresse, Transaktion, Höhe oder Blockhash.' };
  }

  /**
   * Eine Transaktion der aktiven Kette finden -- innerhalb derselben Tiefe
   * wie bisher, aber ueber das Verzeichnis: ein Block statt bis zu 5.000.
   */
  private sucheTx(hex: string): { hoehe: number; tx: Tx } | null {
    const tip = this.t.chain.tip();
    if (!tip) return null;
    const bis = Math.max(0, tip.height - (this.t.verlaufTiefe ?? VERLAUF_TIEFE));
    this.index.nachziehen();
    const h = this.index.hoeheVonTx(hex);
    if (h === null || h < bis || h > tip.height) return null;
    const b = this.t.store.mainAt(h);
    if (!b) return null;
    for (const t of deserializeBlock(b.body).txs) {
      if (toHex(txid(t)) === hex) return { hoehe: h, tx: t };
    }
    return null;
  }

  tx(hex: string) {
    const gefunden = this.sucheTx(hex);
    if (gefunden) {
      const b = this.t.store.mainAt(gefunden.hoehe)!;
      const block = deserializeBlock(b.body);
      const idx = block.txs.findIndex(t => toHex(txid(t)) === hex);
      return {
        status: 200,
        body: {
          ...this.txAnsicht(gefunden.tx, idx, b),
          status: 'confirmed',
          height: gefunden.hoehe,
          blockHash: toHex(b.hash),
          timestamp: String(b.blockTime),
        },
      };
    }

    const offen = this.t.pool.get(hex);
    if (offen) {
      return {
        status: 200,
        body: {
          txid: hex, status: 'pending', height: null, blockHash: null,
          timestamp: null,
          type: offen.type === TX_SCRIPT_SPEND ? 'script_spend' : offen.type === TX_BATCH ? 'batch' : 'transfer',
          from: encodeAddress(senderRaw(offen)),
          to: spendOutputs(offen).length === 1 ? encodeAddress(spendOutputs(offen)[0].to) : null,
          amount: spendAmount(offen).toString(), fee: offen.fee.toString(),
          nonce: String(offen.nonce), memo: toHex(offen.memo),
          recipients: offen.type === TX_BATCH
            ? offen.outputs.map(o => ({ address: encodeAddress(o.to), amount: o.amount.toString() })) : null,
          // Wo sie in der Warteschlange steht: im wievielten Block, an welcher
          // Hoehe, in etwa wie vielen Minuten. Voraussichtlich -- kommt etwas
          // mit hoeherer Gebuehr dazu, rutscht sie nach hinten.
          warteplatz: this.warteplatz(hex),
        },
      };
    }
    return { status: 404, body: { error: 'not_found' } };
  }

  // --------------------------------------------------- Rohe Bloecke

  /** Fuer andere Knoten und den Beobachter -- stapelweise rohe Koerper. */
  sync(such: URLSearchParams) {
    const from = Math.max(0, Number(such.get('from') ?? 0) || 0);
    const count = grenze(such.get('count'), 200, 200);
    const tip = this.t.chain.tip();
    if (!tip) return { from, blocks: [], tip: -1 };

    const out = [];
    for (let h = from; h <= tip.height && out.length < count; h++) {
      const b = this.t.store.mainAt(h);
      if (!b) break;
      out.push({ height: h, hash: toHex(b.hash), body: toHex(b.body) });
    }
    return { from, blocks: out, tip: tip.height };
  }
}

function grenze(roh: string | null, vorgabe: number, max: number): number {
  const n = roh === null ? vorgabe : Number(roh);
  if (!Number.isFinite(n) || n <= 0) return vorgabe;
  return Math.min(Math.floor(n), max);
}
