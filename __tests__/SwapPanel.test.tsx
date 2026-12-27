import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { SwapPanel } from '@/components/SwapPanel';
import { getToken } from '@/config/tokens';
import * as hooks from '@/hooks';
import { configureRouter, getQuote } from '@/lib/swapRouter';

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

it('identifies both token pickers and starts with both collapsed', () => {
  const html = renderToStaticMarkup(<SwapPanel />);
  const pickers = html.match(/<button[^>]*aria-expanded="false"[^>]*>/g) ?? [];
  expect(pickers).toHaveLength(2);
  expect(pickers[0]).toContain('aria-label="Select input token, USDC"');
  expect(pickers[1]).toContain('aria-label="Select output token, SHELL"');
});

it('allows fractional token amounts in both swap directions', () => {
  const html = renderToStaticMarkup(<SwapPanel />);
  const amounts = html.match(/<input[^>]*type="number"[^>]*>/g) ?? [];
  expect(amounts).toHaveLength(2);
  for (const amount of amounts) expect(amount).toContain('step="any"');
});

it('shows a new quote error alongside a previous swap failure', ({ onTestFinished }) => {
  onTestFinished(() => { vi.restoreAllMocks(); });
  const useSwapState = hooks.useSwapState;
  const useSwapExecution = hooks.useSwapExecution;
  vi.spyOn(hooks, 'useSwapState').mockImplementationOnce(() => ({
    ...useSwapState(), inputAmount: '1.0000001', quoteError: 'Maximum 6 decimal places allowed',
  }));
  vi.spyOn(hooks, 'useSwapExecution').mockImplementationOnce(() => ({
    ...useSwapExecution(),
    state: { stage: hooks.SwapStage.ERROR, error: 'User rejected the request', isLoading: false },
  }));

  const html = renderToStaticMarkup(<SwapPanel />);
  expect(html).toContain('User rejected the request');
  expect(html).toContain('Maximum 6 decimal places allowed');
});

it('names both slippage controls and exposes the selected preset', async ({ onTestFinished }) => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  configureRouter({ routerApiUrl: '', useFixtures: true });
  const pending = getQuote(getToken('usdc')!, getToken('shell')!, '10', 42161);
  await vi.runAllTimersAsync();
  const quote = await pending;
  const useSwapState = hooks.useSwapState;
  vi.spyOn(hooks, 'useSwapState').mockImplementationOnce(() => ({ ...useSwapState(), quote }));

  const html = renderToStaticMarkup(<SwapPanel />);
  const label = html.match(/<label[^>]*>Slippage tolerance<span[^>]*> \(percent\)<\/span><\/label>/)?.[0];
  expect(label).toBeDefined();
  const labelId = label?.match(/ id="([^"]+)"/)?.[1];
  const inputId = label?.match(/ for="([^"]+)"/)?.[1];
  expect(html.match(/<input[^>]*type="range"[^>]*>/)?.[0]).toContain(`aria-labelledby="${labelId}"`);
  expect(html.match(/<div[^>]*role="group"[^>]*>/)?.[0]).toContain(`aria-labelledby="${labelId}"`);
  const numbers = html.match(/<input[^>]*type="number"[^>]*>/g) ?? [];
  expect(numbers.some(tag => tag.includes(`id="${inputId}"`))).toBe(true);

  const presets = [...html.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>([\d.]+%)<\/button>/g)];
  expect(presets.map(([, pressed, value]) => [value, pressed])).toEqual([
    ['0.1%', 'false'], ['0.5%', 'true'], ['1%', 'false'],
  ]);
});
