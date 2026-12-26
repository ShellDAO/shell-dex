import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/PortfolioView';
import { getToken } from '@/config/tokens';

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
