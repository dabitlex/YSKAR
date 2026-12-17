# Kontobeweise (SPV, Phase 1)

Ein leichter Client (Kotlin-Wallet) soll Guthaben und Nonce eines Kontos
pruefen koennen, ohne der Antwort des Knotens zu glauben: gegen die
Zustandswurzel im 136-Byte-Header. Diese Datei beschreibt den Endpunkt, die
Kodierung und die Pruefung Byte fuer Byte. Referenz-Implementierung:
`src/lib/core/smt.ts` (`verifySmtProof`), `src/lib/core/kontoBeweis.ts`
(`verifyKontoBeweis`). Testvektoren: `tests/fixtures/spv-konto-beweis-vektoren.json`.

Keine Konsensaenderung: Der Baum ist der aus CONSENSUS_V6.md 5.2, die
Beweise werden nur gelesen.

## Endpunkt

    GET /api/v2/beweis/konto/<adresse>[?hoehe=<h>]

Teil der gemeinsamen Leseschnittstelle (`ReadApi`, Pfad `/beweis/konto/...`).
Jeder Full Node, der die ReadApi ausliefert (MiningServer unter `/api/v2`,
node-core unter `/api/lesen`), beantwortet ihn -- auch pool.yskar.app, ohne
eigene Anpassung.

| Status | `error` | Bedeutung |
|---|---|---|
| 200 | – | Beweis (unten) |
| 400 | `bad_address` / `bad_height` | Adresse nicht lesbar (Praefix `ysr`) / `hoehe` keine Dezimalzahl ohne fuehrende Null (0 … 9 999 999 999) |
| 404 | `not_found` | Kette leer oder `hoehe` ueber dem Kopf (`tipHeight` dabei) |
| 422 | `vor_fassung_6` | Hoehe unter `v6Height`: Wurzel ist dort kein SMT |
| 422 | `hoehe_nicht_verfuegbar` | Kein Zustand fuer diese Hoehe gehalten (siehe Historisch) |
| 503 | `beschaeftigt` | Neuer Baum aus einer Marke zu frueh (`retryAfterMs`) |
| 503 | `zustand_nicht_bereit` / `zustand_weicht_ab` | Knoten laedt noch / Baum passt nicht zum Header -- es wird NIE ein ungeprueftes Ergebnis geliefert |

### Historische Hoehen

Der Knoten haelt nur den Zustand am Kopf und Zustandsmarken alle 200 Bloecke
(`SNAPSHOT_INTERVAL`, Hoehe 0, 200, 400, …). Beweise gibt es deshalb:

- am Kopf (ohne `hoehe` oder `hoehe` = Kopf): Baum im Speicher, je Anfrage nur
  um die Unterschiede nachgezogen;
- an Markenhoehen der aktiven Kette: Baum aus der Marke, O(Konten) Hashes,
  Wurzel gegen den Header geprueft. Begrenzt: hoechstens 2 solche Baeume im
  Speicher, ein Neubau hoechstens alle 2 s (sonst 503), Marken ueber
  250 000 Konten werden nicht gebaut. Existenz, Form (JSON-Array) und
  Kontenzahl werden vorher ohne Laden geprueft (`ChainStore.snapshotKopf`,
  `json_type`/`json_array_length` in SQLite) und ergeben bei Fehlern 422 --
  auch waehrend der Drosselung. 503 kommt nur, wenn wirklich gebaut wuerde;
  der Zeitstempel fuer das 2-s-Intervall wird erst nach erfolgreichem Bau
  gesetzt.

Alle anderen Hoehen: `422 hoehe_nicht_verfuegbar` mit `snapshotInterval`.
Bloecke samt Signaturen nachzurechnen wird oeffentlich bewusst nicht
angeboten. Es wird nie still der Kopfzustand fuer eine andere Hoehe geliefert.

## Antwort (200)

```json
{
  "format": "yskar-account-proof-1",
  "network": "yskar-regtest-v6",
  "address": "ysr1…",
  "rawAddress": "<hex>",
  "key": "<64 hex>",
  "height": 0,
  "tipHeight": 5,
  "blockHash": "<64 hex>",
  "header": "<272 hex>",
  "stateRoot": "<64 hex>",
  "included": true,
  "account": { "balance": "87500000000", "nonce": "0" },
  "proof": { "siblings": ["<64 hex>", …],
             "terminal": { "type": "leaf", "key": "<64 hex>", "value": "<162 hex>" } }
}
```

`network` und `tipHeight` sind Auskunft, nicht Teil der Pruefung.

## Kodierung

- **Hex:** nur `0-9a-f` (Kleinbuchstaben), zwei Zeichen je Byte, Bytes in
  Speicherreihenfolge -- nichts wird umgedreht. Grossbuchstaben, `0x`,
  ungerade Laenge: ablehnen.
- **Zahlen:** `height` JSON-Zahl; `balance`/`nonce` Dezimal-String ohne
  fuehrende Nullen, u64.
- **Header (136 Byte, Little-Endian):**

| Byte | Feld |
|---|---|
| 0–3 | version u32 LE |
| 4–7 | height u32 LE |
| 8–39 | prevHash |
| 40–71 | merkleRoot |
| 72–103 | **stateRoot** |
| 104–111 | timestamp u64 LE |
| 112–115 | difficulty (kodiert) u32 LE |
| 116–119 | txCount u32 LE |
| 120–127 | extranonce u64 LE |
| 128–135 | nonce u64 LE |

- **blockHash** = `sha256(sha256(header))`, so wie er herauskommt (die
  fuehrenden Nullbytes des Proof of Work stehen vorn).
- **rawAddress:** 20 Byte (Version 0) oder 33 Byte = `0x01 | 32 Byte` (Version 1).
- **key** = `sha256(rawAddress)` (einfach, nicht doppelt).
- **Kontoeintrag (value, 81 Byte):** `0x01 | balance u64 LE | nonce u64 LE |
  32 × 0x00 (codeHash) | 32 × 0x00 (storageRoot)`. Ein Eintrag mit
  balance = nonce = 0 steht nie im Baum.
- **Hashes im Baum** (sha256d = doppeltes SHA-256):
  - `leaf(key, value) = sha256d(0x00 | key | value)`
  - `node(l, r)       = sha256d(0x01 | l | r)`
  - `EMPTY            = 32 × 0x00`
- **Bits:** Bit `d` des Schluessels = `(key[d / 8] >> (7 - d % 8)) & 1`,
  also MSB zuerst; Bit 0 entscheidet an der Wurzel. 0 = links.

## Beweis pruefen

`siblings[d]` (d = 0 an der Wurzel) ist der Hash der jeweils anderen Seite;
`D = siblings.length` ist die Tiefe des Endes.

1. `D ≤ 256`; jedes Geschwister genau 32 Byte.
2. Ist `D > 0`, darf `siblings[D-1]` nicht EMPTY sein (Kompaktierung: ein
   Teilbaum mit hoechstens einem Konto IST sein Blatt).
3. Ende:
   - `{"type":"empty"}`: `h = EMPTY`; `D = 256` ablehnen. Ergebnis: nicht enthalten.
   - `{"type":"leaf","key":k',"value":v}`: `k'` 32 Byte, `v` genau 81 Byte;
     die ersten `D` Bits von `k'` muessen gleich denen von `key` sein.
     `h = leaf(k', v)`. Ist `k' = key`: enthalten mit Wert `v`; sonst nicht
     enthalten (an dieser Stelle steht ein anderes Konto).
   - Fremde Felder oder andere `type`: ablehnen.
4. Fuer `d = D-1 … 0`: Bit d von `key` = 0 → `h = node(h, siblings[d])`,
   sonst `h = node(siblings[d], h)`.
5. `h` muss gleich `stateRoot` aus dem Header (Byte 72–103) sein.

Sonderfaelle: leerer Baum = Wurzel EMPTY, `siblings = []`, Ende `empty`.
Ein einziges Konto = Wurzel ist sein Blatt, `siblings = []`, Ende `leaf`.
Zwischen Trennstellen stehen EMPTY-Geschwister ("Huellen"); nur das letzte
darf nicht EMPTY sein.

## Antwort pruefen (verifyKontoBeweis)

1. `format = "yskar-account-proof-1"`.
2. `header` 136 Byte; `sha256d(header) = blockHash`; `height` = Byte 4–7;
   `stateRoot` = Byte 72–103.
3. `address` dekodiert zu `rawAddress`, und beides ist die **erfragte**
   Adresse; `key = sha256(rawAddress)`. Die erfragte Adresse ist Pflicht
   (Text oder Rohform, streng: nicht leer, richtiger Typ, dekodierbar bzw.
   gueltige Rohform; beide angegeben → muessen gleich sein). Sonst ist das
   Ergebnis ungueltig (`address_erwartet`). Optionaler erwarteter
   Blockhash: genau 32 Byte; optionale erwartete Hoehe: ganze Zahl ≥ 0.
4. Beweis wie oben gegen `stateRoot`.
5. Enthalten: Eintrag streng lesen (Version 1, Nullfelder, nicht 0/0).
   Nicht enthalten: Stand 0/0.
6. `included` und `account` muessen genau dem Bewiesenen entsprechen.

Was das NICHT zusichert: dass der Header zur Kette mit der meisten Arbeit
gehoert. Der Client muss den Header ueber eine Header-Kette (Phase 2) oder
einen schon vertrauten `blockHash` pruefen. Ohne diesen Schritt beweist die
Antwort nur "dieser Header sagt das".

## Testvektoren

`tests/fixtures/spv-konto-beweis-vektoren.json`:

- `smt[]`: `{ name, root, key, valueLength, proof, expect }` -- reine
  Baumbeweise (leerer Baum, ein Blatt in Tiefe 0, acht Eintraege,
  Huellen bis Tiefe 256, Faelschungen).
- `account[]`: `{ name, expected: {address?, height?, blockHash?}, response, expect }`
  -- echte Antworten einer festen Regtest-V6-Kette (6 Bloecke; Kopf und
  Marke 0) und Faelschungen.
- `expect.ok` ist verbindlich. `reason` ist der Grund der TS-Referenz und
  nur informativ; `"json"` heisst: schon das Lesen der JSON-Form scheitert.

Die Datei wird bei jedem `npm test` mit einer Neuerzeugung verglichen
(`tests/spv-vektoren.test.ts`). Neu schreiben nur nach bewusster
Formataenderung: Datei loeschen und den Test laufen lassen.
