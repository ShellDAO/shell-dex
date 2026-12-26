'use client';

import { useMemo, useSyncExternalStore } from 'react';
import type { SupportedChainId } from '@/config/chains';
import {
  getRecentTransactionActivities,
  getTransactionActivitySnapshot,
  subscribeTransactionActivity,
  type TransactionActivityRecord,
} from '@/lib/activityHistory';

const emptyActivities: readonly TransactionActivityRecord[] = [];

export function useTransactionActivityFeed(
  chainId?: SupportedChainId,
  owner?: string
): TransactionActivityRecord[] {
  const activities = useSyncExternalStore(
    subscribeTransactionActivity,
    getTransactionActivitySnapshot,
    () => emptyActivities
  );
  return useMemo(() => {
    if (!owner) return [];

    return getRecentTransactionActivities(chainId, owner, activities).map((activity) => {
      // Reverted swaps can still have quoted amounts in the cached activity.
      const entry = activity.kind === 'swap' && activity.status === 'failed'
        ? { ...activity, tokenChanges: [] }
        : activity;

      const { receipt } = entry;
      if (receipt && (
        receipt.chainId !== entry.chainId ||
        receipt.transactionHash.toLowerCase() !== entry.txHash.toLowerCase() ||
        receipt.status !== entry.status
      )) {
        return { ...entry, receipt: undefined };
      }
      return entry;
    });
  }, [activities, chainId, owner]);
}
