import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { BridgePanel } from '@/components/BridgePanel';
import * as hooks from '@/hooks';
import type { TransactionActivityRecord } from '@/lib/activityHistory';

const connected = vi.fn(() => true);

vi.mock('wagmi', () => ({
  useAccount: () => connected() ? { isConnected: true, address: '0xabc' } : { isConnected: false },
  useChainId: () => 42161,
  useSwitchChain: () => ({ isPending: false }),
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
