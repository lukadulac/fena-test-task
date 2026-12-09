export const REFUND_FAST_POLL_MS = 2_000;
export const REFUND_SLOW_POLL_MS = 10_000;
export const REFUND_TAKING_LONG_AFTER_MS = 60_000;

export function refundWaitedMs(refundRequestedAt: string | null, serverTime: string): number {
  if (!refundRequestedAt) return 0;
  return Math.max(0, Date.parse(serverTime) - Date.parse(refundRequestedAt));
}

export function isRefundTakingLong(refundRequestedAt: string | null, serverTime: string): boolean {
  return refundWaitedMs(refundRequestedAt, serverTime) >= REFUND_TAKING_LONG_AFTER_MS;
}

export function refundPollInterval(refundRequestedAt: string | null, serverTime: string): number {
  return isRefundTakingLong(refundRequestedAt, serverTime) ? REFUND_SLOW_POLL_MS : REFUND_FAST_POLL_MS;
}
