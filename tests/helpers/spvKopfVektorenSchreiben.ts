/**
 * Schreibt tests/fixtures/spv-kopf-vektoren.json neu (mint dabei rund
 * 65 Header im Regtest -- dauert einige Minuten). Nur nach einer
 * bewussten Formataenderung:
 *   node --experimental-strip-types tests/helpers/spvKopfVektorenSchreiben.ts
 */
import { writeFileSync } from 'node:fs';
import { erzeugeKopfVektoren } from './spvKopfVektoren.ts';

const ziel = new URL('../fixtures/spv-kopf-vektoren.json', import.meta.url);
writeFileSync(ziel, JSON.stringify(erzeugeKopfVektoren(), null, 2) + '\n');
console.log(`geschrieben: ${ziel.pathname}`);
