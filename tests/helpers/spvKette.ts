/**
 * Deterministische Regtest-Kette (Fassung 6 ab Block 0) fuer Kontobeweise.
 *
 * Block 0 geht an M allein -- an Hoehe 0 hat der Baum genau ein Konto
 * (kompaktiertes Blatt in Tiefe 0). Danach wechseln die Miner, und in
 * Block 3 ueberweist M an R (M hat danach Nonce 1). Alles fest: gleiche
 * Zeitstempel, gleiche Schluessel, also gleiche Bloecke bei jedem Lauf.
 */
import { ChainStore } from '../../src/lib/node/fullnode/ChainStore.ts';
import { ChainManager } from '../../src/lib/node/fullnode/ChainManager.ts';
import { TxPool } from '../../src/lib/node/fullnode/TxPool.ts';
import { ReadApi } from '../../src/lib/node/fullnode/ReadApi.ts';
import { REGTEST_V6, type ConsensusParams } from '../../src/lib/core/networks.ts';
import { buildTransfer, transferVersionAt } from '../../src/lib/core/tx.ts';
import { keypairFromMnemonic } from '../../src/lib/core/wallet.ts';
import { UNIT, MIN_FEE } from '../../src/lib/core/params.ts';
import { emptyState, applyBlock } from '../../src/lib/core/state.ts';
import { mineBlock } from './regtest.ts';

const WORTE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

export const SPV_M = keypairFromMnemonic(WORTE, '', 0, 0);
export const SPV_A = [0x11, 0x22, 0x33].map(x => new Uint8Array(20).fill(x));
export const SPV_R = new Uint8Array(20).fill(0x44);
/** Nie in der Kette. */
export const SPV_FEHLT = new Uint8Array(20).fill(0x99);

export function baueSpvKette(n: number, opts: { params?: ConsensusParams; readApi?: Partial<ConstructorParameters<typeof ReadApi>[0]> } = {}) {
  const P = opts.params ?? REGTEST_V6;
  const state = emptyState();
  const store = new ChainStore(':memory:', { network: P.network, chainId: P.chainId });
  const chain = new ChainManager(store, P);
  let prev: Uint8Array = new Uint8Array(32);
  for (let h = 0; h < n; h++) {
    const miner = h % 4 === 0 ? SPV_M.addressRaw : SPV_A[(h % 4) - 1];
    const mempool = h === 3
      ? [buildTransfer({ chainId: P.chainId, from: SPV_M.addressRaw, to: SPV_R, amount: UNIT, fee: MIN_FEE,
          nonce: 0n, version: transferVersionAt(h, P.v6Height), publicKey: SPV_M.publicKey, privateKey: SPV_M.privateKey })]
      : [];
    const g = mineBlock({ height: h, prevHash: prev, state, timestamp: 1_788_912_000n + BigInt(h) * P.targetBlockTime,
      miner, mempool, params: P, extra: 'spv' });
    const r = applyBlock(state, g.block, P);
    if (!r.ok) throw new Error(`SPV-Kette: Block ${h}: ${r.error?.reason}`);
    const a = chain.accept(g.body);
    if (!a.ok) throw new Error(`SPV-Kette: Block ${h} nicht angenommen`);
    prev = g.hash;
  }
  const api = new ReadApi({ chain, store, pool: new TxPool(P), params: P, ...opts.readApi });
  return { P, store, chain, api, state };
}
