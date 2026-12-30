import type { TransactionReceiptData } from '@/components/ReceiptModal';
import { chainIds, type SupportedChainId } from '@/config/chains';
import { formatTokenAmount } from '@/lib/formatTokenAmount';
import type { LiquidityActivity } from '@/lib/liquidityRead';
import type { Token } from '@/config/tokens';

export type TransactionActivityKind = 'swap' | 'bridge' | 'add-liquidity' | 'remove-liquidity';
export type TransactionActivityStatus = 'success' | 'failed';
export type TransactionActivityTokenDirection = 'in' | 'out';

export interface TransactionActivityTokenChange {
  symbol: string;
  amount: string;
  direction: TransactionActivityTokenDirection;
}

export interface TransactionActivityRecord {
  id: string;
  kind: TransactionActivityKind;
  status: TransactionActivityStatus;
  chainId: SupportedChainId;
  owner: string;
  txHash: string;
  title: string;
  summary: string;
  timestamp: number;
  valueUsd?: number;
  receipt?: TransactionReceiptData;
  tokenChanges: TransactionActivityTokenChange[];
}

const MAX_TRANSACTION_ACTIVITY_ITEMS = 40;
const TRANSACTION_ACTIVITY_STORAGE_KEY = 'shell-dex:transaction-activity:v1';

const transactionActivityListeners = new Set<() => void>();
let activityStore: TransactionActivityRecord[] = [];
let didHydrateStore = false;
let lastStoredActivity: string | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasActivityMetadata(value: unknown): value is Record<string, unknown> {
  return isRecord(value) &&
    Object.values(chainIds).some(id => id === value.chainId) &&
    (value.status === 'success' || value.status === 'failed') &&
    typeof value.title === 'string';
}

function isCachedReceipt(receipt: unknown): receipt is TransactionReceiptData {
  if (!hasActivityMetadata(receipt)) return false;

  const { fee, items, blockNumber, blockTime, confirmations } = receipt;
  if (fee !== undefined && (
    !isRecord(fee) || typeof fee.amount !== 'string' || typeof fee.currency !== 'string'
  )) return false;

  return typeof receipt.transactionHash === 'string' &&
    (receipt.summary === undefined || typeof receipt.summary === 'string') &&
    (receipt.isSimulated === undefined || typeof receipt.isSimulated === 'boolean') &&
    [blockNumber, blockTime, confirmations].every(value => value === undefined || Number.isFinite(value)) &&
    Array.isArray(items) && items.every(item =>
      isRecord(item) &&
      typeof item.label === 'string' &&
      typeof item.value === 'string' &&
      (item.tone === undefined || item.tone === 'default' || item.tone === 'success' || item.tone === 'danger')
    );
}

function isCachedActivity(row: unknown): row is TransactionActivityRecord {
  if (!hasActivityMetadata(row)) return false;

  const { kind, tokenChanges } = row;
  return typeof row.id === 'string' &&
    typeof row.owner === 'string' &&
    typeof row.txHash === 'string' &&
    typeof row.summary === 'string' &&
    (kind === 'swap' || kind === 'bridge' || kind === 'add-liquidity' || kind === 'remove-liquidity') &&
    Number.isFinite(row.timestamp) &&
    (row.valueUsd === undefined || Number.isFinite(row.valueUsd)) &&
    (row.receipt === undefined || isCachedReceipt(row.receipt)) &&
    Array.isArray(tokenChanges) && tokenChanges.every(change =>
      isRecord(change) &&
      typeof change.amount === 'string' &&
      typeof change.symbol === 'string' &&
      (change.direction === 'in' || change.direction === 'out')
    );
}

function isSameActivity(a: TransactionActivityRecord, b: TransactionActivityRecord): boolean {
  if (a.chainId !== b.chainId) return false;
  return a.id === b.id || (
    a.kind === b.kind &&
    a.owner.toLowerCase() === b.owner.toLowerCase() &&
    a.txHash.toLowerCase() === b.txHash.toLowerCase()
  );
}

function hydrateActivityStore({ refresh = false } = {}) {
  if ((didHydrateStore && !refresh) || typeof window === 'undefined') {
    return;
  }

  didHydrateStore = true;

  try {
    const serialized = window.localStorage.getItem(TRANSACTION_ACTIVITY_STORAGE_KEY);
    // Keep in-memory records after a failed write if storage is unchanged.
    if (serialized === lastStoredActivity) return;
    if (serialized === null) {
      activityStore = [];
      lastStoredActivity = null;
      return;
    }

    const parsed: unknown = JSON.parse(serialized);
    if (Array.isArray(parsed)) {
      // Records are saved newest first. Older caches may contain mixed-case duplicates.
      const restored: TransactionActivityRecord[] = [];
      for (const row of parsed) {
        if (!isCachedActivity(row) || restored.some(existing => isSameActivity(existing, row))) continue;
        restored.push(row);
        if (restored.length === MAX_TRANSACTION_ACTIVITY_ITEMS) break;
      }
      activityStore = restored;
      lastStoredActivity = serialized;
    }
  } catch (error) {
    console.error('Failed to hydrate transaction activity store:', error);
  }
}

function persistActivityStore() {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    const serialized = JSON.stringify(activityStore);
    window.localStorage.setItem(TRANSACTION_ACTIVITY_STORAGE_KEY, serialized);
    lastStoredActivity = serialized;
  } catch (error) {
    console.error('Failed to persist transaction activity store:', error);
  }
}

function notifyTransactionActivityListeners() {
  transactionActivityListeners.forEach((listener) => listener());
}

export function subscribeTransactionActivity(listener: () => void): () => void {
  hydrateActivityStore();
  transactionActivityListeners.add(listener);

  return () => {
    transactionActivityListeners.delete(listener);
  };
}

export function getTransactionActivitySnapshot(): readonly TransactionActivityRecord[] {
  hydrateActivityStore();
  return activityStore;
}

export function getRecentTransactionActivities(
  chainId?: SupportedChainId,
  owner?: string,
  activities = getTransactionActivitySnapshot()
): TransactionActivityRecord[] {
  return activities.filter((activity) => {
    const matchesChain = !chainId || activity.chainId === chainId;
    const matchesOwner = !owner || activity.owner.toLowerCase() === owner.toLowerCase();
    return matchesChain && matchesOwner;
  });
}

export function recordTransactionActivity(activity: TransactionActivityRecord) {
  // Another tab may have updated or cleared history since the first snapshot.
  hydrateActivityStore({ refresh: true });

  activityStore = [
    activity,
    ...activityStore.filter(existing => !isSameActivity(existing, activity)),
  ].slice(0, MAX_TRANSACTION_ACTIVITY_ITEMS);

  persistActivityStore();
  notifyTransactionActivityListeners();
}

export function buildLiquidityTransactionActivity(
  activity: LiquidityActivity,
  receipt?: TransactionReceiptData
): TransactionActivityRecord {
  const isAdd = activity.mode === 'add';

  return {
    id: activity.id,
    kind: isAdd ? 'add-liquidity' : 'remove-liquidity',
    status: 'success',
    chainId: activity.chainId,
    owner: activity.owner,
    txHash: activity.txHash,
    title: isAdd ? 'Added liquidity' : 'Removed liquidity',
    summary: `${activity.pairLabel} • ${activity.sharePercentDelta.toFixed(3)}% share delta`,
    timestamp: activity.timestamp,
    valueUsd: activity.valueUsdDelta,
    receipt,
    tokenChanges: [
      {
        symbol: activity.token0.symbol,
        amount: formatTokenAmount(activity.token0Amount, 4),
        direction: isAdd ? 'out' : 'in',
      },
      {
        symbol: activity.token1.symbol,
        amount: formatTokenAmount(activity.token1Amount, 4),
        direction: isAdd ? 'out' : 'in',
      },
    ],
  };
}

function activityTimestamp(blockTime?: number): number {
  return typeof blockTime === 'number' && Number.isFinite(blockTime) ? blockTime * 1000 : Date.now();
}

export function buildSwapTransactionActivity({
  chainId,
  owner,
  receipt,
  inputToken,
  outputToken,
  inputAmount,
  outputAmount,
}: {
  chainId: SupportedChainId;
  owner: string;
  receipt: TransactionReceiptData;
  inputToken: Token;
  outputToken: Token;
  inputAmount: string;
  outputAmount: string;
}): TransactionActivityRecord {
  return {
    id: `${owner.toLowerCase()}-${receipt.transactionHash}`,
    kind: 'swap',
    status: receipt.status,
    chainId,
    owner,
    txHash: receipt.transactionHash,
    title: receipt.status === 'success' ? 'Swap executed' : 'Swap failed',
    summary: `${inputToken.symbol} → ${outputToken.symbol}`,
    timestamp: activityTimestamp(receipt.blockTime),
    receipt,
    tokenChanges: receipt.status === 'failed' ? [] : [
      {
        symbol: inputToken.symbol,
        amount: inputAmount,
        direction: 'out',
      },
      {
        symbol: outputToken.symbol,
        amount: outputAmount,
        direction: 'in',
      },
    ],
  };
}

export function buildBridgeTransactionActivity({
  chainId,
  owner,
  receipt,
  sourceChainName,
  destinationChainName,
  token,
  inputAmount,
  outputAmount,
}: {
  chainId: SupportedChainId;
  owner: string;
  receipt: TransactionReceiptData;
  sourceChainName: string;
  destinationChainName: string;
  token: Token;
  inputAmount: string;
  outputAmount: string;
}): TransactionActivityRecord {
  return {
    id: `${owner.toLowerCase()}-${receipt.transactionHash}-bridge`,
    kind: 'bridge',
    status: receipt.status,
    chainId,
    owner,
    txHash: receipt.transactionHash,
    title: receipt.status === 'success' ? 'Bridge delivered' : 'Bridge failed',
    summary: `${sourceChainName} → ${destinationChainName}`,
    timestamp: activityTimestamp(receipt.blockTime),
    receipt,
    tokenChanges: [
      {
        symbol: token.symbol,
        amount: inputAmount,
        direction: 'out',
      },
      {
        symbol: token.symbol,
        amount: outputAmount,
        direction: 'in',
      },
    ],
  };
}
