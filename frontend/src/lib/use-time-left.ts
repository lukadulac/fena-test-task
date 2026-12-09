import { useEffect, useState } from "react";
import { secondsLeft, type ServerClock } from "./time-left";

export function useTimeLeft(clock: ServerClock | null): number | null {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!clock) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [clock?.expiresAt, clock?.serverTime, clock?.receivedAt]);

  return clock ? secondsLeft(clock, now) : null;
}
