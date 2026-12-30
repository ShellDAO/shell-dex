/**
 * Wallet connection status and control component for shell-dex M1.
 * 
 * Displays:
 * - Connected account address (or connect button if disconnected)
 * - Connection status
 * - Disconnect option
 */

'use client';

import React from 'react';
import { useAccount, useConnect, useDisconnect } from 'wagmi';
import { useHeaderDropdown } from '@/hooks/useHeaderDropdown';
import { useMounted } from '@/hooks/useMounted';

function connectionErrorMessage(error: Error) {
  switch (error.name) {
    case 'ProviderNotFoundError':
      return 'No browser wallet detected. Enable your wallet extension and try again.';
    case 'UserRejectedRequestError':
      return 'Wallet connection declined.';
    default:
      return 'Could not connect to the wallet. Check your wallet and try again.';
  }
}

export function WalletConnect() {
  const mounted = useMounted();
  const { address, isConnected, isConnecting } = useAccount();
  const { connectors, connect, error, reset } = useConnect();
  const { disconnect } = useDisconnect();
  const { open: showConnectors, setOpen: setShowConnectors, containerRef, triggerRef } = useHeaderDropdown();

  const formatAddress = (addr: string | undefined) => {
    if (!addr) return '';
    // Show first 10 + last 8 chars for 32-byte (66-char) Shell addresses
    return `${addr.slice(0, 10)}...${addr.slice(-8)}`;
  };

  if (!mounted) {
    return (
      <div className="relative">
        <button
          disabled={false}
          className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-sm font-medium text-blue-700 transition hover:bg-blue-100"
        >
          Connect Wallet
        </button>
      </div>
    );
  }

  if (isConnected && address) {
    return (
      <div className="flex items-center gap-2">
        <div className="min-w-0 break-all rounded-xl border border-green-200 bg-green-50 px-2 py-2 text-xs font-medium text-green-700 sm:px-3 sm:text-sm">
          {formatAddress(address)}
        </div>
        <button
          onClick={() => disconnect()}
          className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition hover:bg-gray-100"
        >
          Disconnect
        </button>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        aria-expanded={showConnectors}
        onClick={() => setShowConnectors(!showConnectors)}
        disabled={isConnecting}
        className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-sm font-medium text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isConnecting ? 'Connecting...' : 'Connect Wallet'}
      </button>

      {error && !isConnecting && !showConnectors && (
        <div className="absolute right-0 top-full z-10 mt-2 flex w-64 items-start gap-2 rounded-xl border border-red-200 bg-white p-3 text-sm text-red-800 shadow-xl">
          <p role="alert">{connectionErrorMessage(error)}</p>
          <button type="button" aria-label="Dismiss connection error" onClick={reset} className="ml-auto px-1">
            ×
          </button>
        </div>
      )}

      {showConnectors && (
        <div className="absolute top-full right-0 z-10 mt-2 w-48 rounded-2xl border border-gray-200 bg-white p-1 shadow-xl">
          {connectors.map(connector => (
            <button
              key={connector.uid}
              onClick={() => {
                connect({ connector });
                setShowConnectors(false);
              }}
              className="w-full rounded-xl px-3 py-2 text-left text-sm text-gray-900 transition hover:bg-gray-100"
            >
              {connector.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
