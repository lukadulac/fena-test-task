export type Urgency = "normal" | "warning" | "critical";

export interface ServerClock {
  expiresAt: string;
  serverTime: string;
  receivedAt: number;
}

export function secondsLeft({ expiresAt, serverTime, receivedAt }: ServerClock, now: number): number {
  const leftAtResponse = Date.parse(expiresAt) - Date.parse(serverTime);
  const elapsedSinceResponse = Math.max(0, now - receivedAt);
  return Math.max(0, Math.ceil((leftAtResponse - elapsedSinceResponse) / 1000));
}

export function urgencyOf(seconds: number): Urgency {
  if (seconds < 30) return "critical";
  if (seconds < 120) return "warning";
  return "normal";
}

export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}
