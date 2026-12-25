import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReceiptModal, type TransactionReceiptData } from '@/components/ReceiptModal';

const receipt: TransactionReceiptData = {
  chainId: 42161,
  transactionHash: '0x1234567890abcdef',
  status: 'success',
  title: 'Completed',
  items: [],
};

describe('receipt explorer links', () => {
  it('shows a simulated hash as text without a navigable link', () => {
    const html = renderToStaticMarkup(
      <ReceiptModal isOpen receipt={{ ...receipt, isSimulated: true }} onClose={() => {}} />
    );

    expect(html).toContain('0x1234...cdef (simulated)');
    expect(html).not.toContain('href=');
  });

  it('links both the hash and the explorer action for a real receipt', () => {
    const html = renderToStaticMarkup(
      <ReceiptModal isOpen receipt={receipt} onClose={() => {}} />
    );

    const link = `href="https://arbiscan.io/tx/${receipt.transactionHash}"`;
    expect(html.match(/href="[^"]+"/g)).toEqual([link, link]);
    expect(html).toContain('View on Explorer');
  });
});
