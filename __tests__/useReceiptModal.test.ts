import { afterEach, expect, it, vi } from 'vitest';
import { useReceiptModal, type TransactionReceiptData } from '@/components/ReceiptModal';

const setReceipt = vi.hoisted(() => vi.fn());

// Track writes to the optional receipt independently of the visibility flag.
vi.mock('react', () => ({
  default: {
    useState: (initial: unknown) => [initial, initial === undefined ? setReceipt : vi.fn()],
    useCallback: (callback: unknown) => callback,
  },
}));

afterEach(() => {
  vi.useRealTimers();
});

it('keeps a newly opened receipt after the previous one closes', () => {
  vi.useFakeTimers();
  const modal = useReceiptModal();
  const first: TransactionReceiptData = {
    chainId: 42161, transactionHash: '0x1', status: 'success', title: 'First', items: [],
  };
  const second = { ...first, transactionHash: '0x2', title: 'Second' };

  modal.show(first);
  modal.close();
  modal.show(second);
  vi.runAllTimers();
  expect(setReceipt).toHaveBeenLastCalledWith(second);

  modal.close();
  expect(setReceipt).toHaveBeenLastCalledWith(undefined);
});
