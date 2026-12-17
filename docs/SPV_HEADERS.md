# Header-Kette (SPV, Phase 2)

Ein leichter Client (die Wallet) laedt nur Header, keine Bloecke, und prueft
sie selbst. Damit weiss er, welcher Header zur Kette mit Arbeitsnachweis
gehoert -- und erst dann bedeutet ein Kontobeweis gegen dessen Zustandswurzel
etwas ([SPV_PROOFS.md](SPV_PROOFS.md)).

Code: `src/lib/core/kopfKette.ts` (Referenz), Endpunkt in
`src/lib/node/fullnode/ReadApi.ts` (`kopfzeilen`), Abfrage in
`ChainStore.mainHeaders`. Tests: `tests/spv-kopf.test.ts`.

## Endpunkt

```text
GET /api/v2/headers?from=<hoehe>&count=<n>
```

| Parameter | Bedeutung |
|---|---|
| `from` | erste Hoehe, Vorgabe 0. Dezimal ohne fuehrende Null, sonst `400 bad_from` |
| `count` | hoechstens so viele Header, Vorgabe und Obergrenze `KOEPFE_MAX` = 2.000. Sonst wie `from`, Fehler `400 bad_count` |

Antwort `200`:

```json
{ "format": "yskar-headers-1", "from": 13001, "tip": 13770,
  "tipHash": "<64 hex>", "headers": ["<272 hex>", "..."] }
```

- `headers[i]` ist der Header der aktiven Kette auf Hoehe `from + i`: genau
  die 136 Byte aus PROTOCOL.md "Block header", Hex in Kleinbuchstaben.
- Die Liste ist lueckenlos ab `from`; liegt `from` ueber `tip`, ist sie leer.
- Der Knoten prueft nichts fuer den Client. Ein Knoten kann luegen,
  Header weglassen oder eine kuerzere Kette liefern -- der Client prueft
  jeden Header selbst und vergleicht bei mehreren Knoten die Arbeit.

Die ganze Kette sind bei Hoehe 13.770 rund 1,9 MB, also sieben Abrufe.

## Anker

Der Client beginnt nicht beim Genesis-Block, sondern an einem Anker, dessen
Hash fest in der App steht. Ein Anker sind `ankerLaenge()` aufeinanderfolgende
Header: `max(lwmaWindow + 2, 11)` = **47** im Mainnet. Das ist genau das
Fenster, das der Knoten fuer einen neuen Block liest
(`ChainManager.vorgeschichte`); mit weniger liesse sich die Difficulty des
naechsten Headers nicht nachrechnen.

`ankerPruefen` verlangt: jeder Header 136 Byte und lesbar, Hoehen lueckenlos,
`prevHash` verkettet, Hash des letzten = fester Hash. Proof of Work und
Difficulty des Ankers werden nicht geprueft -- ihm wird ueber den Hash
vertraut. Kuerzer als 47 darf ein Anker nur sein, wenn er beim Genesis-Block
(Hoehe 0) beginnt.

Ein neuerer Anker in einer neuen App-Version spart Ladezeit; ein falscher
Anker laesst sich nicht unterschieben, ohne die App zu tauschen.

## Header anhaengen

`kopfAnhaengen(stand, header, jetzt)` prueft einen Header gegen die letzten
47 -- mit den Funktionen des Knotens und in seiner Reihenfolge
(`ChainManager.accept`, `validateBlock`). Der erste Verstoss entscheidet:

| # | Regel | `grund` |
|---|---|---|
| 1 | 136 Byte, Difficulty-Feld lesbar | `unlesbar` |
| 1 | sha256d(Header) <= Ziel der genannten Difficulty | `pow_failed` |
| 1 | Version: 1 unter `v6Height`, 6 ab dort; hoeher als 6 | `bad_version`, `higher_revision` |
| 2 | Hoehe = Vorgaenger + 1 | `height` |
| 2 | `prevHash` = Hash des Vorgaengers | `prev_hash` |
| 3 | Zeit > Median der letzten 11 (`too_early`), <= `jetzt` + 120 s (`too_far_ahead`), ab Fassung 5 >= Vorgaenger (`before_parent`) | `timestamp`, `detail` wie in Klammern |
| 4 | Difficulty zwischen gelockerter und regulaerer Vorgabe (LWMA, Notfallregel, ab 6.000 `floorDifficulty`), mindestens `minDifficulty` | `difficulty` |

Achtung beim Nachbauen: `floorDifficulty` greift in `checkDifficulty` ab Hoehe
6.000 (`DIFF_V4_HEIGHT`) in JEDEM Netz, auch im Regtest -- nicht ab einer
Hoehe aus den Netzparametern.

`arbeitSeitAnker` ist die Summe der Difficulty aller angehaengten Header.
Liefern zwei Knoten verschiedene gueltige Ketten vom selben Anker, gilt die
mit mehr Arbeit (PROTOCOL.md "Chain selection").

## Testvektoren

- `tests/fixtures/spv-kopf-vektoren.json` (`yskar-header-vectors-1`, Erzeugung
  `tests/helpers/spvKopfVektorenSchreiben.ts`): Einzelrechnungen
  (Difficulty-Feld, `floorDifficulty`, LWMA fuer Mainnet und Regtest,
  Notfallregel, Median), eine Regtest-Kette (Fassung 6 ab 0) mit einem Block
  nach der Notfallregel, und 13 Header, die je genau eine Regel verletzen --
  alle mit gueltigem Proof of Work. Ein Client muss die Kette annehmen und
  jeden falschen Header mit demselben `grund` ablehnen; bei `timestamp` auch
  mit demselben `detail`.
- `tests/fixtures/spv-kopf-mainnet.json` (`yskar-header-mainnet-1`, Erzeugung
  `tests/helpers/spvKopfMainnetHolen.ts`): echte Mainnet-Header ab 6.000,
  7.000, 10.000 und 13.001, je mit Anker. Ein Client muss alle annehmen und
  auf denselben `tipHash` und dieselbe Arbeit kommen.
