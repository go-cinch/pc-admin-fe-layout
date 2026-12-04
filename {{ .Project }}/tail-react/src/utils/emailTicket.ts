/** Convert Auth's two server timestamps into a local deadline. Zero means send now. */
export function emailRetryDeadline(
  serverTime: number,
  retryAt: number | undefined,
  now: number,
) {
  const remaining = (retryAt ?? 0) - serverTime;
  return remaining > 0 ? now + remaining : 0;
}
