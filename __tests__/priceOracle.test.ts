import { afterEach, expect, it, vi } from 'vitest';
import { getToken } from '@/config/tokens';
import { clearPriceCache, formatUSD, getPriceCacheStats, getTokenPrice, getTokenPrices } from '@/lib/priceOracle';

const eth = getToken('eth')!;
const usdc = getToken('usdc')!;

afterEach(() => {
  clearPriceCache();
  vi.unstubAllGlobals();
});

it('shares concurrent requests per token across overlapping batches', async () => {
  const fetchPrice = vi.fn(async () => Response.json({ ethereum: { usd: 2500 }, 'usd-coin': { usd: 1 } }));
  vi.stubGlobal('fetch', fetchPrice);

  const [wallet, pool] = await Promise.all([getTokenPrices([eth, usdc]), getTokenPrices([eth])]);

  expect(fetchPrice).toHaveBeenCalledTimes(2);
  expect(wallet.map(price => price.priceUSD)).toEqual([2500, 1]);
  expect(pool[0]).toEqual(wallet[0]);
  expect(await getTokenPrice(eth)).toEqual(wallet[0]);
  expect(fetchPrice).toHaveBeenCalledTimes(2);
});

function delayFirstPrice() {
  let finish!: (response: Response) => void;
  const first = new Promise<Response>(resolve => { finish = resolve; });
  const fetchPrice = vi.fn()
    .mockReturnValueOnce(first)
    .mockResolvedValueOnce(Response.json({ ethereum: { usd: 2600 } }));
  vi.stubGlobal('fetch', fetchPrice);
  return () => finish(Response.json({ ethereum: { usd: 2500 } }));
}

it('keeps a forced refresh when an older request finishes last', async () => {
  const finish = delayFirstPrice();
  const older = getTokenPrice(eth);
  expect((await getTokenPrice(eth, true)).priceUSD).toBe(2600);
  finish();
  expect((await older).priceUSD).toBe(2500);
  expect((await getTokenPrice(eth)).priceUSD).toBe(2600);
});

it('does not refill a cleared cache from an outstanding request', async () => {
  const finish = delayFirstPrice();
  const older = getTokenPrice(eth);
  clearPriceCache();
  finish();
  await older;
  expect(getPriceCacheStats().entries).toBe(0);
  expect((await getTokenPrice(eth)).priceUSD).toBe(2600);
});

it.each([
  [0, '$0.00'],
  [0.000001, '<$0.01'],
  [0.0099, '<$0.01'],
  [0.01, '$0.01'],
  [12.3456, '$12.35'],
  [1250, '$1.25K'],
  [2500000, '$2.50M'],
] as const)('formats %s USD as %s', (value, expected) => {
  expect(formatUSD(value)).toBe(expected);
});
