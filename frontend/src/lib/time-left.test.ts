import { describe, expect, it } from "vitest";
import { formatCountdown, secondsLeft, urgencyOf } from "./time-left";

const serverTime = "2026-12-09T14:01:00.000Z";
const expiresAt = "2026-12-09T14:11:00.000Z";

describe("time left to pay", () => {
  it("is measured on the server clock, so a device clock that is minutes off does not matter", () => {
    const deviceClockFiveMinutesAhead = Date.parse(serverTime) + 5 * 60_000;
    expect(secondsLeft({ expiresAt, serverTime, receivedAt: deviceClockFiveMinutesAhead }, deviceClockFiveMinutesAhead)).toBe(600);

    const deviceClockAnHourBehind = Date.parse(serverTime) - 60 * 60_000;
    expect(secondsLeft({ expiresAt, serverTime, receivedAt: deviceClockAnHourBehind }, deviceClockAnHourBehind)).toBe(600);
  });

  it("counts down with the time elapsed on this device since the response arrived", () => {
    const receivedAt = 1_000_000;
    expect(secondsLeft({ expiresAt, serverTime, receivedAt }, receivedAt + 138_000)).toBe(462);
  });

  it("never goes below zero", () => {
    const receivedAt = 1_000_000;
    expect(secondsLeft({ expiresAt, serverTime, receivedAt }, receivedAt + 11 * 60_000)).toBe(0);
    expect(secondsLeft({ expiresAt: serverTime, serverTime: expiresAt, receivedAt }, receivedAt)).toBe(0);
  });

  it("turns amber under 2:00 and red under 0:30", () => {
    expect(urgencyOf(600)).toBe("normal");
    expect(urgencyOf(120)).toBe("normal");
    expect(urgencyOf(119)).toBe("warning");
    expect(urgencyOf(30)).toBe("warning");
    expect(urgencyOf(29)).toBe("critical");
    expect(urgencyOf(0)).toBe("critical");
  });

  it("formats as mm:ss", () => {
    expect(formatCountdown(462)).toBe("07:42");
    expect(formatCountdown(600)).toBe("10:00");
    expect(formatCountdown(5)).toBe("00:05");
  });
});
