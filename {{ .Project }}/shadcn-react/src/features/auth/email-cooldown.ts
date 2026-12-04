/** Convert Auth's clock to a deadline on the browser clock. */
export function emailRetryDeadline(
  status: { retry_at?: number; server_time?: number },
  now = Date.now()
) {
  if (!Number.isFinite(status.retry_at) || !Number.isFinite(status.server_time)) return undefined;
  return now + Math.max(0, status.retry_at! - status.server_time!);
}
