import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TransactionActivityRecord } from '@/lib/activityHistory';

const swap: TransactionActivityRecord = {
  id: 'swap', kind: 'swap', status: 'success', chainId: 42161, owner: '0xABC',
  txHash: '0x1', title: 'Swap executed', summary: 'ETH → USDC', timestamp: 1,
  tokenChanges: [{ symbol: 'ETH', amount: '1', direction: 'out' }],
  receipt: {
    chainId: 42161, transactionHash: '0x1', title: 'Swap Successful', status: 'success',
    items: [{ label: 'From', value: '1 ETH' }], fee: { amount: '0.001', currency: 'ETH' },
  },
};

async function loadHistory(rows: unknown[]) {
  const storage = { getItem: vi.fn(() => JSON.stringify(rows)), setItem: vi.fn() };
  vi.stubGlobal('window', { localStorage: storage });
  const history = await import('@/lib/activityHistory');
  return { storage, history };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('cached transaction activity', () => {
  it('keeps valid entries around malformed rows without writing during hydration', async () => {
    const other: TransactionActivityRecord = {
      ...swap, kind: 'bridge', chainId: 424242, id: 'other', owner: '0xDEF', txHash: '0x2',
      receipt: {
        chainId: 424242, transactionHash: '0x2', status: 'success', title: 'Bridge Complete',
        items: [], blockTime: 0, confirmations: 0, isSimulated: true,
      },
    };
    const { history, storage } = await loadHistory([
      swap, null, { ...swap, owner: 12 }, { ...swap, txHash: null },
      { ...swap, tokenChanges: [null] }, { ...swap, receipt: { ...swap.receipt, items: [null] } },
      other,
    ]);

    expect(history.getRecentTransactionActivities(42161, '0xabc')).toEqual([swap]);
    expect(history.getRecentTransactionActivities(424242, '0xdef')).toEqual([other]);
    const snapshot = history.getTransactionActivitySnapshot();
    expect(snapshot).toEqual([swap, other]);
    expect(history.getTransactionActivitySnapshot()).toBe(snapshot);
    expect(storage.getItem).toHaveBeenCalledOnce();
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('replaces a mixed-case hash only for the same chain, wallet and activity kind', async () => {
    const cached = { ...swap, id: '0xabc-0xaB', txHash: '0xaB', receipt: undefined };
    const others = [
      { ...cached, chainId: 424242 },
      { ...cached, id: '0xdef-0xaB', owner: '0xDEF' },
      { ...cached, id: '0xabc-0xaB-bridge', kind: 'bridge' },
    ];
    const { history, storage } = await loadHistory([cached, ...others]);
    const updated = { ...cached, id: '0xabc-0xAb', owner: '0xabc', txHash: '0xAb', timestamp: 2 };
    history.recordTransactionActivity(updated);

    expect(history.getTransactionActivitySnapshot()).toEqual([updated, ...others]);
    expect(storage.setItem).toHaveBeenCalledWith(
      'shell-dex:transaction-activity:v1', JSON.stringify([updated, ...others])
    );
  });

  it('can record a new activity even when the first cache read includes a null row', async () => {
    const { history, storage } = await loadHistory([null, swap]);
    const next = { ...swap, id: 'next', txHash: '0x3', receipt: undefined };
    history.recordTransactionActivity(next);

    expect(history.getTransactionActivitySnapshot()).toEqual([next, swap]);
    expect(storage.setItem).toHaveBeenCalledWith(
      'shell-dex:transaction-activity:v1', JSON.stringify([next, swap])
    );
  });
});

describe('activity timestamps', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it.each([
    { blockTime: 0, expected: 0 },
    { blockTime: 42, expected: 42000 },
    { blockTime: undefined, expected: 123456 },
  ])('records swap and bridge times for blockTime $blockTime', async ({ blockTime, expected }) => {
    const history = await import('@/lib/activityHistory');
    vi.spyOn(Date, 'now').mockReturnValue(123456);
    const token = { id: 'eth', symbol: 'ETH', name: 'Ether', decimals: 18, addresses: {} };
    const params = {
      chainId: swap.chainId, owner: swap.owner, inputAmount: '1', outputAmount: '2',
      receipt: { ...swap.receipt!, blockTime },
    };

    const trade = history.buildSwapTransactionActivity({
      ...params, inputToken: token, outputToken: { ...token, id: 'usdc', symbol: 'USDC' },
    });
    const bridge = history.buildBridgeTransactionActivity({
      ...params, token, sourceChainName: 'Arbitrum', destinationChainName: 'Shell',
    });
    expect([trade.timestamp, bridge.timestamp]).toEqual([expected, expected]);
  });
});

it('keeps small liquidity changes visible without losing precision on large amounts', async () => {
  const { buildLiquidityTransactionActivity } = await import('@/lib/activityHistory');
  const { getToken } = await import('@/config/tokens');
  const activity = buildLiquidityTransactionActivity({
    id: 'lp', mode: 'remove', chainId: 42161, owner: '0xABC', txHash: '0x1', timestamp: 1,
    poolId: 'eth-usdc', pairLabel: 'ETH/USDC', sharePercentDelta: 0.01, valueUsdDelta: 1234,
    token0: getToken('eth')!, token0Amount: 0.000012,
    token1: getToken('usdc')!, token1Amount: 1234.56789,
  });

  expect(activity.tokenChanges.map(change => change.amount)).toEqual([
    (0.000012).toLocaleString(undefined, { maximumFractionDigits: 6 }),
    (1234.5679).toLocaleString(undefined, { maximumFractionDigits: 4 }),
  ]);
});
