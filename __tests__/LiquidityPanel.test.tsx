import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { LiquidityPanel } from '@/components/LiquidityPanel';

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: '0xabc', isConnected: true }),
  useChainId: () => 42161,
  useWalletClient: () => ({ data: undefined }),
}));

it('only reports an empty position list after a successful read', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  const queryKey = ['liquidity-read', 'positions', 42161, '0xabc'];
  const render = () => renderToStaticMarkup(
    <QueryClientProvider client={client}><LiquidityPanel /></QueryClientProvider>
  );

  expect(render()).toContain('Loading LP positions');
  await client.prefetchQuery({
    queryKey,
    queryFn: async () => { throw new Error('Internal provider error'); },
  });
  const failed = render();
  expect(failed).not.toContain('No LP positions found');
  expect(failed).toContain('role="alert"');
  expect(failed).toContain('Could not load LP positions.');
  expect(failed).not.toContain('Internal provider error');

  client.setQueryData(queryKey, []);
  const empty = render();
  expect(empty).toContain('No LP positions found');
  expect(empty).not.toContain('Could not load LP positions.');
});

it('offers a keyboard button for each fee tier of the same pair', () => {
  const client = new QueryClient();
  const pool = { pairLabel: 'ETH/USDC', tvlUsd: 1000, volume24hUsd: 100, aprPercent: 1 };
  client.setQueryData(['liquidity-read', 'pools', 42161], [
    { ...pool, id: 'low', feeTierLabel: '0.05%' },
    { ...pool, id: 'high', feeTierLabel: '0.30%' },
  ]);

  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}><LiquidityPanel /></QueryClientProvider>
  );
  const table = html.split('<tbody')[1].split('</tbody>')[0];
  expect(table.match(/<button\b[^>]*type="button"/g) ?? []).toHaveLength(2);
  expect(table).toContain('aria-label="ETH/USDC pool, 0.05% fee"');
  expect(table).toContain('aria-label="ETH/USDC pool, 0.30% fee"');
  expect(table.match(/aria-pressed="false"/g) ?? []).toHaveLength(2);
});
