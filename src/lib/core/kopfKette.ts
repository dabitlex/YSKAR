/**
 * Header-Kette pruefen (SPV, Phase 2): Was ein leichter Client mit den
 * Headern aus GET /api/v2/headers macht -- die Referenz, der die
 * Kotlin-Wallet folgt. Format und Ablauf: docs/SPV_HEADERS.md.
 *
 * Der Client kennt keine Bloecke, nur Header. Er beginnt an einem Anker:
 * KOPF_ANKER_LAENGE aufeinanderfolgende Header, deren letzter Hash fest in
 * der App steht (ankerPruefen). Ab dort prueft er jeden weiteren Header mit
 * GENAU den Kopf-Regeln des Knotens, in derselben Reihenfolge wie
 * ChainManager.accept und validateBlock:
 *
 *   1. lesbar, Proof of Work gegen die genannte Difficulty, Versionsregel
 *      (precheckHeader)
 *   2. Hoehe = Vorgaenger + 1, prevHash = Hash des Vorgaengers
 *   3. Zeitstempel: Median der letzten 11 und Zukunftsgrenze
 *      (checkTimestamp), dann "nicht vor dem Vorgaenger" (checkParentTimestamp)
 *   4. Difficulty im zulaessigen Bereich (checkDifficulty)
 *
 * Was diese Pruefung NICHT leistet: Sie prueft keine Transaktionen und keinen
 * Zustand -- dafuer gibt es den Kontobeweis gegen die Zustandswurzel im
 * Header (kontoBeweis.ts). Und sie waehlt nicht zwischen konkurrierenden
 * Ketten: Liefern zwei Knoten verschiedene gueltige Ketten, gilt die mit
 * mehr Arbeit (arbeitSeitAnker). Das ist Sache des Aufrufers.
 */
import { type BlockHeader, deserializeHeader, headerHash, precheckHeader, HEADER_SIZE } from './block.ts';
import { checkTimestamp, type BlockTiming } from './difficulty.ts';
import { checkDifficulty, checkParentTimestamp } from './validate.ts';
import { MEDIAN_TIME_BLOCKS } from './params.ts';
import { MAINNET, type ConsensusParams } from './networks.ts';

/**
 * So viele Header braucht ein Anker: dasselbe Fenster, das der Knoten fuer
 * einen neuen Block liest (ChainManager.vorgeschichte: lwmaWindow + 2,
 * mindestens MEDIAN_TIME_BLOCKS). Mit weniger liesse sich die Difficulty
 * des naechsten Headers nicht nachrechnen.
 */
export function ankerLaenge(params: ConsensusParams = MAINNET): number {
  return Math.max(params.lwmaWindow + 2, MEDIAN_TIME_BLOCKS);
}

/** Was ein Client sich merkt, um den naechsten Header zu pruefen. */
export interface KopfStand {
  /** Die letzten ankerLaenge() Header, aeltester zuerst. */
  koepfe: BlockHeader[];
  /** Hash des letzten Headers. */
  tipHash: Uint8Array;
  /** Summe der Difficulty aller Header NACH dem Anker (PROTOCOL.md, Chain selection). */
  arbeitSeitAnker: bigint;
}

export type KopfFehler =
  | 'unlesbar' | 'pow_failed' | 'bad_version' | 'higher_revision'
  | 'height' | 'prev_hash' | 'timestamp' | 'difficulty';

export type KopfErgebnis =
  | { ok: true; stand: KopfStand }
  | { ok: false; grund: KopfFehler; detail?: string };

function gleich(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a[i] ^ b[i];
  return x === 0;
}

/**
 * Anker pruefen: lauter lesbare 136-Byte-Header, lueckenlos verkettet, und
 * der letzte hat den Hash, den der Client fest kennt. Proof of Work und
 * Difficulty werden hier NICHT geprueft -- dem Anker wird ueber den Hash
 * vertraut. Es muessen ankerLaenge() Header sein, ausser die Kette ist
 * kuerzer (der Anker beginnt dann beim Genesis-Block, Hoehe 0).
 */
export function ankerPruefen(
  roh: Uint8Array[], vertrauterHash: Uint8Array, params: ConsensusParams = MAINNET,
): { ok: true; stand: KopfStand } | { ok: false; grund: string } {
  if (!Array.isArray(roh) || roh.length === 0) return { ok: false, grund: 'leer' };
  if (!(vertrauterHash instanceof Uint8Array) || vertrauterHash.length !== 32) return { ok: false, grund: 'vertrauter_hash' };
  const koepfe: BlockHeader[] = [];
  let vorHash: Uint8Array | null = null;
  for (const r of roh) {
    if (!(r instanceof Uint8Array) || r.length !== HEADER_SIZE) return { ok: false, grund: 'unlesbar' };
    let h: BlockHeader;
    try { h = deserializeHeader(r); } catch { return { ok: false, grund: 'unlesbar' }; }
    const vor = koepfe[koepfe.length - 1];
    if (vor) {
      if (h.height !== vor.height + 1) return { ok: false, grund: 'height' };
      if (!gleich(h.prevHash, vorHash!)) return { ok: false, grund: 'prev_hash' };
    }
    koepfe.push(h);
    vorHash = headerHash(h);
  }
  const noetig = ankerLaenge(params);
  if (koepfe.length !== noetig && !(koepfe[0].height === 0 && koepfe.length < noetig)) {
    return { ok: false, grund: 'laenge' };
  }
  if (!gleich(vorHash!, vertrauterHash)) return { ok: false, grund: 'anker_hash' };
  return { ok: true, stand: { koepfe, tipHash: vorHash!, arbeitSeitAnker: 0n } };
}

/**
 * Die Eingaben, die der Knoten fuer den naechsten Block liest -- dieselbe
 * Rechnung wie ChainManager.vorgeschichte, nur ueber die gemerkten Header.
 */
function vorgeschichte(koepfe: BlockHeader[], params: ConsensusParams): { zeitstempel: bigint[]; timings: BlockTiming[] } {
  const zeitstempel = koepfe.map(h => h.timestamp).slice(-MEDIAN_TIME_BLOCKS);
  const timings = koepfe.slice(1).map((h, i) => ({
    solveSeconds: h.timestamp - koepfe[i].timestamp,
    difficulty: h.difficulty,
  })).slice(-params.lwmaWindow - 1);
  return { zeitstempel, timings };
}

/**
 * Einen Header an den Stand haengen. Wirft nie. `jetzt`: Unix-Sekunden der
 * Uhr des Clients (Zukunftsgrenze, PROTOCOL.md "Timestamp rules" 2).
 */
export function kopfAnhaengen(
  stand: KopfStand, roh: Uint8Array, jetzt: bigint, params: ConsensusParams = MAINNET,
): KopfErgebnis {
  try {
    return anhaengen(stand, roh, jetzt, params);
  } catch (e) {
    return { ok: false, grund: 'unlesbar', detail: String((e as Error).message) };
  }
}

function anhaengen(stand: KopfStand, roh: Uint8Array, jetzt: bigint, params: ConsensusParams): KopfErgebnis {
  if (!(roh instanceof Uint8Array) || roh.length !== HEADER_SIZE) return { ok: false, grund: 'unlesbar' };

  // 1. lesbar, Proof of Work, Versionsregel
  const vor = precheckHeader(roh, params);
  if (vor.error) return { ok: false, grund: vor.error, detail: vor.detail };
  const h = vor.header;

  // 2. Einordnung
  const vorKopf = stand.koepfe[stand.koepfe.length - 1];
  if (h.height !== vorKopf.height + 1) {
    return { ok: false, grund: 'height', detail: `erwartet ${vorKopf.height + 1}, erhalten ${h.height}` };
  }
  if (!gleich(h.prevHash, stand.tipHash)) return { ok: false, grund: 'prev_hash' };

  // 3. Zeitstempel, 4. Difficulty -- Reihenfolge wie im Knoten
  const { zeitstempel, timings } = vorgeschichte(stand.koepfe, params);
  const zeitFehler = checkTimestamp(h.timestamp, zeitstempel, jetzt) ?? checkParentTimestamp(h, vorKopf, params);
  if (zeitFehler) return { ok: false, grund: 'timestamp', detail: zeitFehler };
  const diffFehler = checkDifficulty(h, vorKopf, timings, params);
  if (diffFehler) return { ok: false, grund: 'difficulty', detail: diffFehler };

  const koepfe = stand.koepfe.concat([h]).slice(-ankerLaenge(params));
  return { ok: true, stand: { koepfe, tipHash: headerHash(h), arbeitSeitAnker: stand.arbeitSeitAnker + h.difficulty } };
}

/** Mehrere Header nacheinander anhaengen; beim ersten Fehler Schluss. */
export function kopfKettePruefen(
  stand: KopfStand, roh: Uint8Array[], jetzt: bigint, params: ConsensusParams = MAINNET,
): { ok: true; stand: KopfStand } | { ok: false; index: number; grund: KopfFehler; detail?: string; stand: KopfStand } {
  let s = stand;
  for (let i = 0; i < roh.length; i++) {
    const r = kopfAnhaengen(s, roh[i], jetzt, params);
    if (!r.ok) return { ok: false, index: i, grund: r.grund, detail: r.detail, stand: s };
    s = r.stand;
  }
  return { ok: true, stand: s };
}
