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

    // Reverted swaps can still have quoted amounts in the cached activity.
    return getRecentTransactionActivities(chainId, owner, activities).map((activity) =>
      activity.kind === 'swap' && activity.status === 'failed'
        ? { ...activity, tokenChanges: [] }
        : activity
    );
  }, [activities, chainId, owner]);
}
