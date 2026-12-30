import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { BridgePanel } from '@/components/BridgePanel';
import * as hooks from '@/hooks';
import type { TransactionActivityRecord } from '@/lib/activityHistory';

const connected = vi.fn(() => true);
const activeChain = vi.fn(() => 42161);
const switchError = vi.fn<() => Error | null>(() => null);
const switchTarget = vi.fn(() => 42161);

vi.mock('wagmi', () => ({
  useAccount: () => connected() ? { isConnected: true, address: '0xabc' } : { isConnected: false },
  useChainId: () => activeChain(),
  useSwitchChain: () => ({
    isPending: false, error: switchError(), variables: { chainId: switchTarget() },
  }),
  useWalletClient: () => ({ data: undefined }),
}));

it.each([false, true])('explains the simulation before signing with connected=%s', isConnected => {
  connected.mockReturnValue(isConnected);
  const html = renderToStaticMarkup(<BridgePanel />);
  const noticeId = html.match(/<p id="([^"]+)"[^>]*>This simulation asks your wallet to sign messages/)?.[1];
  expect(noticeId).toBeTruthy();
  expect(html).toContain('No transactions are sent and no funds move.');
  expect(html).toContain(`aria-describedby="${noticeId}"`);
  expect(html).toContain(isConnected ? '>Simulate bridge</button>' : '>Connect wallet</button>');
});

it('marks only recent bridge results with a simulated receipt', () => {
  const activity: TransactionActivityRecord = {
    id: 'a', kind: 'bridge', title: 'Bridge delivered', summary: 'Arbitrum → Shell',
    chainId: 42161, owner: '0xabc', txHash: '0x1', status: 'success',
    timestamp: Date.now(), tokenChanges: [],
  };
  vi.spyOn(hooks, 'useBridgeActivityFeed').mockReturnValueOnce([
    { ...activity, receipt: {
      chainId: activity.chainId, transactionHash: activity.txHash, status: activity.status,
      title: activity.title, items: [], isSimulated: true,
    } },
    { ...activity, id: 'b', txHash: '0x2' },
  ]);
  const html = renderToStaticMarkup(<BridgePanel />);
  expect(html).toContain('>success (simulated)</span>');
  expect(html).toContain('>success</span>');
});

it.each([
  ['UserRejectedRequestError', 'Network switch declined.'],
  ['Error', 'Could not switch networks. Check your wallet and try again.'],
])('reports %s when switching to the bridge source fails', (name, message) => {
  activeChain.mockReturnValueOnce(1);
  switchError.mockReturnValueOnce(Object.assign(new Error('Private wallet details'), { name }));

  const html = renderToStaticMarkup(<BridgePanel />);
  expect(html).toContain('>Switch to Arbitrum One</button>');
  expect(html).toContain('role="alert"');
  expect(html).toContain(message);
  expect(html).toContain('aria-label="Dismiss network switch error"');
  expect(html).not.toContain('Private wallet details');
});

it.each([
  [42161, 42161],
  [1, 424242],
])('hides stale switch errors on chain %i for target %i', (active, target) => {
  activeChain.mockReturnValueOnce(active);
  switchTarget.mockReturnValueOnce(target);
  switchError.mockReturnValueOnce(new Error('Switch failed'));

  expect(renderToStaticMarkup(<BridgePanel />)).not.toContain('role="alert"');
});
