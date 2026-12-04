import { useEffect, useState } from "react";

/** Refresh the resend label while counting down, then wake once when the code expires. */
export function useEmailClock(retryUntil: number, expiresAt: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: number;
    function tick() {
      const time = Date.now();
      setNow(time);
      const delay =
        retryUntil > time ? Math.min(250, retryUntil - time) : expiresAt - time;
      if (delay > 0)
        timer = window.setTimeout(tick, Math.min(delay, 2_147_483_647));
    }
    timer = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timer);
  }, [retryUntil, expiresAt]);
  return now;
}
