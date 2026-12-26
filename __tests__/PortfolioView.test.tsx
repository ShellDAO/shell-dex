import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/PortfolioView';
import { getToken } from '@/config/tokens';
import { buildWalletAssetBalances, type WalletBalanceSource } from '@/lib/portfolio';

const ethSource = vi.fn((): WalletBalanceSource => 'wallet-rpc');

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: '0xabc', isConnected: true }),
  useChainId: () => 42161,
}));

vi.mock('@/hooks', () => ({
  useTransactionActivityFeed: () => [],
  usePortfolioSnapshot: () => {
    const walletAssets = buildWalletAssetBalances([
      { token: getToken('eth')!, balance: 0.00001234, source: ethSource() },
      { token: getToken('usdc')!, balance: 12.345678, source: 'wallet-rpc' },
    ], new Map([['eth', 3000], ['usdc', 1]]));
    const totalWalletValueUsd = walletAssets.reduce((sum, asset) => sum + asset.valueUsd, 0);
    return {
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
