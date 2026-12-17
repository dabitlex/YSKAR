/**
 * Schreibt tests/fixtures/spv-konto-beweis-vektoren.json neu.
 * Nur nach einer bewussten Formataenderung:
 *   node --experimental-strip-types tests/helpers/spvVektorenSchreiben.ts
 */
import { writeFileSync } from 'node:fs';
import { erzeugeVektoren } from './spvVektoren.ts';

const ziel = new URL('../fixtures/spv-konto-beweis-vektoren.json', import.meta.url);
writeFileSync(ziel, JSON.stringify(erzeugeVektoren(), null, 2) + '\n');
console.log(`geschrieben: ${ziel.pathname}`);
