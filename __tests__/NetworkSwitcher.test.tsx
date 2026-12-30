import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { NetworkSwitcher } from '@/components/NetworkSwitcher';

const switchError = vi.fn<() => Error | null>(() => null);

vi.mock('@/hooks/useMounted', () => ({ useMounted: () => true }));
vi.mock('wagmi', () => ({
  useChainId: () => 42161,
  useSwitchChain: () => ({ error: switchError(), isPending: false }),
}));

it('shows the current network without an alert before switching', () => {
  const html = renderToStaticMarkup(<NetworkSwitcher />);
  expect(html).toContain('Arbitrum One');
  expect(html).toContain('aria-expanded="false"');
  expect(html).not.toContain('role="alert"');
});

it.each([
  ['UserRejectedRequestError', 'Network switch declined'],
  ['Error', 'Could not switch networks'],
])('explains %s without exposing wallet details', (name, message) => {
  switchError.mockReturnValueOnce(Object.assign(new Error('Private wallet details'), { name }));
  const html = renderToStaticMarkup(<NetworkSwitcher />);
  expect(html).toContain('role="alert"');
  expect(html).toContain(message);
  expect(html).toContain('aria-label="Dismiss network switch error"');
  expect(html).not.toContain('Private wallet details');
  expect(html).toContain('Arbitrum One');
});
