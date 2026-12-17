/**
 * Zustandsbaum fuer Kontobeweise (SPV, Phase 1) -- getrennt vom Baum des
 * Konsenswegs.
 *
 * Der Baum in state.ts (ZustandsBaum) ist EINER je Prozess und bildet
 * abwechselnd die Kette, Mining-Vorlagen und Nebenzweige ab; zu welchem
 * Zustand er gerade passt, ist zufaellig. Ausserdem haelt er keine Werte.
 * Beweise brauchen beides: einen festen Zustand und die Werte der Blaetter.
 * Darum dieser eigene Baum. Er beruehrt den Konsens nicht -- seine Wurzel
 * wird nur gegen die im Header verglichen, und passt sie nicht, gibt es
 * keinen Beweis.
 *
 * Nachgezogen wird wie in state.ts: Ist der Zustand ein Zustand-Trie
 * (zustand.ts), nur die Unterschiede seit dem letzten Stand; sonst neu
 * aufgebaut.
 */
import { SmtBaum, smtKey, type SmtProof } from '../../core/smt.ts';
import { serializeAccount, type Account, type State } from '../../core/state.ts';
import { Zustand, unterschiede, type ZustandsWurzel } from '../../core/zustand.ts';
import { fromHex } from '../../core/codec.ts';

export class BeweisBaum {
  private baum = new SmtBaum({ werteBehalten: true });
  private standWurzel: ZustandsWurzel | undefined = undefined;
  private standBekannt = false;

  /** Baum aus einer Kontoliste (etwa einer Zustandsmarke). */
  static aus(konten: Iterable<[string, Account]>): BeweisBaum {
    const b = new BeweisBaum();
    for (const [adresse, konto] of konten) b.eintragen(adresse, konto);
    return b;
  }

  /** Den Baum auf den Stand von `s` bringen. */
  nachziehen(s: State): void {
    if (s instanceof Zustand && this.standBekannt) {
      if (s.wurzel === this.standWurzel) return;
      const ziel = s.wurzel;
      this.standBekannt = false;          // bis das Nachtragen durch ist
      unterschiede(this.standWurzel, ziel, (adresse, konto) => this.eintragen(adresse, konto));
      this.standWurzel = ziel;
      this.standBekannt = true;
      return;
    }
    this.baum = new SmtBaum({ werteBehalten: true });
    this.standBekannt = false;
    for (const [adresse, konto] of s) this.eintragen(adresse, konto);
    if (s instanceof Zustand) { this.standWurzel = s.wurzel; this.standBekannt = true; }
  }

  wurzel(): Uint8Array { return this.baum.wurzel(); }
  get size(): number { return this.baum.size; }

  proof(rawAddress: Uint8Array): SmtProof { return this.baum.proof(smtKey(rawAddress)); }

  private eintragen(adresse: string, konto: Account | null): void {
    const key = smtKey(fromHex(adresse));
    // Leere Konten stehen nie im Zustand (setAccount); sicherheitshalber gleich behandelt.
    if (konto === null || (konto.balance === 0n && konto.nonce === 0n)) this.baum.delete(key);
    else this.baum.set(key, serializeAccount(konto));
  }
}
