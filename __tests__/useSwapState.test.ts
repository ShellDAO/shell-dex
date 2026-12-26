import { afterEach, expect, it, vi } from 'vitest';
import { getToken } from '@/config/tokens';
import { useSwapState } from '@/hooks/useSwapState';
import { configureRouter, getQuote } from '@/lib/swapRouter';

// Retain state across calls to the hook without mounting a wallet provider.
const state: unknown[] = [];
let cursor = 0;
vi.mock('react', () => ({
  useCallback: (callback: unknown) => callback,
  useEffect: () => {},
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => {
    const index = cursor++;
    if (index === state.length) state.push(initial);
    return [state[index], (value: unknown) => { state[index] = value; }];
  },
}));
vi.mock('wagmi', () => ({ useChainId: () => 42161 }));

function renderSwap() {
  cursor = 0;
  return useSwapState();
}

afterEach(() => {
  state.length = 0;
  vi.useRealTimers();
});

it.each(['exactIn', 'exactOut'] as const)('keeps %s amounts in sync when selecting another route', async tradeType => {
  vi.useFakeTimers();
  configureRouter({ routerApiUrl: '', useFixtures: true });
  const pending = getQuote(getToken('usdc')!, getToken('usdt')!, '10', 42161, { tradeType });
  await vi.runAllTimersAsync();
  const quote = await pending;
  renderSwap().setQuote(quote);
  const before = renderSwap();
  const alternative = quote.routes[1];
  expect([alternative.inputAmount, alternative.expectedOutput]).not.toEqual([before.inputAmount, before.outputAmount]);

  vi.advanceTimersByTime(1000);
  await before.selectRoute(alternative.id);
  const after = renderSwap();
  expect(after.selectedRouteId).toBe(alternative.id);
  expect(after.inputAmount).toBe(alternative.inputAmount);
  expect(after.outputAmount).toBe(alternative.expectedOutput);
  expect(after.quoteTimestamp).toBe(before.quoteTimestamp);
});
