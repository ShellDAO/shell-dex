import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/PortfolioView';
import { getToken } from '@/config/tokens';
import type { TransactionActivityRecord } from '@/lib/activityHistory';
import { buildWalletAssetBalances, type WalletBalanceSource } from '@/lib/portfolio';

const ethSource = vi.fn((): WalletBalanceSource => 'wallet-rpc');
const isLoading = vi.fn(() => false);
const activityFeed = vi.fn((): TransactionActivityRecord[] => []);

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: '0xabc', isConnected: true }),
  useChainId: () => 42161,
}));

vi.mock('@/hooks', () => ({
  useTransactionActivityFeed: () => activityFeed(),
  usePortfolioSnapshot: () => {
    const walletAssets = buildWalletAssetBalances([
      { token: getToken('eth')!, balance: 0.00001234, source: ethSource() },
      { token: getToken('usdc')!, balance: 12.345678, source: 'wallet-rpc' },
    ], new Map([['eth', 3000], ['usdc', 1]]));
    const totalWalletValueUsd = walletAssets.reduce((sum, asset) => sum + asset.valueUsd, 0);
    return {
      isLoading: isLoading(),
      data: {
        walletAssets, positions: [], totalWalletValueUsd, totalValueUsd: totalWalletValueUsd,
        totalLiquidityValueUsd: 0, totalFees24hUsd: 0,
        usedFallbackBalances: walletAssets.some(asset => asset.source === 'simulated'),
      },
    };
  },
}));

it('shows small positive wallet balances without changing ordinary balance rounding', () => {
  const html = renderToStaticMarkup(<PortfolioView />);
  const small = (0.00001234).toLocaleString(undefined, { maximumFractionDigits: 8 });
  const ordinary = (12.3457).toLocaleString(undefined, { maximumFractionDigits: 4 });
  expect(html).toContain(`>${small}</td>`);
  expect(html).toContain(`>${ordinary}</td>`);
});

it('flags simulated balances on the affected row and both totals only when used', () => {
  ethSource.mockReturnValueOnce('simulated');
  const mixed = renderToStaticMarkup(<PortfolioView />);
  const live = renderToStaticMarkup(<PortfolioView />);

  for (const title of ['Total portfolio', 'Wallet value']) {
    const card = mixed.split(`>${title}</p>`)[1].split('</div>')[0];
    expect(card).toContain('Includes simulated wallet balances.');
  }
  expect(mixed.match(/>simulated<\/span>/g)).toHaveLength(1);
  expect(live).not.toContain('simulated');
});

it('labels only activities with an explicitly simulated receipt', () => {
  const bridge: TransactionActivityRecord = {
    id: 'bridge', kind: 'bridge', title: 'Bridge delivered', summary: 'Arbitrum → Shell',
    chainId: 42161, owner: '0xabc', txHash: '0x1', status: 'success',
    timestamp: Date.now(), tokenChanges: [],
  };
  const receipt = {
    chainId: bridge.chainId, transactionHash: bridge.txHash, status: bridge.status,
    title: bridge.title, items: [],
  };

  const cases: [TransactionActivityRecord['receipt'], boolean][] = [
    [undefined, false],
    [receipt, false],
    [{ ...receipt, isSimulated: false }, false],
    [{ ...receipt, isSimulated: true }, true],
  ];
  for (const [value, showLabel] of cases) {
    activityFeed.mockReturnValueOnce([{ ...bridge, receipt: value }]);
    const html = renderToStaticMarkup(<PortfolioView />);
    expect(html).toContain(bridge.title);
    expect(html.includes('>simulated</span>')).toBe(showLabel);
    expect(html.includes('View receipt')).toBe(!!value);
  }
});

it('waits for the full snapshot before showing portfolio mix figures', () => {
  const renderMix = () => renderToStaticMarkup(<PortfolioView />)
    .split('>Portfolio mix</h3>')[1].split('>Snapshot status</h3>')[0];

  // Wallet balances have arrived, but liquidity positions are still loading.
  isLoading.mockReturnValueOnce(true);
  const pending = renderMix();
  expect(pending).toContain('Loading LP positions');
  expect(pending).not.toContain('$');
  expect(pending).not.toContain('% of total');
  expect(pending).not.toContain('>2</p>');

  const ready = renderMix();
  expect(ready).toContain('$12.38');
  expect(ready).toContain('$0.00');
  expect(ready).toContain('100.0% of total');
  expect(ready).toContain('>2</p>');
});
