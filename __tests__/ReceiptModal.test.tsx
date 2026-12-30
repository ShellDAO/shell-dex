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

it('names the receipt dialog with its focusable heading', () => {
  const html = renderToStaticMarkup(
    <ReceiptModal isOpen receipt={receipt} onClose={() => {}} />
  );

  const titleId = html.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)?.[1];
  expect(titleId).toBeTruthy();
  const heading = html.match(/<h2[^>]*>✓ Completed<\/h2>/)?.[0];
  expect(heading).toContain(`id="${titleId}"`);
  expect(heading).toContain('tabindex="-1"');
});

describe('receipt block details', () => {
  it('labels block zero and formats a zero timestamp', () => {
    const html = renderToStaticMarkup(
      <ReceiptModal isOpen receipt={{ ...receipt, blockNumber: 0, blockTime: 0 }} onClose={() => {}} />
    );

    expect(html).toContain('Block:');
    expect(html).toContain('# 0');
    expect(html).toContain('Time:');
    expect(html).toContain(new Date(0).toLocaleString());
  });

  it('omits block details when the fields are absent', () => {
    const html = renderToStaticMarkup(
      <ReceiptModal isOpen receipt={receipt} onClose={() => {}} />
    );

    expect(html).not.toContain('Block:');
    expect(html).not.toContain('Time:');
  });
});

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
