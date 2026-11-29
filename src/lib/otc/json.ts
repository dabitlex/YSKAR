/**
 * Strenger Leser fuer das `d` eines OTC-Auftrags -- Gegenstueck zu
 * FlachJson.kt der YSKAR Wallet (REGELN.md, Regel 43). Beide Apps muessen
 * genau dieselben Auftraege annehmen und ablehnen.
 *
 * WARUM NICHT JSON.parse: Es nimmt doppelte Felder (der letzte Wert gilt)
 * und liest Zahlen als Gleitkomma -- 1e2, 1.0 und 9007199254740993 kaemen
 * verfaelscht oder gar nicht als Fehler an. Ein Auftrag, den die Wallet
 * ablehnt, darf hier nicht durchgehen.
 *
 *   genau EIN flaches Objekt   ws '{' ws [paar (ws ',' ws paar)*] ws '}' ws
 *   Schluessel                 JSON-String, jeder hoechstens einmal
 *   Werte                      JSON-String oder ganze Zahl
 *   String                     Escapes \" \\ \/ \b \f \n \r \t \uXXXX,
 *                              keine rohen Zeichen unter 0x20
 *   Zahl                       0 | [1-9][0-9]*, passt in Long (63 Bit)
 *
 * Alles andere -- true, false, null, Array, Objekt, Vorzeichen, Punkt,
 * Exponent, 0x, fuehrende Null, Text hinter der Klammer -- ist ein Fehler.
 * Hoechstens MAX_ZEICHEN Zeichen. Ergebnis: Werte als string oder bigint,
 * in der Reihenfolge des Textes; null bei jedem Fehler.
 */

export const MAX_ZEICHEN = 2000;
const LONG_MAX = (1n << 63n) - 1n;

export type FlachWert = string | bigint;

class Fehler extends Error {}

export function flachLesen(text: string): Map<string, FlachWert> | null {
  if (typeof text !== 'string' || text.length > MAX_ZEICHEN) return null;
  try {
    return new Leser(text).objekt();
  } catch (e) {
    if (e instanceof Fehler) return null;
    throw e;
  }
}

class Leser {
  private i = 0;
  private readonly t: string;
  constructor(t: string) { this.t = t; }

  private fehler(): never { throw new Fehler(); }

  private leerraum(): void {
    const t = this.t;
    while (this.i < t.length && (t[this.i] === ' ' || t[this.i] === '\t' || t[this.i] === '\n' || t[this.i] === '\r')) this.i++;
  }

  private erwarte(c: string): void {
    if (this.i >= this.t.length || this.t[this.i] !== c) this.fehler();
    this.i++;
  }

  objekt(): Map<string, FlachWert> {
    const t = this.t;
    const ergebnis = new Map<string, FlachWert>();
    this.leerraum();
    this.erwarte('{');
    this.leerraum();
    if (this.i < t.length && t[this.i] === '}') {
      this.i++;
    } else {
      for (;;) {
        this.leerraum();
        const schluessel = this.zeichenkette();
        this.leerraum();
        this.erwarte(':');
        this.leerraum();
        const wert = this.wert();
        if (ergebnis.has(schluessel)) this.fehler();
        ergebnis.set(schluessel, wert);
        this.leerraum();
        if (this.i >= t.length) this.fehler();
        const c = t[this.i];
        if (c === ',') { this.i++; continue; }
        if (c === '}') { this.i++; break; }
        this.fehler();
      }
    }
    this.leerraum();
    if (this.i !== t.length) this.fehler();
    return ergebnis;
  }

  private wert(): FlachWert {
    if (this.i >= this.t.length) this.fehler();
    const c = this.t[this.i];
    if (c === '"') return this.zeichenkette();
    if (c >= '0' && c <= '9') return this.zahl();
    return this.fehler();
  }

  /** 0 | [1-9][0-9]* -- was danach steht, prueft der Aufrufer. */
  private zahl(): bigint {
    const t = this.t;
    const anfang = this.i;
    if (t[this.i] === '0') {
      this.i++;
    } else {
      while (this.i < t.length && t[this.i] >= '0' && t[this.i] <= '9') this.i++;
    }
    const n = BigInt(t.slice(anfang, this.i));
    if (n > LONG_MAX) this.fehler();
    return n;
  }

  private zeichenkette(): string {
    const t = this.t;
    this.erwarte('"');
    let s = '';
    for (;;) {
      if (this.i >= t.length) this.fehler();
      const c = t[this.i++];
      if (c === '"') return s;
      if (c < ' ') this.fehler();
      if (c !== '\\') { s += c; continue; }
      if (this.i >= t.length) this.fehler();
      const e = t[this.i++];
      switch (e) {
        case '"': s += '"'; break;
        case '\\': s += '\\'; break;
        case '/': s += '/'; break;
        case 'b': s += '\b'; break;
        case 'f': s += '\f'; break;
        case 'n': s += '\n'; break;
        case 'r': s += '\r'; break;
        case 't': s += '\t'; break;
        case 'u': {
          if (this.i + 4 > t.length) this.fehler();
          let code = 0;
          for (let k = 0; k < 4; k++) {
            const z = t[this.i++];
            const ziffer = z >= '0' && z <= '9' ? z.charCodeAt(0) - 48
              : z >= 'a' && z <= 'f' ? z.charCodeAt(0) - 87
              : z >= 'A' && z <= 'F' ? z.charCodeAt(0) - 55
              : -1;
            if (ziffer < 0) this.fehler();
            code = code * 16 + ziffer;
          }
          s += String.fromCharCode(code);
          break;
        }
        default: this.fehler();
      }
    }
  }
}
