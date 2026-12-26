import { describe, expect, it, vi } from 'vitest';
import { useBridgeActivityFeed } from '@/hooks/useBridgeExecution';
import { useLiquidityActivityFeed } from '@/hooks/useLiquidityWrites';
import { useTransactionActivityFeed } from '@/hooks/useTransactionActivityFeed';
import { recordTransactionActivity, type TransactionActivityRecord } from '@/lib/activityHistory';
import { applySimulatedLiquidityMutation, getLiquidityActivitySnapshot } from '@/lib/liquidityRead';

vi.mock('@/lib/priceOracle', () => ({ getTokenPrices: async () => [] }));
vi.mock('wagmi', () => ({}));
vi.mock('@tanstack/react-query', () => ({}));

// React compares consecutive snapshot reads by identity before committing a render.
vi.mock('react', () => ({
  useMemo: (compute: () => unknown) => compute(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown, server: () => unknown) => {
    const snapshot = read();
    expect(read()).toBe(snapshot);
    expect(server()).toBe(server());
    return snapshot;
  },
}));

describe('activity feed snapshots', () => {
  it('keeps disconnected feeds empty', () => {
    expect(useTransactionActivityFeed()).toEqual([]);
    expect(useBridgeActivityFeed()).toEqual([]);
  });

  it('updates transaction and bridge feeds while preserving wallet and chain filters', () => {
    const swap: TransactionActivityRecord = {
      id: 'swap', kind: 'swap', status: 'success', chainId: 42161, owner: '0xABC',
      txHash: '0x1', title: 'Swap', summary: '', timestamp: 1, tokenChanges: [],
    };
    const bridge = { ...swap, id: 'bridge', kind: 'bridge' as const, txHash: '0x2' };
    recordTransactionActivity(swap);
    expect(useTransactionActivityFeed(42161, '0xabc')).toEqual([swap]);
    recordTransactionActivity(bridge);
    expect(useTransactionActivityFeed(42161, '0xabc')).toEqual([bridge, swap]);
    expect(useBridgeActivityFeed('0xabc', 42161)).toEqual([bridge]);
    expect(useBridgeActivityFeed('0xabc', 424242)).toEqual([]);
    expect(useTransactionActivityFeed(42161, '0xdef')).toEqual([]);
  });

  it('keeps failed swap receipts without presenting quotes as token transfers', () => {
    const swap: TransactionActivityRecord = {
      id: 'completed', kind: 'swap', status: 'success', chainId: 42161, owner: '0x456',
      txHash: '0x5', title: 'Swap executed', summary: 'ETH → USDC', timestamp: 1,
      tokenChanges: [
        { symbol: 'ETH', amount: '1', direction: 'out' },
        { symbol: 'USDC', amount: '2000', direction: 'in' },
      ],
    };
    const failed: TransactionActivityRecord = {
      ...swap, id: 'reverted', status: 'failed', txHash: '0x6', title: 'Swap failed', timestamp: 2,
      receipt: {
        chainId: 42161, transactionHash: '0x6', status: 'failed', title: 'Swap Failed',
        items: [], fee: { amount: '0.001', currency: 'ETH' },
      },
    };
    recordTransactionActivity(swap);
    recordTransactionActivity(failed);

    expect(useTransactionActivityFeed(42161, swap.owner)).toEqual([
      { ...failed, tokenChanges: [] },
      swap,
    ]);
    expect(failed.tokenChanges).toHaveLength(2);
  });

  it('only exposes receipts matching the activity chain, hash and status', () => {
    const swap: TransactionActivityRecord = {
      id: 'receipt-check', kind: 'swap', status: 'success', chainId: 42161, owner: '0x789',
      txHash: '0xabc', title: 'Swap', summary: '', timestamp: 1, tokenChanges: [],
    };
    const receipt = {
      chainId: swap.chainId, transactionHash: '0xABC', status: swap.status, title: 'Swap', items: [],
    };
    recordTransactionActivity({ ...swap, receipt });
    expect(useTransactionActivityFeed(swap.chainId, swap.owner)).toEqual([{ ...swap, receipt }]);

    for (const conflict of [
      { ...receipt, chainId: 424242 as const },
      { ...receipt, transactionHash: '0xdef' },
      { ...receipt, status: 'failed' as const },
    ]) {
      const activity = { ...swap, receipt: conflict };
      recordTransactionActivity(activity);
      expect(useTransactionActivityFeed(swap.chainId, swap.owner)).toEqual([swap]);
      expect(activity.receipt).toBe(conflict);
    }
  });

  it('deduplicates matching transaction hashes only on the same chain', () => {
    const swap: TransactionActivityRecord = {
      id: '0x123-0x4', kind: 'swap', status: 'success', chainId: 42161, owner: '0x123',
      txHash: '0x4', title: 'Swap', summary: '', timestamp: 1, tokenChanges: [],
    };
    const otherChain = { ...swap, chainId: 424242 as const };
    recordTransactionActivity(swap);
    recordTransactionActivity(otherChain);
    expect(useTransactionActivityFeed(42161, swap.owner)).toEqual([swap]);

    const updated = { ...otherChain, id: 'updated', timestamp: 2 };
    recordTransactionActivity(updated);
    expect(useTransactionActivityFeed(424242, swap.owner)).toEqual([updated]);
    expect(useTransactionActivityFeed(42161, swap.owner)).toEqual([swap]);
  });

  it('preserves liquidity snapshots and filters activity across wallet changes', async () => {
    const before = getLiquidityActivitySnapshot();
    expect(useLiquidityActivityFeed(42161, '0xabc')).toEqual([]);
    const { activity } = await applySimulatedLiquidityMutation({
      chainId: 42161, owner: '0xABC', poolId: 'arb-eth-usdc-30', mode: 'add',
      token0Amount: 1, token1Amount: 2, txHash: '0x3',
    });
    expect(before).toEqual([]);
    expect(useLiquidityActivityFeed(42161)).toEqual([]);
    expect(useLiquidityActivityFeed()).toEqual([]);
    expect(useLiquidityActivityFeed(42161, '0xdef')).toEqual([]);
    expect(useLiquidityActivityFeed(424242, '0xabc')).toEqual([]);
    expect(useLiquidityActivityFeed(42161, '0xabc')).toEqual([activity]);
  });
});
