// Uebernommen aus dabitlex/yskar-otc, src/ysr/sperre.ts @ bc0d3e1 (Referenz bleibt dort); nur die Importpfade
// zeigen auf den Kern dieser App. Nicht hier aendern: Aenderungen gehoeren nach yskar-otc.
/**
 * YSR-Sperre fuer einen OTC-Tausch (Spezifikation Entwurf 2/3, Abschnitt 4).
 *
 *   THRESH(1, [
 *     THRESH(3, [PK kaeufer, HASH h, BEFORE einloeseSchluss]),
 *     THRESH(2, [PK verkaeufer, AFTER frist])
 *   ])
 *
 * Einloesen: Kaeufer mit Signatur, Geheimnis x (sha256(x) = h) und einer
 * Transaktion, deren validUntil <= einloeseSchluss ist.
 * Zurueckholen: Verkaeufer mit Signatur und validFrom >= frist.
 *
 * einloeseSchluss liegt vor der Frist (Standard: frist - 12). So gibt es
 * keinen Zeitraum, in dem Einloesen und Zurueckholen gleichzeitig gehen.
 */
import { decodeScript, encodeScript, needsKey, OP_AFTER, OP_BEFORE, OP_HASH, OP_PK, OP_THRESH, type ScriptNode } from '../core/script.ts';
import { addressForScript, HRP_MAINNET } from '../core/address.ts';
import { toHex } from '../core/codec.ts';

export const EINLOESE_PUFFER = 12;

export interface YsrSperreTeile {
  kaeufer: Uint8Array;        // ed25519-Pubkey, 32 Byte
  verkaeufer: Uint8Array;     // ed25519-Pubkey, 32 Byte
  hash: Uint8Array;           // h = sha256(x), 32 Byte
  frist: number;              // T2, Blockhoehe ab der der Verkaeufer zurueckholt
  einloeseSchluss: number;    // letzte Blockhoehe (validUntil) fuers Einloesen
}

export class SperreFehler extends Error {}

function pruefeTeile(t: YsrSperreTeile): void {
  if (t.kaeufer.length !== 32 || t.verkaeufer.length !== 32) throw new SperreFehler('Schluessel muessen 32 Byte haben');
  if (t.hash.length !== 32) throw new SperreFehler('Hash muss 32 Byte haben');
  if (toHex(t.kaeufer) === toHex(t.verkaeufer)) throw new SperreFehler('Kaeufer und Verkaeufer duerfen nicht derselbe Schluessel sein');
  if (!Number.isInteger(t.frist) || !Number.isInteger(t.einloeseSchluss)) throw new SperreFehler('Hoehen muessen ganze Zahlen sein');
  if (t.einloeseSchluss < 1 || t.frist <= t.einloeseSchluss) throw new SperreFehler('Einloese-Schluss muss vor der Frist liegen');
  if (t.frist > 0xffffffff) throw new SperreFehler('Frist zu gross');
}

export function sperreSkript(t: YsrSperreTeile): ScriptNode {
  pruefeTeile(t);
  return {
    op: OP_THRESH, k: 1, children: [
      { op: OP_THRESH, k: 3, children: [
        { op: OP_PK, pubkey: t.kaeufer },
        { op: OP_HASH, hash: t.hash },
        { op: OP_BEFORE, height: t.einloeseSchluss },
      ] },
      { op: OP_THRESH, k: 2, children: [
        { op: OP_PK, pubkey: t.verkaeufer },
        { op: OP_AFTER, height: t.frist },
      ] },
    ],
  };
}

export function sperreBytes(t: YsrSperreTeile): Uint8Array {
  const bytes = encodeScript(sperreSkript(t));
  // Selbstkontrolle: Was wir bauen, muss der Konsens als wohlgeformt lesen.
  const zurueck = decodeScript(bytes);
  if (!zurueck || !needsKey(zurueck)) throw new SperreFehler('Skript ist nicht wohlgeformt');
  return bytes;
}

export function sperreAdresse(t: YsrSperreTeile, hrp: string = HRP_MAINNET): string {
  return addressForScript(sperreBytes(t), hrp);
}

/**
 * Teile aus fremden Skript-Bytes lesen und pruefen, dass es GENAU die
 * OTC-Form ist. Liefert null bei jeder Abweichung. Damit prueft eine
 * Gegenseite, dass Adresse und Skript zusammenpassen und nichts
 * hineingeschmuggelt wurde.
 */
export function leseSperre(bytes: Uint8Array): YsrSperreTeile | null {
  const n = decodeScript(bytes);
  if (!n || n.op !== OP_THRESH || n.k !== 1 || n.children.length !== 2) return null;
  const [a, b] = n.children;
  if (a.op !== OP_THRESH || a.k !== 3 || a.children.length !== 3) return null;
  if (b.op !== OP_THRESH || b.k !== 2 || b.children.length !== 2) return null;
  const [pk, hs, bf] = a.children;
  const [pv, af] = b.children;
  if (pk.op !== OP_PK || hs.op !== OP_HASH || bf.op !== OP_BEFORE) return null;
  if (pv.op !== OP_PK || af.op !== OP_AFTER) return null;
  const teile: YsrSperreTeile = { kaeufer: pk.pubkey, verkaeufer: pv.pubkey, hash: hs.hash, frist: af.height, einloeseSchluss: bf.height };
  try { pruefeTeile(teile); } catch { return null; }
  return teile;
}

/** Erwartete Teile gegen ein Skript vergleichen (alle Felder). */
export function passtSperre(bytes: Uint8Array, erwartet: YsrSperreTeile): boolean {
  const t = leseSperre(bytes);
  if (!t) return false;
  return toHex(t.kaeufer) === toHex(erwartet.kaeufer)
    && toHex(t.verkaeufer) === toHex(erwartet.verkaeufer)
    && toHex(t.hash) === toHex(erwartet.hash)
    && t.frist === erwartet.frist
    && t.einloeseSchluss === erwartet.einloeseSchluss;
}
