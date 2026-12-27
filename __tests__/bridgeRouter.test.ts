import { describe, expect, it } from 'vitest';
import { chainIds } from '@/config/chains';
import { getToken } from '@/config/tokens';
import { getBridgeQuote } from '@/lib/bridgeRouter';

function quote(tokenId: string, amount: string) {
  return getBridgeQuote(getToken(tokenId)!, amount, chainIds.arbitrumOne, chainIds.shellTestnet);
}

describe('bridge quote precision', () => {
  it.each(['0.0000001', '1.0000009'])('rejects %s USDC instead of rounding it', async amount => {
    await expect(quote('usdc', amount)).rejects.toThrow('USDC supports up to 6 decimal places');
  });

  it.each([
    ['usdc', '0.000001', '0.000001'],
    ['usdc', '1.0000010', '1.000001'],
    ['eth', '1.000000000000000001', '1.000000000000000001'],
  ])('preserves representable %s amounts such as %s', async (token, amount, expected) => {
    expect((await quote(token, amount)).inputAmount).toBe(expected);
  });
});
