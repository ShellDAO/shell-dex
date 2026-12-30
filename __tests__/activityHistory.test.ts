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
  const storage = { getItem: vi.fn((): string | null => JSON.stringify(rows)), setItem: vi.fn() };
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

  it('keeps the first valid copy of a cached transaction within each chain, wallet and kind', async () => {
    const latest = { ...swap, id: '0xabc-0xAb', txHash: '0xAb', timestamp: 2, receipt: undefined };
    const older = { ...latest, id: '0xabc-0xaB', txHash: '0xaB', owner: '0xabc', timestamp: 1 };
    const others = [
      { ...latest, chainId: 424242 },
      { ...latest, id: '0xdef-0xAb', owner: '0xDEF' },
      { ...latest, id: '0xabc-0xAb-bridge', kind: 'bridge' },
    ];
    const { history, storage } = await loadHistory([
      { ...latest, tokenChanges: null }, latest, ...others, older,
    ]);

    expect(history.getTransactionActivitySnapshot()).toEqual([latest, ...others]);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('counts only distinct valid entries toward the 40-item history limit', async () => {
    const rows = Array.from({ length: 41 }, (_, i) => ({
      ...swap, id: String(i), txHash: '0x' + i.toString(16), receipt: undefined,
    }));
    const { history } = await loadHistory([null, rows[0], ...rows]);
    expect(history.getTransactionActivitySnapshot()).toEqual(rows.slice(0, 40));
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

  it('preserves a newer write from another tab when adding an activity', async () => {
    const { history, storage } = await loadHistory([swap]);
    const previous = history.getTransactionActivitySnapshot();
    const other = { ...swap, id: 'other', txHash: '0x2', timestamp: 2, receipt: undefined };
    const next = { ...swap, id: 'next', txHash: '0x3', timestamp: 3, receipt: undefined };
    storage.getItem.mockReturnValue(JSON.stringify([other, swap]));

    history.recordTransactionActivity(next);

    expect(previous).toEqual([swap]);
    expect(history.getTransactionActivitySnapshot()).toEqual([next, other, swap]);
    expect(storage.setItem).toHaveBeenCalledWith(
      'shell-dex:transaction-activity:v1', JSON.stringify([next, other, swap])
    );
  });

  it('does not restore history cleared by another tab after a local write', async () => {
    const { history, storage } = await loadHistory([]);
    history.recordTransactionActivity(swap);
    storage.getItem.mockReturnValue(null);
    const next = { ...swap, id: 'next', txHash: '0x2', receipt: undefined };

    history.recordTransactionActivity(next);

    expect(history.getTransactionActivitySnapshot()).toEqual([next]);
    expect(storage.setItem).toHaveBeenLastCalledWith(
      'shell-dex:transaction-activity:v1', JSON.stringify([next])
    );
  });

  it('retains an unsaved activity when storage has not changed', async ({ onTestFinished }) => {
    const { history, storage } = await loadHistory([swap]);
    const unsaved = { ...swap, id: 'unsaved', txHash: '0x2', receipt: undefined };
    const next = { ...swap, id: 'next', txHash: '0x3', receipt: undefined };
    storage.setItem.mockImplementationOnce(() => { throw new Error('Storage full'); });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => { error.mockRestore(); });
    history.recordTransactionActivity(unsaved);
    expect(error).toHaveBeenCalledOnce();

    history.recordTransactionActivity(next);

    expect(storage.setItem).toHaveBeenLastCalledWith(
      'shell-dex:transaction-activity:v1', JSON.stringify([next, unsaved, swap])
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

describe('swap activity', () => {
  it.each(['success', 'failed'] as const)('records token changes only for completed swaps (%s)', async status => {
    const { history, storage } = await loadHistory([]);
    const { getToken } = await import('@/config/tokens');
    const receipt = { ...swap.receipt!, status, title: status === 'success' ? 'Swap Successful' : 'Swap Failed' };
    const activity = history.buildSwapTransactionActivity({
      chainId: swap.chainId, owner: swap.owner, receipt,
      inputToken: getToken('eth')!, inputAmount: '1',
      outputToken: getToken('usdc')!, outputAmount: '2000',
    });
    history.recordTransactionActivity(activity);

    const tokenChanges = status === 'success' ? [
      { symbol: 'ETH', amount: '1', direction: 'out' },
      { symbol: 'USDC', amount: '2000', direction: 'in' },
    ] : [];
    expect(history.getRecentTransactionActivities(swap.chainId, swap.owner)).toMatchObject([
      { status, receipt, tokenChanges },
    ]);
    expect(JSON.parse(storage.setItem.mock.calls[0][1])).toMatchObject([{ status, receipt, tokenChanges }]);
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
