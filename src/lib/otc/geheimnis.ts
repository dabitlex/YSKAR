// Unveraendert uebernommen aus dabitlex/yskar-otc, src/geheimnis.ts @ bc0d3e1 (Referenz bleibt dort).
// Nicht hier aendern: Aenderungen gehoeren nach yskar-otc und werden dann neu uebernommen.
/**
 * Geheimnis eines Tauschs, abgeleitet aus den 12 Woertern der YSKAR Wallet.
 * Freigegeben von Kevin am 21.11.2026 (Spezifikation Entwurf 3, Abschnitt 3).
 *
 *   OTC-Wurzel = SLIP-0010 ed25519, m/44'/9077'/konto'/7'/0'
 *   x = HMAC-SHA-256(OTC-Wurzel, "YSKAR-OTC/1" || tauschKennung)
 *   h = SHA-256(x)
 *
 * Zweig 7' wird nie zum Signieren oder fuer Adressen benutzt (die Wallet
 * signiert unter m/44'/9077'/konto'/0'/index'). Diese Datei ist die
 * Referenz fuer die Umsetzung in der Wallet (Kotlin) und fuer die Tests;
 * die Seite otc.yskar.app leitet nie selbst ein Geheimnis ab.
 */
import { hmac } from '@noble/hashes/hmac.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { mnemonicToSeedSync } from '@scure/bip39';

export const OTC_DOMAENE = new TextEncoder().encode('YSKAR-OTC/1');
export const OTC_ZWEIG = 7;
const PURPOSE = 44;
const COIN_TYPE = 9077;
const ED25519_DOMAIN = new TextEncoder().encode('ed25519 seed');

function haerte(index: number): number {
  return (index | 0x80000000) >>> 0;
}

function kind(key: Uint8Array, chainCode: Uint8Array, index: number): [Uint8Array, Uint8Array] {
  const data = new Uint8Array(37);
  data[0] = 0;
  data.set(key, 1);
  new DataView(data.buffer).setUint32(33, haerte(index), false);
  const i = hmac(sha512, chainCode, data);
  return [i.slice(0, 32), i.slice(32)];
}

/** SLIP-0010 ed25519, nur gehaertete Stufen. */
export function slip10(seed: Uint8Array, pfad: number[]): Uint8Array {
  const m = hmac(sha512, ED25519_DOMAIN, seed);
  let key: Uint8Array = m.slice(0, 32);
  let chain: Uint8Array = m.slice(32);
  for (const p of pfad) [key, chain] = kind(key, chain, p);
  return key;
}

export function otcWurzel(seed: Uint8Array, konto = 0): Uint8Array {
  return slip10(seed, [PURPOSE, COIN_TYPE, konto, OTC_ZWEIG, 0]);
}

export interface Geheimnis { x: Uint8Array; h: Uint8Array }

export function geheimnisAusSeed(seed: Uint8Array, tauschKennung: Uint8Array, konto = 0): Geheimnis {
  if (tauschKennung.length !== 32) throw new Error('Tausch-Kennung muss 32 Byte haben');
  const nachricht = new Uint8Array(OTC_DOMAENE.length + 32);
  nachricht.set(OTC_DOMAENE, 0);
  nachricht.set(tauschKennung, OTC_DOMAENE.length);
  const x = hmac(sha256, otcWurzel(seed, konto), nachricht);
  return { x, h: sha256(x) };
}

export function geheimnisAusWoertern(woerter: string, tauschKennung: Uint8Array, konto = 0, passphrase = ''): Geheimnis {
  return geheimnisAusSeed(mnemonicToSeedSync(woerter, passphrase), tauschKennung, konto);
}

/** Prueft ein Geheimnis gegen den Fingerabdruck (exakt 32 Byte, wie der Konsens). */
export function passtGeheimnis(x: Uint8Array, h: Uint8Array): boolean {
  if (x.length !== 32 || h.length !== 32) return false;
  const s = sha256(x);
  let d = 0;
  for (let i = 0; i < 32; i++) d |= s[i] ^ h[i];
  return d === 0;
}
