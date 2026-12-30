import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/PortfolioView';
import { getToken } from '@/config/tokens';
import { getLiquidityReadProvider } from '@/lib/liquidityRead';
import * as prices from '@/lib/priceOracle';

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: '0xabc', isConnected: true }),
  useChainId: () => 42161,
  usePublicClient: () => undefined,
}));

it('keeps wallet data but withholds combined totals when the initial LP read fails', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  client.setQueryData(['portfolio', 'prices', 42161], [{ tokenId: 'usdc', priceUSD: 1 }]);
  client.setQueryData(['portfolio', 'balances', 42161, '0xabc'], [
    { token: getToken('usdc')!, balance: 12, source: 'wallet-rpc' },
  ]);
  const queryKey = ['liquidity-read', 'positions', 42161, '0xabc'];
  await client.prefetchQuery({
    queryKey,
    queryFn: async () => { throw new Error('Position read failed'); },
  });

  const render = () => renderToStaticMarkup(
    <QueryClientProvider client={client}><PortfolioView /></QueryClientProvider>
  );
  const failed = render();
  expect(failed).not.toContain('No LP positions found');
  expect(failed).toContain('Could not load LP positions.');
  expect(failed).toContain('USDC');
  expect(failed).toContain('$12.00');
  expect(failed).not.toContain('$0.00');
  expect(failed).not.toContain('% of total');
  expect(failed.split('>Total portfolio</p>')[1].split('</div>')[0]).not.toContain('$');

  client.setQueryData(queryKey, []);
  const empty = render();
  expect(empty).toContain('No LP positions found');
  expect(empty).toContain('100.0% of total');
  expect(empty).toContain('$0.00');
});

it('identifies fixture positions in the portfolio without mislabeling wallet balances', async ({ onTestFinished }) => {
  const priceRead = vi.spyOn(prices, 'getTokenPrices').mockImplementation(async tokens =>
    tokens.map(token => ({ tokenId: token.id, symbol: token.symbol, priceUSD: 1, lastUpdated: 1 }))
  );
  onTestFinished(() => { priceRead.mockRestore(); });
  const positions = await getLiquidityReadProvider().getUserPositions(42161, '0xabc');
  expect(positions.length).toBeGreaterThan(0);

  const client = new QueryClient();
  const queryKey = ['liquidity-read', 'positions', 42161, '0xabc'];
  client.setQueryData(queryKey, positions);
  client.setQueryData(['portfolio', 'prices', 42161], [{ tokenId: 'usdc', priceUSD: 1 }]);
  const render = (source: 'wallet-rpc' | 'simulated') => {
    client.setQueryData(['portfolio', 'balances', 42161, '0xabc'], [
      { token: getToken('usdc')!, balance: 12, source },
    ]);
    return renderToStaticMarkup(
      <QueryClientProvider client={client}><PortfolioView /></QueryClientProvider>
    );
  };

  const mixed = render('wallet-rpc');
  expect(mixed.split('>Total portfolio</p>')[1].split('</div>')[0]).toContain('Includes simulated LP positions.');
  expect(mixed).toContain('Simulated LP positions count toward values, fees, and percentages.');
  expect(mixed.match(/>simulated<\/span>/g)).toHaveLength(positions.length);
  expect(mixed).not.toContain('simulated wallet balances');
  expect(render('simulated')).toContain('Includes simulated wallet balances and LP positions.');

  client.setQueryData(queryKey, positions.map(position => ({ ...position, isSimulated: false })));
  expect(render('wallet-rpc')).not.toContain('simulated');
});
