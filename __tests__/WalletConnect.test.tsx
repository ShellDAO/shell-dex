import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { WalletConnect } from '@/components/WalletConnect';

const connectError = vi.fn<() => Error | null>(() => null);

vi.mock('@/hooks/useMounted', () => ({ useMounted: () => true }));
vi.mock('wagmi', () => ({
  useAccount: () => ({ isConnected: false, isConnecting: false }),
  useConnect: () => ({ connectors: [], error: connectError() }),
  useDisconnect: () => ({}),
}));

it('does not show an error before a connection attempt', () => {
  const html = renderToStaticMarkup(<WalletConnect />);
  expect(html).toContain('aria-expanded="false"');
  expect(html).not.toContain('role="alert"');
});

it.each([
  ['ProviderNotFoundError', 'No browser wallet detected'],
  ['UserRejectedRequestError', 'Wallet connection declined'],
  ['Error', 'Could not connect to the wallet'],
])('explains %s without exposing provider details', (name, message) => {
  connectError.mockReturnValueOnce(Object.assign(new Error('Private provider details'), { name }));
  const html = renderToStaticMarkup(<WalletConnect />);
  expect(html).toContain('role="alert"');
  expect(html).toContain(message);
  expect(html).not.toContain('Private provider details');
  expect(html).toContain('Connect Wallet');
});
