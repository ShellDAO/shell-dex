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
  return useMemo(
    () => (owner ? getRecentTransactionActivities(chainId, owner, activities) : []),
    [activities, chainId, owner]
  );
}
