/**
 * Testvektoren fuer Kontobeweise (Kotlin): Die Datei muss genau der
 * Neuerzeugung entsprechen, und jeder Fall muss mit der TS-Referenz das
 * erwartete Ergebnis liefern. Format: docs/SPV_PROOFS.md.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

import { verifySmtProof, smtProofFromJson, strictHex } from '../src/lib/core/smt.ts';
import { verifyKontoBeweis } from '../src/lib/core/kontoBeweis.ts';
import { toHex } from '../src/lib/core/codec.ts';
import { erzeugeVektoren } from './helpers/spvVektoren.ts';
import { zeig } from './helpers/regtest.ts';

const DATEI = new URL('./fixtures/spv-konto-beweis-vektoren.json', import.meta.url);

test('SPV-Vektoren: Datei gleich der Neuerzeugung, jeder Fall wie erwartet', () => {
  const neu = erzeugeVektoren();
  const text = JSON.stringify(neu, null, 2) + '\n';
  // Neu schreiben: Datei loeschen oder leeren (der naechste Lauf legt sie an),
  // oder node --experimental-strip-types tests/helpers/spvVektorenSchreiben.ts
  if (!existsSync(DATEI) || readFileSync(DATEI, 'utf8') === '') writeFileSync(DATEI, text);
  assert.equal(readFileSync(DATEI, 'utf8'), text, 'Vektordatei veraltet oder nicht deterministisch');

  const v = JSON.parse(text);
  assert.ok(v.smt.length >= 20 && v.account.length >= 15);

  for (const f of v.smt) {
    const proof = smtProofFromJson(f.proof);
    if (!proof) {
      assert.deepEqual(f.expect, { ok: false, reason: 'json' }, f.name);
      continue;
    }
    const r = verifySmtProof(strictHex(f.root, 32), strictHex(f.key, 32), proof, { valueLength: f.valueLength });
    const ist = !r.ok ? { ok: false, reason: r.reason }
      : r.included ? { ok: true, included: true, value: toHex(r.value) } : { ok: true, included: false };
    assert.deepEqual(ist, f.expect, f.name);
  }

  for (const f of v.account) {
    const ex = { ...f.expected, blockHash: f.expected.blockHash ? strictHex(f.expected.blockHash, 32)! : undefined };
    const r = verifyKontoBeweis(f.response, ex);
    const ist = !r.ok ? { ok: false, reason: r.reason }
      : { ok: true, included: r.included, balance: r.balance.toString(), nonce: r.nonce.toString(), height: r.height };
    assert.deepEqual(ist, f.expect, `${f.name}: ${zeig(r)}`);
  }
});
