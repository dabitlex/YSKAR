/**
 * Testvektoren fuer die Header-Pruefung (SPV, Phase 2) -- fuer die
 * Kotlin-Wallet, die nachweisen muss, dass sie genau wie core/kopfKette.ts
 * rechnet. Deterministisch: dieselbe Erzeugung ergibt dieselbe Datei
 * (tests/fixtures/spv-kopf-vektoren.json, geprueft in spv-kopf.test.ts).
 *
 * Inhalt:
 *  - funktionen: Einzelrechnungen (Difficulty-Feld, floorDifficulty, LWMA,
 *    Notfallregel, Median) mit zufaelligen, aber festen Eingaben.
 *  - kette: eine im Regtest (Fassung 6 ab 0) geminte Header-Kette ab Genesis,
 *    mit einem Block nach der Notfallregel.
 *  - falsch: Header, die an das Ende der Kette angehaengt werden sollen und
 *    jeweils genau eine Regel verletzen -- jeder mit gueltigem Proof of Work,
 *    damit die Pruefung bis zu genau dieser Regel kommt.
 */
import { createHash } from 'node:crypto';
import { type BlockHeader, serializeHeader, headerHash, meetsTarget } from '../../src/lib/core/block.ts';
import { nextDifficulty, effectiveDifficulty, medianTimePast, type BlockTiming } from '../../src/lib/core/difficulty.ts';
import { expectedDifficulty } from '../../src/lib/core/validate.ts';
import { decodeDifficulty, encodeDifficulty, floorDifficulty, difficultyAtHeight, blockVersionAt } from '../../src/lib/core/params.ts';
import { REGTEST_V6, MAINNET, type ConsensusParams } from '../../src/lib/core/networks.ts';
import { ankerLaenge, ankerPruefen, kopfKettePruefen, kopfAnhaengen } from '../../src/lib/core/kopfKette.ts';
import { toHex } from '../../src/lib/core/codec.ts';

export const KOPF_VEKTOREN_FORMAT = 'yskar-header-vectors-1';
/** Feste Uhr der Vektoren (Unix-Sekunden). Die Kette endet deutlich davor. */
export const VEKTOR_JETZT = 1_800_000_000n;
const START = 1_790_000_000n;

/** Kleiner, fester Zufall (xorshift64*), damit die Datei reproduzierbar ist. */
function zufall(seed: bigint) {
  let x = seed;
  return (bits = 32): bigint => {
    x ^= x >> 12n; x ^= (x << 25n) & 0xffffffffffffffffn; x ^= x >> 27n;
    const v = (x * 0x2545f4914f6cdd1dn) & 0xffffffffffffffffn;
    return v >> BigInt(64 - Math.min(bits, 64));
  };
}

const sha256d = (b: Uint8Array) => createHash('sha256').update(createHash('sha256').update(b).digest()).digest();

/** Nonce suchen, bis der Header seine eigene Difficulty erfuellt. */
function mine(h: BlockHeader): Uint8Array {
  const roh = serializeHeader(h);
  const dv = new DataView(roh.buffer, roh.byteOffset, roh.byteLength);
  for (let n = 0n; ; n++) {
    dv.setBigUint64(128, n, true);
    if (meetsTarget(sha256d(roh), h.difficulty)) return roh;
  }
}

function kopf(p: ConsensusParams, height: number, prevHash: Uint8Array, timestamp: bigint, difficulty: bigint, extra = 0n): BlockHeader {
  const m = new Uint8Array(32); new DataView(m.buffer).setUint32(0, height, true);
  return {
    version: blockVersionAt(height, p.v6Height), height, prevHash,
    merkleRoot: m, stateRoot: m.slice().fill(0x5a, 4), timestamp, difficulty,
    txCount: 1, extranonce: extra, nonce: 0n,
  };
}

function timingsAus(koepfe: BlockHeader[], p: ConsensusParams): BlockTiming[] {
  return koepfe.slice(1).map((h, i) => ({ solveSeconds: h.timestamp - koepfe[i].timestamp, difficulty: h.difficulty }))
    .slice(-p.lwmaWindow - 1);
}

/** Regulaere Difficulty fuer den naechsten Header -- wie checkDifficulty. */
function regulaer(koepfe: BlockHeader[], p: ConsensusParams, height: number): bigint {
  return difficultyAtHeight(expectedDifficulty(timingsAus(koepfe.slice(-ankerLaenge(p)), p), p), height);
}

export function erzeugeKopfVektoren() {
  const p = REGTEST_V6;
  const r = zufall(0x5157_2026_1217n);

  // ---------------------------------------------------- Einzelrechnungen
  const decode: { feld: number; height: number; wert: string }[] = [];
  const floor: { v: string; f: string }[] = [];
  for (const height of [5999, 6000]) {
    for (const feld of [1, 4096, 0x7fffffff, 0x84000000, 0x847fffff, 0x84800000, 0x899184e7, 0xec7fffff]) {
      let wert: string;
      try { wert = decodeDifficulty(feld, height).toString(); } catch { wert = 'unlesbar'; }
      decode.push({ feld, height, wert });
    }
  }
  for (const feld of [0x80000000, 0x83ffffff, 0xed000000, 0xff800000]) {
    let wert: string;
    try { wert = decodeDifficulty(feld, 6000).toString(); } catch { wert = 'unlesbar'; }
    decode.push({ feld, height: 6000, wert });
  }
  for (let i = 0; i < 40; i++) {
    const v = r(8 + Number(r(6)) * 4) + 1n;
    floor.push({ v: v.toString(), f: floorDifficulty(v).toString() });
    const h = 6000 + Number(r(10));
    decode.push({ feld: encodeDifficulty(floorDifficulty(v), h), height: h, wert: floorDifficulty(v).toString() });
  }

  const lwma: { timings: [string, string][]; next: string; netz: string }[] = [];
  for (let i = 0; i < 40; i++) {
    const netz = i % 2 === 0 ? MAINNET : REGTEST_V6;
    const n = i < 4 ? i : 1 + Number(r(6)) % 50;
    const basis = 4096n + r(30);
    const t: BlockTiming[] = [];
    for (let j = 0; j < n; j++) {
      const s = r(3) === 0n ? -(r(9)) : r(13);          // auch negative und sehr lange Loesungszeiten
      t.push({ difficulty: basis + r(24), solveSeconds: s });
    }
    lwma.push({ netz: netz.network, timings: t.map(x => [x.difficulty.toString(), x.solveSeconds.toString()]), next: expectedDifficulty(t, netz).toString() });
  }
  const notfall: { base: string; elapsed: string; eased: string }[] = [];
  for (const [b, e] of [[1_000_000n, 1800n], [1_000_000n, 1801n], [1_000_000n, 3600n], [5000n, 100_000n], [4096n, 0n]]) {
    notfall.push({ base: b.toString(), elapsed: e.toString(), eased: effectiveDifficulty(b, e, MAINNET).toString() });
  }
  for (let i = 0; i < 20; i++) {
    const b = 4096n + r(40); const e = r(15);
    notfall.push({ base: b.toString(), elapsed: e.toString(), eased: effectiveDifficulty(b, e, MAINNET).toString() });
  }
  const median: { zeiten: string[]; median: string }[] = [];
  for (let i = 0; i < 20; i++) {
    const n = 1 + Number(r(5)) % 14;
    const z = Array.from({ length: n }, () => START + r(12));
    median.push({ zeiten: z.map(String), median: medianTimePast(z).toString() });
  }

  // ------------------------------------------------- Kette im Regtest V6
  const koepfe: BlockHeader[] = [];
  const roh: Uint8Array[] = [];
  let prev = new Uint8Array(32);
  let ts = START;
  for (let height = 0; height < 50; height++) {
    let d = height === 0 ? p.genesisDifficulty : regulaer(koepfe, p, height);
    let schritt = d < 8n ? 150n : 600n;                // erst steigen lassen, dann halten (klein: schnell zu minen)
    if (height === 42) {                               // Notfallregel: lange Pause, gelockerte Difficulty
      schritt = 7200n;
      d = difficultyAtHeight(effectiveDifficulty(expectedDifficulty(timingsAus(koepfe.slice(-ankerLaenge(p)), p), p), schritt, p), height);
    }
    if (height > 0) ts += schritt;
    const h = kopf(p, height, prev, ts, d);
    const b = mine(h);
    const fertig = { ...h, nonce: new DataView(b.buffer, b.byteOffset).getBigUint64(128, true) };
    koepfe.push(fertig); roh.push(b); prev = headerHash(fertig);
  }
  const n = ankerLaenge(p);
  const ankerRoh = roh.slice(0, 10);                    // Anker ab Genesis: kuerzer als ankerLaenge erlaubt
  const neuRoh = roh.slice(10);
  const anker = ankerPruefen(ankerRoh, headerHash(koepfe[9]), p);
  if (!anker.ok) throw new Error('Anker ungueltig: ' + anker.grund);
  const ganz = kopfKettePruefen(anker.stand, neuRoh, VEKTOR_JETZT, p);
  if (!ganz.ok) throw new Error(`Vektorkette ungueltig bei ${ganz.index}: ${ganz.grund} ${ganz.detail ?? ''}`);
  const stand = ganz.stand;

  // ---------------------------------------- Je eine verletzte Regel am Ende
  const letzter = koepfe[koepfe.length - 1];
  const H = letzter.height + 1;
  const dReg = regulaer(koepfe, p, H);
  const ok = (t: bigint, d = dReg, height = H, prevHash = prev) => kopf(p, height, prevHash, t, d, 7n);
  const zeiten = koepfe.slice(-11).map(k => k.timestamp);
  const med = medianTimePast(zeiten);
  const falsch: { name: string; kopf: string; grund: string; detail?: string }[] = [];
  const add = (name: string, b: Uint8Array) => {
    const e = kopfAnhaengen(stand, b, VEKTOR_JETZT, p);
    if (e.ok) throw new Error(`Vektor ${name} wird angenommen`);
    falsch.push({ name, kopf: toHex(b), grund: e.grund, ...(e.detail ? { detail: e.detail } : {}) });
  };
  const gut = mine(ok(letzter.timestamp + 600n));
  if (!kopfAnhaengen(stand, gut, VEKTOR_JETZT, p).ok) throw new Error('Gegenprobe: gueltiger Folgekopf abgelehnt');

  const pow = gut.slice(); for (let i = 0; ; i++) {                   // Nonce weiter, bis der PoW nicht mehr reicht
    new DataView(pow.buffer).setBigUint64(128, BigInt(i) + 1_000_000n, true);
    if (!meetsTarget(sha256d(pow), dReg)) break;
  }
  add('pow_nonce_veraendert', pow);
  add('pow_zustandswurzel_veraendert', (() => { const b = gut.slice(); b[80] ^= 0x01; return b; })());
  add('version_falsch', mine({ ...ok(letzter.timestamp + 600n), version: 1 }));
  add('version_hoeher', mine({ ...ok(letzter.timestamp + 600n), version: 7 }));
  add('hoehe_uebersprungen', mine(ok(letzter.timestamp + 600n, regulaer(koepfe, p, H + 1), H + 1)));
  add('hoehe_wiederholt', mine(ok(letzter.timestamp + 600n, dReg, H - 1)));
  add('prev_hash_fremd', mine(ok(letzter.timestamp + 600n, dReg, H, new Uint8Array(32).fill(0xab))));
  add('zeit_gleich_median', mine(ok(med)));
  add('zeit_vor_vorgaenger', mine(ok(letzter.timestamp - 1n > med ? letzter.timestamp - 1n : med + 1n)));
  add('zeit_zu_weit_voraus', mine(ok(VEKTOR_JETZT + 121n)));
  add('difficulty_zu_hoch', mine(ok(letzter.timestamp + 600n, dReg + 1n)));
  add('difficulty_zu_niedrig', mine(ok(letzter.timestamp + 600n, dReg - 1n)));
  add('notfall_zu_tief_gelockert', mine(ok(letzter.timestamp + 7200n,
    effectiveDifficulty(expectedDifficulty(timingsAus(koepfe.slice(-n), p), p), 7200n, p) - 1n)));

  return {
    format: KOPF_VEKTOREN_FORMAT,
    hinweis: 'Erzeugt von tests/helpers/spvKopfVektoren.ts. Pruefregeln: docs/SPV_HEADERS.md.',
    netz: {
      name: p.network, targetBlockTime: p.targetBlockTime.toString(), minDifficulty: p.minDifficulty.toString(),
      genesisDifficulty: p.genesisDifficulty.toString(), lwmaWindow: p.lwmaWindow, lwmaClamp: p.lwmaClamp.toString(),
      solvetimeCap: p.solvetimeCap.toString(), v5Height: p.v5Height, v6Height: p.v6Height,
    },
    mainnetNetz: {
      name: MAINNET.network, targetBlockTime: MAINNET.targetBlockTime.toString(), minDifficulty: MAINNET.minDifficulty.toString(),
      genesisDifficulty: MAINNET.genesisDifficulty.toString(), lwmaWindow: MAINNET.lwmaWindow, lwmaClamp: MAINNET.lwmaClamp.toString(),
      solvetimeCap: MAINNET.solvetimeCap.toString(), v5Height: MAINNET.v5Height, v6Height: MAINNET.v6Height,
    },
    jetzt: VEKTOR_JETZT.toString(),
    funktionen: { decode, floor, lwma, notfall, median },
    kette: {
      anker: ankerRoh.map(toHex), ankerHash: toHex(headerHash(koepfe[9])), neu: neuRoh.map(toHex),
      tipHeight: stand.koepfe[stand.koepfe.length - 1].height, tipHash: toHex(stand.tipHash),
      arbeitSeitAnker: stand.arbeitSeitAnker.toString(),
    },
    gueltigerFolgekopf: toHex(gut),
    falsch,
  };
}
