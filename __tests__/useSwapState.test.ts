import { afterEach, expect, it, vi } from 'vitest';
import * as wagmi from 'wagmi';
import { chainIds } from '@/config/chains';
import { getToken } from '@/config/tokens';
import { useSwapState } from '@/hooks/useSwapState';
import { configureRouter, getQuote } from '@/lib/swapRouter';

// Retain state across calls to the hook without mounting a wallet provider.
const state: unknown[] = [];
const effects = new Map<number, { deps: unknown[]; cleanup?: () => void }>();
let cursor = 0;
vi.mock('react', () => ({
  useCallback: (callback: unknown) => callback,
  useEffect: (setup: () => (() => void) | undefined, deps: unknown[]) => {
    const index = cursor++;
    const previous = effects.get(index);
    if (previous && deps.every((dep, i) => Object.is(dep, previous.deps[i]))) return;
    previous?.cleanup?.();
    effects.set(index, { deps, cleanup: setup() });
  },
  useRef: (current: unknown) => {
    const index = cursor++;
    if (index === state.length) state.push({ current });
    return state[index];
  },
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
  for (const effect of effects.values()) effect.cleanup?.();
  effects.clear();
  state.length = 0;
  vi.restoreAllMocks();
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

it.each(['exactIn', 'exactOut'] as const)('keeps the %s amount when changing the other token', async tradeType => {
  configureRouter({ routerApiUrl: '', useFixtures: true });
  renderSwap().setInputToken(getToken('usdc')!);
  renderSwap().setOutputToken(getToken('usdt')!);
  if (tradeType === 'exactIn') renderSwap().setInputAmount('10');
  else renderSwap().setOutputAmount('10');
  await renderSwap().refreshQuote();
  const quoted = renderSwap();
  expect(quoted.quote?.tradeType).toBe(tradeType);

  if (tradeType === 'exactIn') quoted.setOutputToken(getToken('dai')!);
  else quoted.setInputToken(getToken('dai')!);
  const changed = renderSwap();
  expect(changed.quote).toBeNull();
  expect([changed.inputAmount, changed.outputAmount]).toEqual(
    tradeType === 'exactIn' ? [quoted.inputAmount, ''] : ['', quoted.outputAmount]
  );

  await changed.refreshQuote();
  expect(renderSwap().quote?.tradeType).toBe(tradeType);
});

it.each([
  ['exactIn', '1e-7'],
  ['exactOut', '1E2'],
  ['exactIn', '1.2.3'],
  ['exactOut', '10USDT'],
  ['exactIn', 'Infinity'],
] as const)('rejects invalid %s amount %s before quoting', async (tradeType, amount) => {
  configureRouter({ routerApiUrl: '', useFixtures: true });
  renderSwap().setInputToken(getToken('usdc')!);
  renderSwap().setOutputToken(getToken('usdt')!);
  if (tradeType === 'exactIn') renderSwap().setInputAmount(amount);
  else renderSwap().setOutputAmount(amount);

  await renderSwap().refreshQuote();
  const result = renderSwap();
  expect(result.quoteError).toBe('Invalid amount entered');
  expect(result.quote).toBeNull();
});

it.each(['0.000001', '.5', '1.'])('accepts decimal input %s', async amount => {
  configureRouter({ routerApiUrl: '', useFixtures: true });
  renderSwap().setInputToken(getToken('usdc')!);
  renderSwap().setOutputToken(getToken('usdt')!);
  renderSwap().setInputAmount(amount);

  await renderSwap().refreshQuote();
  expect(renderSwap().quote?.inputAmount).toBe(amount);
});

it.each(['amount', 'token'])('clears the previous precision error when the %s changes', async field => {
  renderSwap().setInputToken(getToken('usdc')!);
  renderSwap().setOutputToken(getToken('usdt')!);
  renderSwap().setInputAmount('1.0000001');
  await renderSwap().refreshQuote();
  const failed = renderSwap();
  expect(failed.quoteError).toBe('Maximum 6 decimal places allowed');

  if (field === 'amount') failed.setInputAmount('');
  else failed.setInputToken(getToken('dai')!);

  const changed = renderSwap();
  expect(changed.quoteError).toBeNull();
  expect(changed.lastError).toBe(failed.quoteError);
});

async function getFixtureQuote(tradeType: 'exactIn' | 'exactOut' = 'exactIn') {
  vi.useFakeTimers();
  configureRouter({ routerApiUrl: '', useFixtures: true });
  const pending = getQuote(getToken('usdc')!, getToken('usdt')!, '10', 42161, { tradeType });
  await vi.runAllTimersAsync();
  return pending;
}

it('skips a quote request if the input changes while the router loads', async () => {
  const quote = await getFixtureQuote();
  const router = await import('@/lib/swapRouter');
  const request = vi.spyOn(router, 'getQuote').mockResolvedValue(quote);
  renderSwap().setInputToken(getToken('usdc')!);
  renderSwap().setOutputToken(getToken('usdt')!);
  renderSwap().setInputAmount('5');

  const pending = renderSwap().refreshQuote();
  renderSwap().setInputAmount('10');
  await pending;
  expect(request).not.toHaveBeenCalled();
  expect(renderSwap().isLoadingQuote).toBe(false);

  await renderSwap().refreshQuote();
  expect(request).toHaveBeenCalledOnce();
  expect(request.mock.calls[0][2]).toBe('10');
  expect(renderSwap().quote).toBe(quote);
});

it.each(['success', 'failure'])('ignores a late quote %s after editing the input', async outcome => {
  const quote = await getFixtureQuote();
  renderSwap().setInputToken(getToken('usdc')!);
  renderSwap().setOutputToken(getToken('usdt')!);
  renderSwap().setInputAmount('10');

  const router = await import('@/lib/swapRouter');
  const request = vi.spyOn(router, 'getQuote').mockImplementationOnce(async () => {
    // Edit the form after the request starts but before it settles.
    renderSwap().setInputAmount('20');
    if (outcome === 'failure') throw new Error('Failed to fetch');
    return quote;
  });
  await renderSwap().refreshQuote();

  expect(request).toHaveBeenCalledOnce();
  const updated = renderSwap();
  expect(updated.inputAmount).toBe('20');
  expect(updated.outputAmount).toBe('');
  expect(updated.quote).toBeNull();
  expect(updated.quoteError).toBeNull();
  expect(updated.lastError).toBeNull();
  expect(updated.isLoadingQuote).toBe(false);
});

it.each(['success', 'failure'])('ignores a late quote %s from the previous chain', async outcome => {
  const quote = await getFixtureQuote();
  const chain = vi.spyOn(wagmi, 'useChainId');
  renderSwap().setInputToken(getToken('usdc')!);
  renderSwap().setOutputToken(getToken('usdt')!);
  renderSwap().setInputAmount('10');

  const router = await import('@/lib/swapRouter');
  const request = vi.spyOn(router, 'getQuote').mockImplementationOnce(async () => {
    chain.mockReturnValue(chainIds.shellTestnet);
    renderSwap();
    if (outcome === 'failure') throw new Error('Failed to fetch');
    return quote;
  });
  await renderSwap().refreshQuote();

  expect(request).toHaveBeenCalledOnce();
  expect(request.mock.calls[0][3]).toBe(chainIds.arbitrumOne);
  const updated = renderSwap();
  expect([updated.inputAmount, updated.outputAmount]).toEqual(['', '']);
  expect(updated.quote).toBeNull();
  expect(updated.availableRoutes).toEqual([]);
  expect(updated.quoteError).toBeNull();
  expect(updated.lastError).toBeNull();
  expect(updated.isLoadingQuote).toBe(false);
});

it.each(['success', 'failure'])('keeps the newer quote after a late refresh %s for the same amount', async outcome => {
  const older = await getFixtureQuote();
  const router = await import('@/lib/swapRouter');
  const newer = router.selectRouteQuote(older, older.routes[1].id);
  renderSwap().setInputToken(getToken('usdc')!);
  renderSwap().setOutputToken(getToken('usdt')!);
  renderSwap().setInputAmount('10');

  const request = vi.spyOn(router, 'getQuote')
    .mockImplementationOnce(async () => {
      // A scheduled refresh can finish while the manual refresh is still in flight.
      await renderSwap().refreshQuote();
      if (outcome === 'failure') throw new Error('Failed to fetch');
      return older;
    })
    .mockResolvedValueOnce(newer);
  await renderSwap().refreshQuote();

  expect(request.mock.calls.map(call => call[2])).toEqual(['10', '10']);
  const result = renderSwap();
  expect(result.quote).toBe(newer);
  expect(result.selectedRouteId).toBe(newer.selectedRouteId);
  expect(result.outputAmount).toBe(newer.outputAmount);
  expect(result.quoteError).toBeNull();
  expect(result.lastError).toBeNull();
  expect(result.isLoadingQuote).toBe(false);
});

it.each(['exactIn', 'exactOut'] as const)('discards a failed %s refresh but keeps the entered amount for retry', async tradeType => {
  const quote = await getFixtureQuote(tradeType);
  const amount = tradeType === 'exactIn' ? quote.inputAmount : quote.outputAmount;
  renderSwap().setInputToken(getToken('usdc')!);
  renderSwap().setOutputToken(getToken('usdt')!);
  renderSwap().setQuote(quote);
  const router = await import('@/lib/swapRouter');
  const request = vi.spyOn(router, 'getQuote')
    .mockRejectedValueOnce(new Error('Failed to fetch'))
    .mockResolvedValueOnce(quote);

  await renderSwap().refreshQuote();
  const failed = renderSwap();
  expect(failed.quoteError).toContain('Network connection failed');
  expect(failed.isLoadingQuote).toBe(false);
  expect(failed.quote).toBeNull();
  expect(failed.selectedRoute).toBeNull();
  expect(failed.availableRoutes).toEqual([]);
  expect(failed.quoteExpiresAt).toBe(0);
  expect([failed.inputAmount, failed.outputAmount]).toEqual(
    tradeType === 'exactIn' ? [amount, ''] : ['', amount]
  );

  await failed.refreshQuote();
  expect(request.mock.calls[1][2]).toBe(amount);
  expect(request.mock.calls[1][4]?.tradeType).toBe(tradeType);
  expect(renderSwap().quote).toBe(quote);
  expect(renderSwap().quoteError).toBeNull();
});

it('does not renew an expired quote when selecting a different route', async () => {
  const quote = await getFixtureQuote();
  const expireTime = Date.now() + 1000;
  renderSwap().setQuote({ ...quote, expireTime });
  expect(renderSwap().quoteExpired).toBe(false);

  vi.advanceTimersByTime(1000);
  await renderSwap().selectRoute(quote.routes[1].id);
  expect(renderSwap().quote?.expireTime).toBe(expireTime);
  expect(renderSwap().quoteExpired).toBe(true);
});

it('expires at the earlier deadline and cancels the timer when the input changes', async () => {
  const quote = await getFixtureQuote();
  renderSwap().setQuote({ ...quote, expireTime: Date.now() + 1000 });
  expect(renderSwap().quoteExpired).toBe(false);
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(1000);
  expect(renderSwap().quoteExpired).toBe(true);

  renderSwap().setQuote({ ...quote, expireTime: Date.now() + 60000 });
  expect(renderSwap().quoteExpired).toBe(false);
  vi.advanceTimersByTime(30000);
  expect(renderSwap().quoteExpired).toBe(true);

  renderSwap().setQuote({ ...quote, expireTime: Date.now() + 5000 });
  renderSwap().setInputAmount('');
  expect(renderSwap().quoteExpired).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
