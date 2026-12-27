import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { SwapPanel } from '@/components/SwapPanel';

vi.mock('@/hooks/useMounted', () => ({ useMounted: () => true }));
vi.mock('wagmi', () => ({
  useAccount: () => ({ isConnected: true, address: '0xabc' }),
  useChainId: () => 42161,
  usePublicClient: () => undefined,
  useWalletClient: () => ({ data: undefined }),
}));

it('links the direction and token to the correct amount field in each panel', () => {
  const html = renderToStaticMarkup(
    <>
      <SwapPanel />
      <SwapPanel />
    </>
  );
  const labels = [...html.matchAll(/<label[^>]* for="([^"]+)"[^>]*>(From|To)<span class="sr-only"> amount ([^<]+)<\/span>/g)];
  expect(labels.map(([, , direction, symbol]) => [direction, symbol])).toEqual([
    ['From', 'USDC'], ['To', 'SHELL'],
    ['From', 'USDC'], ['To', 'SHELL'],
  ]);

  const targets = labels.map(match => match[1]);
  expect(new Set(targets).size).toBe(4);
  const inputs = html.match(/<input[^>]*type="number"[^>]*>/g) ?? [];
  expect(inputs.map(tag => tag.match(/ id="([^"]+)"/)?.[1])).toEqual(targets);
});
