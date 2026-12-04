'use client';
import { useEffect, useState } from 'react';
/** Keep expiry labels current while leaving render deterministic. */
export function useAdminNow(deadlines?: readonly (number | undefined | null)[], dataLoadedAt = 0) {
  const [clockTime, setNow] = useState(() => Date.now());
  const now = Math.max(clockTime, dataLoadedAt);
  const due = deadlines?.reduce<number>(
    (nearest, value) => (value && value > now ? Math.min(nearest, value) : nearest),
    Infinity
  );
  useEffect(() => {
    if (due === undefined || !Number.isFinite(due)) return;
    let timer: ReturnType<typeof setTimeout>;
    function scheduleDeadline(deadline: number) {
      timer = setTimeout(
        () => {
          const sampledAt = Date.now();
          if (sampledAt < deadline) scheduleDeadline(deadline);
          else setNow(sampledAt);
        },
        Math.max(1, Math.min(deadline - Date.now() + 1, 2147483647))
      );
    }
    scheduleDeadline(due);
    return () => clearTimeout(timer);
  }, [due]);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 30000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return now;
}
