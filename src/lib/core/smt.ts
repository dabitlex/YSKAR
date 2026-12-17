import { sha256 } from '@noble/hashes/sha2.js';
import { sha256d } from './hash.ts';

/**
 * Binaerer Sparse-Merkle-Baum mit Blattkompaktierung -- der Zustandsbaum ab
 * Konsensfassung 6 (docs/CONSENSUS_V6.md 5.2).
 *
 *   key     = sha256(rohadresse)                            256 Bit
 *   leaf    = sha256d(0x00 | key | wert)
 *   node    = sha256d(0x01 | links | rechts)
 *   EMPTY   = 32 Nullbytes
 *
 *   hash(d, S):  S leer     -> EMPTY
 *                |S| = 1    -> leaf                 (Kompaktierung, egal wie tief)
 *                |S| >= 2   -> node(hash(d+1, S0), hash(d+1, S1))
 *                              S0/S1 nach Bit d des Schluessels (MSB zuerst)
 *
 * Ein Teilbaum mit genau einem Konto hat den Hash seines Blatts. Das ist
 * sicher, weil das Blatt den vollen Schluessel enthaelt und damit seine
 * Position festlegt. Die Kosten je Aenderung sind
 * dadurch etwa log2(Kontenzahl) Hashes statt 256.
 *
 * Zwei Wege zur selben Wurzel:
 *   smtRoot()  rechnet sie aus der sortierten Liste aller Eintraege neu --
 *              die Referenz, O(n) Hashes je Aufruf.
 *   SmtBaum    haelt den Baum im Speicher und rechnet nach Aenderungen nur
 *              deren Pfade neu (unten). Ihn benutzt der Knoten.
 */

export const SMT_EMPTY = new Uint8Array(32);

export interface SmtEntry { key: Uint8Array; value: Uint8Array }

export function smtKey(rawAddress: Uint8Array): Uint8Array {
  return sha256(rawAddress);
}

export function smtLeaf(key: Uint8Array, value: Uint8Array): Uint8Array {
  const b = new Uint8Array(1 + 32 + value.length);
  b[0] = 0x00;
  b.set(key, 1);
  b.set(value, 33);
  return sha256d(b);
}

export function smtNode(left: Uint8Array, right: Uint8Array): Uint8Array {
  const b = new Uint8Array(65);
  b[0] = 0x01;
  b.set(left, 1);
  b.set(right, 33);
  return sha256d(b);
}

function bit(key: Uint8Array, d: number): number {
  return (key[d >> 3] >> (7 - (d & 7))) & 1;
}

function compareKeys(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < 32; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/**
 * Wurzel ueber eine Menge von Eintraegen. Die Schluessel muessen 32 Byte
 * und paarweise verschieden sein; die Reihenfolge der Eingabe ist egal.
 */
export function smtRoot(entries: SmtEntry[]): Uint8Array {
  if (entries.length === 0) return SMT_EMPTY;
  const sorted = [...entries].sort((a, b) => compareKeys(a.key, b.key));
  for (let i = 1; i < sorted.length; i++) {
    if (compareKeys(sorted[i - 1].key, sorted[i].key) === 0) throw new Error('doppelter Schluessel im Zustandsbaum');
  }
  return hashRange(sorted, 0, sorted.length, 0);
}

// Eintraege [lo, hi) teilen sich die ersten d Bits. Sortiert heisst: die
// mit Bit d = 0 stehen vorn, die mit 1 hinten -- die Trennstelle findet
// eine Suche nach dem ersten Eintrag mit Bit 1.
function hashRange(s: SmtEntry[], lo: number, hi: number, d: number): Uint8Array {
  const n = hi - lo;
  if (n === 0) return SMT_EMPTY;
  if (n === 1) return smtLeaf(s[lo].key, s[lo].value);
  if (d >= 256) throw new Error('doppelter Schluessel im Zustandsbaum');
  let a = lo, b = hi;
  while (a < b) {
    const m = (a + b) >> 1;
    if (bit(s[m].key, d) === 0) a = m + 1; else b = m;
  }
  return smtNode(hashRange(s, lo, a, d + 1), hashRange(s, a, hi, d + 1));
}

// ------------------------------------------------------------ Baum im Speicher

/*
  Derselbe Baum, im Speicher gehalten und Eintrag fuer Eintrag geaendert.

  smtRoot() oben rechnet die Wurzel aus der ganzen Liste neu; die Kosten
  wachsen mit der Zahl ALLER Eintraege (Messung in CONSENSUS_V6.md 14:
  2 Sekunden bei 100.000 Konten). SmtBaum haelt den Baum und rechnet nach
  einer Aenderung nur die Pfade darueber neu -- und auch die erst, wenn die
  Wurzel gebraucht wird: Viele Aenderungen hintereinander teilen sich die
  oberen Knoten, jeder wird einmal gehasht.

  Die Wurzel ist DIESELBE wie die von smtRoot() -- nicht eine Variante,
  sondern dieselbe Rechnung von hash(d, S) aus 5.2, nur gemerkt:

  Der Baum verzweigt nur dort, wo sich Schluessel wirklich unterscheiden
  (Crit-Bit-Baum). Ein innerer Knoten mit Trennbit c steht fuer die Menge S
  seiner Blaetter; alle teilen die ersten c Bits. hash(c, S) ist
  node(hash(c+1, S0), hash(c+1, S1)). Fuer eine Tiefe d < c sind S0 oder S1
  leer, und 5.2 verlangt dann node(EMPTY, x) bzw. node(x, EMPTY) -- je ein
  sha256d pro uebersprungenem Bit ("Huelle"). Ein Blatt hat in jeder Tiefe
  den Hash seines Blatts (Kompaktierung).

  Kompakt abgelegt (21.10.2026): Die Knoten liegen nicht als einzelne
  Objekte im Speicher, sondern als Zeilen in wenigen grossen Feldern
  (Typed Arrays). Ein Blatt haelt nur Schluessel und Blatt-Hash -- der
  Wert wird beim Setzen sofort gehasht und nicht aufbewahrt. Ein innerer
  Knoten haelt Trennbit, beide Kinder, seinen Hash und die zuletzt
  gerechnete Huelle. Freie Zeilen werden wiederverwendet.

  Die Pruefung, dass beide Wege gleich rechnen, steht in
  tests/smt-baum.test.ts (zufaellige Folgen, gezielte Grenzfaelle) und in
  scripts/zustandsbaum-abgleich (echte Kette gegen die Gegenrechnung).
*/

const KEIN = -1;
const BLATT = 1;          // Kennzeichen: Zeile ist ein Blatt
const HASH_GUELTIG = 2;   // Kennzeichen: innerer Knoten, Hash ist aktuell

function erstesAnderesBit(a: Uint8Array, ao: number, b: Uint8Array, bo: number): number {
  for (let i = 0; i < 32; i++) {
    const x = a[ao + i] ^ b[bo + i];
    if (x !== 0) return i * 8 + Math.clz32(x) - 24;
  }
  return -1;
}

function bitIn(feld: Uint8Array, o: number, d: number): number {
  return (feld[o + (d >> 3)] >> (7 - (d & 7))) & 1;
}

export interface SmtBaumOptionen {
  /**
   * Werte der Blaetter aufbewahren -- noetig fuer beweis(). Vorgabe: nein.
   * Der Baum des Konsenswegs (state.ts) braucht sie nicht und haelt sie
   * nicht; ein Beweisbaum (ReadApi) schaltet sie ein.
   */
  werteBehalten?: boolean;
}

export class SmtBaum {
  private readonly werteBehalten: boolean;
  /** Wert je Blattzeile, nur bei werteBehalten. */
  private werte: (Uint8Array | undefined)[] = [];
  private kap = 0;
  private hoch = 0;                         // hoechste je benutzte Zeile + 1
  private frei: number[] = [];
  private art = new Uint8Array(0);          // BLATT | HASH_GUELTIG
  private links = new Int32Array(0);
  private rechts = new Int32Array(0);
  private bit = new Int16Array(0);          // Trennbit (innerer Knoten)
  private huelleTiefe = new Int16Array(0);  // Tiefe der gemerkten Huelle, -1 = keine
  private hashFeld = new Uint8Array(0);     // 32 Byte je Zeile: Blatt- bzw. Knoten-Hash
  private zweit = new Uint8Array(0);        // 32 Byte je Zeile: Schluessel (Blatt) bzw. Huelle (innen)
  private wurzelZeile = KEIN;
  private zahl = 0;

  constructor(o: SmtBaumOptionen = {}) {
    this.werteBehalten = o.werteBehalten === true;
  }

  /** Wie viele Eintraege im Baum stehen. */
  get size(): number { return this.zahl; }

  /** Eintrag setzen oder ersetzen. Schluessel: 32 Byte. */
  set(key: Uint8Array, value: Uint8Array): void {
    if (key.length !== 32) throw new Error('Schluessel im Zustandsbaum muss 32 Byte haben');
    const blattHash = smtLeaf(key, value);

    if (this.wurzelZeile === KEIN) {
      this.wurzelZeile = this.neuesBlatt(key, blattHash);
      if (this.werteBehalten) this.werte[this.wurzelZeile] = value.slice();
      this.zahl = 1;
      return;
    }

    // Zum naechstgelegenen Blatt absteigen, unterwegs nichts aendern.
    let n = this.wurzelZeile;
    while (!(this.art[n] & BLATT)) n = bitIn(key, 0, this.bit[n]) === 0 ? this.links[n] : this.rechts[n];
    const c = erstesAnderesBit(key, 0, this.zweit, n * 32);

    if (c < 0) {
      // Derselbe Schluessel: Blatt-Hash ersetzen, Pfad als geaendert markieren.
      this.hashFeld.set(blattHash, n * 32);
      if (this.werteBehalten) this.werte[n] = value.slice();
      this.markierePfad(key);
      return;
    }

    // Neuer Schluessel: dort einfuegen, wo das Trennbit c in den Pfad passt.
    const blatt = this.neuesBlatt(key, blattHash);
    if (this.werteBehalten) this.werte[blatt] = value.slice();
    let eltern = KEIN, linksVomEltern = false;
    let k = this.wurzelZeile;
    while (!(this.art[k] & BLATT) && this.bit[k] < c) {
      this.vergiss(k);
      eltern = k;
      linksVomEltern = bitIn(key, 0, this.bit[k]) === 0;
      k = linksVomEltern ? this.links[k] : this.rechts[k];
    }
    const innen = this.neueZeile();
    this.art[innen] = 0;
    this.bit[innen] = c;
    this.huelleTiefe[innen] = -1;
    if (bitIn(key, 0, c) === 0) { this.links[innen] = blatt; this.rechts[innen] = k; }
    else { this.links[innen] = k; this.rechts[innen] = blatt; }
    if (eltern === KEIN) this.wurzelZeile = innen;
    else if (linksVomEltern) this.links[eltern] = innen;
    else this.rechts[eltern] = innen;
    this.zahl++;
  }

  /** Eintrag entfernen. Gibt es ihn nicht, aendert sich nichts. */
  delete(key: Uint8Array): boolean {
    if (this.wurzelZeile === KEIN) return false;
    // Erst finden, ohne etwas zu aendern.
    let grosseltern = KEIN, eltern = KEIN, n = this.wurzelZeile;
    while (!(this.art[n] & BLATT)) {
      grosseltern = eltern; eltern = n;
      n = bitIn(key, 0, this.bit[n]) === 0 ? this.links[n] : this.rechts[n];
    }
    if (erstesAnderesBit(key, 0, this.zweit, n * 32) >= 0) return false;

    this.zahl--;
    this.gibFrei(n);
    if (eltern === KEIN) { this.wurzelZeile = KEIN; return true; }
    // Das Geschwister rueckt an die Stelle des Elternknotens.
    const geschwister = this.links[eltern] === n ? this.rechts[eltern] : this.links[eltern];
    this.gibFrei(eltern);
    if (grosseltern === KEIN) this.wurzelZeile = geschwister;
    else if (this.links[grosseltern] === eltern) this.links[grosseltern] = geschwister;
    else this.rechts[grosseltern] = geschwister;
    this.markierePfad(key, geschwister);
    return true;
  }

  /** Die Wurzel nach 5.2 -- gleich smtRoot() ueber dieselben Eintraege. */
  wurzel(): Uint8Array {
    if (this.wurzelZeile === KEIN) return SMT_EMPTY;
    return this.hashIn(this.wurzelZeile, 0).slice();
  }

  /**
   * Beweis fuer `key` gegen wurzel(): Einschluss, wenn es den Schluessel
   * gibt, sonst Nichteinschluss. Format und Pruefung: verifySmtProof unten.
   * Nur mit werteBehalten -- ein Blatt am Ende braucht seinen Wert.
   *
   * Der Weg folgt hash(d, S) aus 5.2 Bit fuer Bit: Huellen-Tiefen geben
   * EMPTY als Geschwister, die Trenntiefe eines inneren Knotens den Hash der
   * anderen Seite, und das Ende ist das kompaktierte Blatt oder EMPTY.
   */
  proof(key: Uint8Array): SmtProof {
    if (!this.werteBehalten) throw new Error('SmtBaum: Beweise brauchen werteBehalten');
    if (!(key instanceof Uint8Array) || key.length !== 32) throw new Error('Schluessel im Zustandsbaum muss 32 Byte haben');
    const siblings: Uint8Array[] = [];
    if (this.wurzelZeile === KEIN) return { siblings, terminal: { type: 'empty' } };

    let n = this.wurzelZeile;
    let d = 0;
    for (;;) {
      if (this.art[n] & BLATT) {
        const wert = this.werte[n];
        if (!wert) throw new Error('SmtBaum: Blatt ohne Wert');
        return {
          siblings,
          terminal: { type: 'leaf', key: this.zweit.slice(n * 32, n * 32 + 32), value: wert.slice() },
        };
      }
      const b = this.bit[n];
      // Huelle: Tiefen d .. b-1, alle Blaetter unter n gehen dieselbe Richtung.
      const probe = this.blattUnter(n) * 32;
      for (let t = d; t < b; t++) {
        if (bitIn(key, 0, t) === bitIn(this.zweit, probe, t)) {
          siblings.push(SMT_EMPTY.slice());
        } else {
          // Hier weicht `key` ab: Seine Seite ist leer, die andere ist n.
          siblings.push(this.hashIn(n, t + 1).slice());
          return { siblings, terminal: { type: 'empty' } };
        }
      }
      const links = bitIn(key, 0, b) === 0;
      siblings.push(this.hashIn(links ? this.rechts[n] : this.links[n], b + 1).slice());
      n = links ? this.links[n] : this.rechts[n];
      d = b + 1;
    }
  }

  // ---------------------------------------------------------------- intern

  /** Hashes auf dem Pfad zu `key` vergessen -- bis zum Blatt oder bis zur Zeile `bis`. */
  private markierePfad(key: Uint8Array, bis = KEIN): void {
    let n = this.wurzelZeile;
    while (n !== KEIN && n !== bis && !(this.art[n] & BLATT)) {
      this.vergiss(n);
      n = bitIn(key, 0, this.bit[n]) === 0 ? this.links[n] : this.rechts[n];
    }
  }

  private vergiss(n: number): void {
    this.art[n] &= ~HASH_GUELTIG;
    this.huelleTiefe[n] = -1;
  }

  /** hash(d, S) fuer die Blaetter unter Zeile n, die alle die ersten d Bits teilen. Ein Blick ins Feld. */
  private hashIn(n: number, d: number): Uint8Array {
    if (this.art[n] & BLATT) return this.hashFeld.subarray(n * 32, n * 32 + 32);
    if (!(this.art[n] & HASH_GUELTIG)) {
      // smtNode kopiert beide Eingaben, bevor es hasht -- die Blicke ins Feld sind sicher.
      const h = smtNode(this.hashIn(this.links[n], this.bit[n] + 1), this.hashIn(this.rechts[n], this.bit[n] + 1));
      this.hashFeld.set(h, n * 32);
      this.art[n] |= HASH_GUELTIG;
      this.huelleTiefe[n] = -1;
    }
    const b = this.bit[n];
    if (d === b) return this.hashFeld.subarray(n * 32, n * 32 + 32);
    if (this.huelleTiefe[n] === d) return this.zweit.subarray(n * 32, n * 32 + 32);
    // Bits d .. b-1 teilen alle Blaetter darunter: je Bit ein Knoten mit EMPTY daneben.
    const probe = this.blattUnter(n) * 32;
    let h: Uint8Array = this.hashFeld.slice(n * 32, n * 32 + 32);
    for (let t = b - 1; t >= d; t--) {
      h = bitIn(this.zweit, probe, t) === 0 ? smtNode(h, SMT_EMPTY) : smtNode(SMT_EMPTY, h);
    }
    this.zweit.set(h, n * 32);
    this.huelleTiefe[n] = d;
    return this.zweit.subarray(n * 32, n * 32 + 32);
  }

  /** Irgendein Blatt unter Zeile n: seine ersten bit[n] Bits gelten fuer alle darunter. */
  private blattUnter(n: number): number {
    while (!(this.art[n] & BLATT)) n = this.links[n];
    return n;
  }

  private neuesBlatt(key: Uint8Array, blattHash: Uint8Array): number {
    const n = this.neueZeile();
    this.art[n] = BLATT;
    this.links[n] = KEIN; this.rechts[n] = KEIN;
    this.zweit.set(key, n * 32);
    this.hashFeld.set(blattHash, n * 32);
    return n;
  }

  private neueZeile(): number {
    const f = this.frei.pop();
    if (f !== undefined) return f;
    if (this.hoch === this.kap) this.wachse();
    return this.hoch++;
  }

  private gibFrei(n: number): void {
    this.art[n] = 0;
    if (this.werteBehalten) this.werte[n] = undefined;
    this.frei.push(n);
  }

  /** Alle Felder auf die doppelte Groesse (mindestens 1.024 Zeilen). */
  private wachse(): void {
    const kap = Math.max(1_024, this.kap * 2);
    const gross = <T extends Uint8Array | Int16Array | Int32Array>(alt: T, neu: T): T => { neu.set(alt); return neu; };
    this.art = gross(this.art, new Uint8Array(kap));
    this.links = gross(this.links, new Int32Array(kap));
    this.rechts = gross(this.rechts, new Int32Array(kap));
    this.bit = gross(this.bit, new Int16Array(kap));
    this.huelleTiefe = gross(this.huelleTiefe, new Int16Array(kap));
    this.hashFeld = gross(this.hashFeld, new Uint8Array(kap * 32));
    this.zweit = gross(this.zweit, new Uint8Array(kap * 32));
    this.kap = kap;
  }
}

// ----------------------------------------------------------------- Beweise

/*
  Beweis fuer einen Schluessel gegen eine Wurzel (SPV, Phase 1).
  Vollstaendige Beschreibung mit Kodierung: docs/SPV_PROOFS.md.

  siblings[d] ist der Hash der ANDEREN Seite in Tiefe d, von der Wurzel
  (d = 0) abwaerts; D = siblings.length ist die Tiefe des Endes. Das Ende
  ist hash(D, S_D) auf dem Pfad des Schluessels:

    { type: 'empty' }                -> EMPTY        (Nichteinschluss)
    { type: 'leaf', key, value }     -> smtLeaf(key, value)
                                        key = gesuchter Schluessel: Einschluss
                                        key != gesuchter Schluessel: Nichteinschluss

  Nachrechnen: h = Ende; fuer d = D-1 .. 0:
    Bit d des GESUCHTEN Schluessels 0 -> h = smtNode(h, siblings[d])
                                    1 -> h = smtNode(siblings[d], h)
  und h muss die Wurzel sein. Bits MSB zuerst (Bit 0 = 0x80 von Byte 0).

  Ein Beweis hat genau EINE gueltige Form. Abgelehnt wird darum auch,
  was im Baum nach 5.2 nie vorkommt:
   - D > 256, Geschwister nicht 32 Byte, unbekannte Felder oder Arten;
   - siblings[D-1] = EMPTY (dann waere S_{D-1} hoechstens ein Eintrag und
     nach der Kompaktierung selbst das Ende -- nie node(x, EMPTY));
   - 'empty' in Tiefe 256 (dort koennen nicht zwei Eintraege daneben stehen);
   - ein Blatt, dessen Schluessel die ersten D Bits nicht mit dem gesuchten
     teilt (es stuende nicht auf diesem Pfad);
   - ein Wert, dessen Laenge nicht der erwarteten entspricht.
  Leerer Baum: Wurzel EMPTY, D = 0, Ende 'empty'.
*/

export const SMT_PROOF_MAX_DEPTH = 256;
/** Obergrenze fuer Werte, wenn keine feste Laenge verlangt wird. */
export const SMT_PROOF_MAX_VALUE = 1024;

export type SmtProofTerminal =
  | { type: 'empty' }
  | { type: 'leaf'; key: Uint8Array; value: Uint8Array };

export interface SmtProof {
  siblings: Uint8Array[];
  terminal: SmtProofTerminal;
}

export type SmtProofCheck =
  | { ok: true; included: true; value: Uint8Array }
  | { ok: true; included: false }
  | { ok: false; reason: string };

function ist32(x: unknown): x is Uint8Array {
  return x instanceof Uint8Array && x.length === 32;
}

function istLeer(h: Uint8Array): boolean {
  for (let i = 0; i < 32; i++) if (h[i] !== 0) return false;
  return true;
}

function gleich(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a[i] ^ b[i];
  return x === 0;
}

function nurFelder(o: object, erlaubt: string[]): boolean {
  return Object.keys(o).every(k => erlaubt.includes(k));
}

/**
 * Einen Beweis pruefen. Wirft nie -- jede Abweichung ist { ok: false }.
 * `valueLength`: feste Laenge des Werts (Konten: 81, ACCOUNT_RECORD_V1).
 */
export function verifySmtProof(
  root: unknown, key: unknown, proof: unknown, opts: { valueLength?: number } = {},
): SmtProofCheck {
  try {
    return pruefeBeweis(root, key, proof, opts.valueLength);
  } catch {
    return { ok: false, reason: 'unlesbar' };
  }
}

function pruefeBeweis(root: unknown, key: unknown, proof: unknown, valueLength: number | undefined): SmtProofCheck {
  const nein = (reason: string): SmtProofCheck => ({ ok: false, reason });
  if (!ist32(root)) return nein('wurzel');
  if (!ist32(key)) return nein('schluessel');
  if (typeof proof !== 'object' || proof === null || Array.isArray(proof)) return nein('form');
  if (!nurFelder(proof, ['siblings', 'terminal'])) return nein('felder');
  const { siblings, terminal } = proof as { siblings: unknown; terminal: unknown };
  if (!Array.isArray(siblings)) return nein('siblings');
  const D = siblings.length;
  if (D > SMT_PROOF_MAX_DEPTH) return nein('zu_tief');
  for (let i = 0; i < D; i++) if (!ist32(siblings[i])) return nein('sibling_form');
  if (D > 0 && istLeer(siblings[D - 1] as Uint8Array)) return nein('nicht_kanonisch');

  if (typeof terminal !== 'object' || terminal === null || Array.isArray(terminal)) return nein('terminal');
  const art = (terminal as { type?: unknown }).type;
  let h: Uint8Array;
  let ergebnis: SmtProofCheck;
  if (art === 'empty') {
    if (!nurFelder(terminal, ['type'])) return nein('felder');
    if (D === SMT_PROOF_MAX_DEPTH) return nein('nicht_kanonisch');
    h = SMT_EMPTY;
    ergebnis = { ok: true, included: false };
  } else if (art === 'leaf') {
    if (!nurFelder(terminal, ['type', 'key', 'value'])) return nein('felder');
    const t = terminal as { key: unknown; value: unknown };
    if (!ist32(t.key)) return nein('blatt_schluessel');
    if (!(t.value instanceof Uint8Array)) return nein('blatt_wert');
    if (valueLength !== undefined ? t.value.length !== valueLength : t.value.length > SMT_PROOF_MAX_VALUE) {
      return nein('blatt_wert_laenge');
    }
    for (let d = 0; d < D; d++) if (bit(t.key, d) !== bit(key, d)) return nein('blatt_abseits');
    h = smtLeaf(t.key, t.value);
    ergebnis = gleich(t.key, key)
      ? { ok: true, included: true, value: t.value.slice() }
      : { ok: true, included: false };
  } else {
    return nein('terminal_art');
  }

  for (let d = D - 1; d >= 0; d--) {
    const s = siblings[d] as Uint8Array;
    h = bit(key, d) === 0 ? smtNode(h, s) : smtNode(s, h);
  }
  return gleich(h, root) ? ergebnis : nein('wurzel_falsch');
}

// --------------------------------------------------------- JSON-Kodierung

/*
  JSON-Form (Leseschnittstelle, Kotlin). Hex in Kleinbuchstaben, zwei
  Zeichen je Byte, Bytes in Speicherreihenfolge (keine Umkehrung):

    { "siblings": ["<64 hex>", ...],
      "terminal": { "type": "empty" }
                | { "type": "leaf", "key": "<64 hex>", "value": "<hex>" } }

  smtProofFromJson ist streng: Grossbuchstaben, ungerade Laenge, fremde
  Felder oder falsche Typen -> null. Gerechnet wird danach mit verifySmtProof.
*/

export interface SmtProofJson {
  siblings: string[];
  terminal: { type: 'empty' } | { type: 'leaf'; key: string; value: string };
}

const HEXZEICHEN = '0123456789abcdef';

function hexAus(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i++) s += HEXZEICHEN[b[i] >> 4] + HEXZEICHEN[b[i] & 15];
  return s;
}

/** Strenges Hex (nur 0-9a-f, gerade Laenge, optional feste Bytezahl) -> Bytes, sonst null. */
export function strictHex(s: unknown, bytes?: number): Uint8Array | null {
  if (typeof s !== 'string' || s.length % 2 !== 0 || !/^[0-9a-f]*$/.test(s)) return null;
  if (bytes !== undefined && s.length !== bytes * 2) return null;
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
}

export function smtProofToJson(p: SmtProof): SmtProofJson {
  return {
    siblings: p.siblings.map(hexAus),
    terminal: p.terminal.type === 'empty'
      ? { type: 'empty' }
      : { type: 'leaf', key: hexAus(p.terminal.key), value: hexAus(p.terminal.value) },
  };
}

export function smtProofFromJson(j: unknown): SmtProof | null {
  if (typeof j !== 'object' || j === null || Array.isArray(j)) return null;
  if (!nurFelder(j, ['siblings', 'terminal'])) return null;
  const { siblings, terminal } = j as { siblings: unknown; terminal: unknown };
  if (!Array.isArray(siblings) || siblings.length > SMT_PROOF_MAX_DEPTH) return null;
  const sib: Uint8Array[] = [];
  for (const s of siblings) {
    const b = strictHex(s, 32);
    if (!b) return null;
    sib.push(b);
  }
  if (typeof terminal !== 'object' || terminal === null || Array.isArray(terminal)) return null;
  const t = terminal as Record<string, unknown>;
  if (t.type === 'empty') {
    if (!nurFelder(t, ['type'])) return null;
    return { siblings: sib, terminal: { type: 'empty' } };
  }
  if (t.type === 'leaf') {
    if (!nurFelder(t, ['type', 'key', 'value'])) return null;
    const key = strictHex(t.key, 32);
    const value = strictHex(t.value);
    if (!key || !value || value.length > SMT_PROOF_MAX_VALUE) return null;
    return { siblings: sib, terminal: { type: 'leaf', key, value } };
  }
  return null;
}
