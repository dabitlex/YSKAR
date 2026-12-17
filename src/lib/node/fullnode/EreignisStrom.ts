/**
 * Ereignis-Strom fuer Entwickler: GET /api/v2/events (docs/API.md).
 *
 * WOFUER
 *
 * Wer bisher wissen wollte, ob ein neuer Block da ist oder eine Zahlung an
 * eine Adresse bestaetigt wurde, musste immer wieder fragen -- ein Shop mit
 * hundert offenen Rechnungen hundertmal alle paar Sekunden. Hier verbindet
 * sich ein Programm einmal und bekommt die Meldungen von selbst
 * (Server-Sent Events, eine HTTP-Antwort, die offen bleibt).
 *
 * NUR LESEN
 *
 * Der Strom meldet, was ohnehin oeffentlich in der Kette steht. Er nimmt
 * nichts an, ruft niemanden auf (keine Webhooks) und kennt keine Schluessel.
 *
 * WOHER DIE BLOECKE KOMMEN
 *
 * Bloecke erreichen den Knoten auf drei Wegen (P2P, HTTP-Abgleich, eigenes
 * Mining). Statt an jedem Weg einen Haken anzubringen, schaut der Strom
 * einmal je Sekunde auf den Kettenkopf und vergleicht mit dem, was er
 * zuletzt gemeldet hat. Das faengt jeden Weg, auch kuenftige, und auch
 * Reorgs: Ein gemeldeter Block, der nicht mehr auf der aktiven Kette liegt,
 * wird als zurueckgenommen gemeldet.
 *
 * WIEDERAUFNAHME
 *
 * Jede Block- und Reorg-Meldung hat eine Kennung ("<lauf>-<nummer>"). Reisst
 * die Verbindung ab, schickt der Browser (EventSource) die letzte Kennung
 * von selbst mit; andere Programme setzen den Kopf Last-Event-ID oder
 * ?lastEventId=. Was danach kam, wird nachgeliefert, solange es noch im
 * Puffer liegt. Sonst -- oder nach einem Neustart des Knotens (neuer Lauf) --
 * kommt "reset": Der Client liest den Stand dann einmal ueber die normalen
 * Abfragen nach.
 *
 * Zahlungs-Meldungen (tx) haben keine eigene Kennung. Sie kommen VOR der
 * Block-Meldung, zu der sie gehoeren. Reisst die Verbindung zwischen ihnen
 * ab, ist die Kennung des Blocks noch nicht beim Client -- er bekommt den
 * Block samt Zahlungen beim Wiederverbinden noch einmal. Doppelt ist
 * moeglich, verloren nicht; Clients erkennen Doppeltes an der txid.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { decodeAddress } from '../../core/address.ts';

/** Eine Zahlung, wie GET /blocks/:hoehe sie zeigt (ReadApi.txAnsicht). */
export interface StromTx {
  txid: string;
  idx: number;
  type: string;
  from: string | null;
  to: string | null;
  amount: string;
  fee: string;
  recipients?: { address: string; amount: string }[] | null;
  [feld: string]: unknown;
}

/** Ein Block, wie GET /blocks/:hoehe ihn zeigt. */
export interface StromBlock {
  height: number;
  hash: string;
  prevHash: string;
  timestamp: string;
  txCount: number;
  txs: StromTx[];
  [feld: string]: unknown;
}

/** Was der Strom von der Kette braucht. */
export interface StromQuelle {
  /** Aktiver Kopf, null bei leerer Kette. */
  kopf(): { height: number; hash: string } | null;
  /** Hash des Blocks dieser Hoehe auf der aktiven Kette. */
  hashBei(hoehe: number): string | null;
  /** Der Block dieser Hoehe auf der aktiven Kette. */
  block(hoehe: number): StromBlock | null;
}

export interface StromOptionen {
  /** So viele Meldungen (block, reorg, reset) bleiben zum Nachliefern. */
  puffer: number;
  /** Mehr neue Bloecke auf einmal werden nicht einzeln gemeldet, sondern als reset. */
  maxNachholen: number;
  /** So viele neue Bloecke werden je Takt gelesen und gemeldet, der Rest im naechsten. */
  jeTakt: number;
  /**
   * Beim Nachliefern MIT Adressen hoechstens so viele Bloecke. Jeder muss
   * dafuer ganz gelesen werden; wer sich mit einer alten Kennung immer
   * wieder verbindet, soll den Knoten nicht damit beschaeftigen koennen.
   */
  maxNachliefernMitAdressen: number;
  /** Gleichzeitige Verbindungen insgesamt. */
  maxStroeme: number;
  /** Gleichzeitige Verbindungen je Absender (nur, wenn der Absender bekannt ist). */
  maxJeAbsender: number;
  /** Hoechstens so viele Adressen je Verbindung. */
  maxAdressen: number;
  /** So oft wird nach dem Kopf gesehen. */
  taktMs: number;
  /** Lebenszeichen, damit Proxys die stille Verbindung nicht schliessen. */
  pingMs: number;
  /** Staut sich mehr als so viel ungesendet, wird die Verbindung getrennt. */
  maxStau: number;
}

export const STROM_VORGABE: StromOptionen = {
  puffer: 256,
  maxNachholen: 100,
  jeTakt: 10,
  maxNachliefernMitAdressen: 32,
  maxStroeme: 500,
  maxJeAbsender: 5,
  maxAdressen: 20,
  taktMs: 1_000,
  pingMs: 20_000,
  maxStau: 1 << 20,
};

/** So viele Bloecke unter dem Kopf gelten beim Start als gemeldet. */
const RUECKBLICK_START = 32;

/** Fassung des Formats. Steigt nur bei Aenderungen, die alte Clients brechen. */
export const STROM_FORMAT = 1;

type Art = 'block' | 'reorg' | 'reset';

interface Meldung {
  id: string;
  nr: number;
  art: Art;
  daten: Record<string, unknown>;
  /** Nur bei block: Hoehe und Hash, um die Zahlungen nachzulesen. */
  hoehe?: number;
  hash?: string;
}

interface Zahlungen {
  txs: StromTx[];
  /** Adresse -> Stellen in txs, aufsteigend. */
  jeAdresse: Map<string, number[]>;
}

interface Kunde {
  res: ServerResponse;
  absender: string | null;
  /** null = keine Zahlungs-Meldungen, nur Bloecke. */
  adressen: Set<string> | null;
}

export class EreignisStrom {
  private readonly q: StromQuelle;
  private readonly o: StromOptionen;
  /** Kennung dieses Laufs: Nach einem Neustart passen alte Kennungen nicht mehr. */
  readonly lauf: string;
  private nr = 0;
  private meldungen: Meldung[] = [];
  /** Zuletzt gemeldete Bloecke der aktiven Kette, aufsteigend. */
  private gemeldet: { height: number; hash: string }[] = [];
  private kunden = new Set<Kunde>();
  private uhren: ReturnType<typeof setInterval>[] = [];
  /**
   * Zahlungen der zuletzt gelesenen Bloecke (Hash -> Zahlungen), wenige.
   * Je Block einmal nach Adresse sortiert: Bei vielen Clients prueft sonst
   * jeder einzeln alle Zahlungen eines grossen Blocks.
   */
  private zahlungen = new Map<string, Zahlungen>();
  /** Abgewiesene Verbindungen seit dem Start (fuer /status). */
  abgewiesen = 0;

  constructor(quelle: StromQuelle, opt: Partial<StromOptionen> = {}, lauf?: string) {
    this.q = quelle;
    this.o = { ...STROM_VORGABE, ...opt };
    this.lauf = lauf ?? Date.now().toString(36);
    // Die letzten Bloecke gelten als gemeldet. So erkennt schon der erste
    // Takt nach dem Start einen Reorg, statt nur "reset" zu sagen.
    const k = quelle.kopf();
    if (k) this.gemeldet = this.rueckblick(k);
  }

  /** Der Kopf und die Bloecke darunter, wie sie jetzt auf der aktiven Kette liegen. */
  private rueckblick(k: { height: number; hash: string }): { height: number; hash: string }[] {
    const liste: { height: number; hash: string }[] = [];
    for (let h = Math.max(0, k.height - RUECKBLICK_START + 1); h < k.height; h++) {
      const hash = this.q.hashBei(h);
      if (hash) liste.push({ height: h, hash });
    }
    liste.push(k);
    return liste;
  }

  /** Zeitgeber starten. Ohne start() geht nur takt() von Hand (Tests). */
  start(): void {
    if (this.uhren.length) return;
    const t = setInterval(() => { try { this.takt(); } catch { /* naechster Takt */ } }, this.o.taktMs);
    const p = setInterval(() => this.ping(), this.o.pingMs);
    t.unref?.(); p.unref?.();
    this.uhren.push(t, p);
  }

  /** Zeitgeber anhalten und alle Verbindungen beenden. */
  stop(): void {
    for (const u of this.uhren) clearInterval(u);
    this.uhren = [];
    for (const k of this.kunden) { try { k.res.end(); } catch { /* schon weg */ } }
    this.kunden.clear();
  }

  verbindungen(): number { return this.kunden.size; }

  /**
   * Nach dem Kopf sehen und melden, was sich geaendert hat.
   *
   * Laeuft je Sekunde von selbst; oeffentlich, damit Tests den Takt setzen.
   */
  takt(): void {
    const k = this.q.kopf();
    if (!k) return;
    const oben = this.gemeldet[this.gemeldet.length - 1];
    if (oben && oben.hash === k.hash) return;

    // Hoehe des letzten Blocks, der gemeldet ist und noch auf der aktiven
    // Kette liegt. -1: Die Kette war beim Start leer, alles ab 0 ist neu.
    let basis = -1;
    if (oben) {
      let i = this.gemeldet.length - 1;
      while (i >= 0 && this.q.hashBei(this.gemeldet[i].height) !== this.gemeldet[i].hash) i--;

      if (i < 0) {
        // Tiefer umgebaut, als wir zurueckblicken: einzeln nicht zu melden.
        this.melde('reset', { reason: 'deep_reorg', tip: k });
        this.gemeldet = this.rueckblick(k);
        return;
      }

      basis = this.gemeldet[i].height;
      const weg = this.gemeldet.slice(i + 1);
      if (weg.length) {
        this.melde('reorg', {
          forkHeight: basis,
          removed: weg.slice().reverse(),
          tip: k,
        });
        this.gemeldet = this.gemeldet.slice(0, i + 1);
      }
    }

    if (k.height - basis > this.o.maxNachholen) {
      // Etwa nach langem Abgleich. Tausend Meldungen hilft niemandem.
      this.melde('reset', { reason: 'catch_up', fromHeight: basis + 1, tip: k });
      this.gemeldet = this.rueckblick(k);
      return;
    }

    /*
      Hoechstens jeTakt Bloecke auf einmal, der Rest im naechsten Takt.
      Ein Block mit tausenden Zahlungen kostet beim Lesen Zeit, und in der
      Zeit nimmt der Knoten nichts anderes an -- keinen Share, keinen Block.
    */
    const bis = Math.min(k.height, basis + this.o.jeTakt);
    for (let h = basis + 1; h <= bis; h++) {
      const b = this.q.block(h);
      if (!b) break;
      this.merkeZahlungen(b.hash, b.txs);
      const { txs: _ohne, ...kurz } = b;
      this.melde('block', kurz, b.height, b.hash);
      this.gemeldet.push({ height: b.height, hash: b.hash });
    }
    if (this.gemeldet.length > 2 * this.o.maxNachholen) {
      this.gemeldet = this.gemeldet.slice(-this.o.maxNachholen);
    }
  }

  /**
   * Eine Verbindung annehmen: GET /api/v2/events.
   *
   * Antwortet selbst -- auch mit Fehlern (400, 429, 503).
   */
  verbinde(req: IncomingMessage, res: ServerResponse, absender: string | null, such: URLSearchParams): void {
    const adressen = this.liesAdressen(such.get('addresses'));
    if (adressen === 'zu_viele') {
      return fehler(res, 400, 'too_many_addresses', `At most ${this.o.maxAdressen} addresses per connection.`);
    }
    if (adressen === 'ungueltig') return fehler(res, 400, 'bad_address');

    if (this.kunden.size >= this.o.maxStroeme) {
      this.abgewiesen++;
      return fehler(res, 503, 'too_many_streams', 'This node has no room for more event streams right now.', 30);
    }
    if (absender !== null) {
      let n = 0;
      for (const k of this.kunden) if (k.absender === absender) n++;
      if (n >= this.o.maxJeAbsender) {
        this.abgewiesen++;
        return fehler(res, 429, 'too_many_streams',
          `At most ${this.o.maxJeAbsender} event streams per client -- close one first.`, 30);
      }
    }

    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'connection': 'keep-alive',
      // nginx und manche Proxys puffern sonst bis zum Ende -- das es nie gibt.
      'x-accel-buffering': 'no',
    });
    res.flushHeaders?.();

    const kunde: Kunde = { res, absender, adressen };
    this.kunden.add(kunde);
    // An der ANTWORT: "close" der Anfrage kann schon kommen, wenn sie nur
    // fertig gelesen ist -- die Verbindung steht dann noch.
    const weg = () => { this.kunden.delete(kunde); };
    res.on('close', weg);
    res.on('error', weg);

    this.schreibe(kunde, 'retry: 5000\n\n');
    const k = this.q.kopf();
    this.schreibe(kunde, rahmen(null, 'hello', {
      format: STROM_FORMAT,
      tip: k,
      addresses: adressen ? [...adressen] : [],
      lastEventId: this.meldungen.length ? this.meldungen[this.meldungen.length - 1].id : null,
    }));

    const letzte = (req.headers['last-event-id'] as string | undefined) ?? such.get('lastEventId');
    if (letzte) this.nachliefern(kunde, letzte.trim());
  }

  // ------------------------------------------------------------- intern

  private nachliefern(kunde: Kunde, letzte: string): void {
    const m = /^([0-9a-z]{1,16})-(\d{1,12})$/.exec(letzte);
    const nr = m && m[1] === this.lauf ? Number(m[2]) : null;
    const aeltester = this.meldungen.length ? this.meldungen[0].nr : this.nr + 1;
    // Mit Adressen muss jeder nachzuliefernde Block ganz gelesen werden.
    const bloecke = nr === null ? 0
      : this.meldungen.filter(mm => mm.nr > nr && mm.art === 'block').length;
    // Lueckenlos nur, wenn die Meldung direkt nach "letzte" noch im Puffer liegt.
    // Die Nummern eines Laufs sind lueckenlos vergeben: Jede bis this.nr gab es.
    if (nr === null || nr > this.nr || nr + 1 < aeltester
        || (kunde.adressen && bloecke > this.o.maxNachliefernMitAdressen)) {
      this.sende(kunde, {
        id: '', nr: 0, art: 'reset',
        daten: { reason: nr === null ? 'unknown_event_id' : 'too_old', tip: this.q.kopf() },
      }, false);
      return;
    }
    for (const mm of this.meldungen) if (mm.nr > nr) this.sende(kunde, mm, true);
  }

  private melde(art: Art, daten: Record<string, unknown>, hoehe?: number, hash?: string): void {
    this.nr++;
    const m: Meldung = { id: `${this.lauf}-${this.nr}`, nr: this.nr, art, daten, hoehe, hash };
    this.meldungen.push(m);
    if (this.meldungen.length > this.o.puffer) this.meldungen.shift();
    for (const k of [...this.kunden]) this.sende(k, m, true);
  }

  private sende(kunde: Kunde, m: Meldung, mitId: boolean): void {
    if (m.art === 'block' && kunde.adressen && m.hash !== undefined && m.hoehe !== undefined) {
      const z = this.zahlungenVon(m.hoehe, m.hash);
      // Nur die Stellen der eigenen Adressen, in Blockreihenfolge, jede einmal.
      const stellen = new Set<number>();
      for (const a of kunde.adressen) for (const i of z.jeAdresse.get(a) ?? []) stellen.add(i);
      for (const i of [...stellen].sort((x, y) => x - y)) {
        const tx = z.txs[i];
        const beteiligt = beteiligte(tx).filter(a => kunde.adressen!.has(a));
        this.schreibe(kunde, rahmen(null, 'tx', {
          ...tx, height: m.hoehe, blockHash: m.hash, addresses: beteiligt,
        }));
      }
    }
    this.schreibe(kunde, rahmen(mitId && m.id ? m.id : null, m.art, m.daten));
  }

  private merkeZahlungen(hash: string, txs: StromTx[]): Zahlungen {
    const jeAdresse = new Map<string, number[]>();
    txs.forEach((tx, i) => {
      for (const a of beteiligte(tx)) {
        const liste = jeAdresse.get(a);
        if (liste) liste.push(i); else jeAdresse.set(a, [i]);
      }
    });
    const z = { txs, jeAdresse };
    this.zahlungen.set(hash, z);
    while (this.zahlungen.size > 8) this.zahlungen.delete(this.zahlungen.keys().next().value!);
    return z;
  }

  /** Zahlungen eines gemeldeten Blocks -- nur, solange er auf der aktiven Kette liegt. */
  private zahlungenVon(hoehe: number, hash: string): Zahlungen {
    const gemerkt = this.zahlungen.get(hash);
    if (gemerkt) return gemerkt;
    const leer: Zahlungen = { txs: [], jeAdresse: new Map() };
    if (this.q.hashBei(hoehe) !== hash) return leer;
    const b = this.q.block(hoehe);
    return b && b.hash === hash ? this.merkeZahlungen(hash, b.txs) : leer;
  }

  private schreibe(kunde: Kunde, text: string): void {
    const res = kunde.res;
    if (res.destroyed || res.writableEnded) { this.kunden.delete(kunde); return; }
    res.write(text);
    // Wer nicht mitliest, darf den Speicher des Knotens nicht fuellen.
    if (res.writableLength > this.o.maxStau) {
      this.kunden.delete(kunde);
      res.destroy();
    }
  }

  private ping(): void {
    for (const k of [...this.kunden]) this.schreibe(k, ': ping\n\n');
  }

  private liesAdressen(roh: string | null): Set<string> | null | 'zu_viele' | 'ungueltig' {
    if (roh === null || roh.trim() === '') return null;
    const teile = [...new Set(roh.split(',').map(t => t.trim().toLowerCase()).filter(Boolean))];
    if (teile.length > this.o.maxAdressen) return 'zu_viele';
    for (const a of teile) {
      try { decodeAddress(a); } catch { return 'ungueltig'; }
    }
    return new Set(teile);
  }
}

/** Alle Adressen, die an einer Zahlung beteiligt sind. */
function beteiligte(tx: StromTx): string[] {
  const s = new Set<string>();
  if (tx.from) s.add(tx.from);
  if (tx.to) s.add(tx.to);
  for (const r of tx.recipients ?? []) s.add(r.address);
  return [...s];
}

/** Eine SSE-Meldung. Daten sind JSON in einer Zeile -- kein Zeilenumbruch moeglich. */
function rahmen(id: string | null, art: string, daten: unknown): string {
  return `${id ? `id: ${id}\n` : ''}event: ${art}\ndata: ${JSON.stringify(daten)}\n\n`;
}

function fehler(res: ServerResponse, status: number, error: string, detail?: string, retryAfter?: number): void {
  const text = JSON.stringify({ error, ...(detail ? { detail } : {}), ...(retryAfter ? { retryAfter } : {}) });
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(text),
    ...(retryAfter ? { 'retry-after': String(retryAfter) } : {}),
  });
  res.end(text);
}
