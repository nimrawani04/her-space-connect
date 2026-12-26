import { describe, it, expect } from "vitest";
import {
  getCuratedWeeklyBatch,
  getIsoWeekKey,
  getNextWeeklyRefreshDate,
  isWeeklyRefreshDue,
  WEEK_MS,
} from "./careers-weekly";

describe("careers weekly refresh helpers", () => {
  it("computes stable ISO week keys", () => {
    expect(getIsoWeekKey(new Date("2026-12-26T12:00:00Z"))).toMatch(/^\d{4}-W\d{2}$/);
    expect(getIsoWeekKey(new Date("2026-12-21T00:00:00Z"))).toBe(
      getIsoWeekKey(new Date("2026-12-26T23:59:59Z")),
    );
  });

  it("marks refresh due when missing, stale, or in a new week", () => {
    const now = new Date("2026-12-26T12:00:00Z");
    const currentWeek = getIsoWeekKey(now);

    expect(isWeeklyRefreshDue(null, now)).toBe(true);
    expect(
      isWeeklyRefreshDue({ weekKey: currentWeek, refreshedAt: now.toISOString() }, now),
    ).toBe(false);
    expect(
      isWeeklyRefreshDue(
        { weekKey: currentWeek, refreshedAt: new Date(now.getTime() - WEEK_MS - 1000).toISOString() },
        now,
      ),
    ).toBe(true);
    expect(
      isWeeklyRefreshDue({ weekKey: "2020-W01", refreshedAt: now.toISOString() }, now),
    ).toBe(true);
  });

  it("returns the upcoming Monday UTC as next refresh date", () => {
    const next = getNextWeeklyRefreshDate(new Date("2026-12-26T12:00:00Z")); // Saturday
    expect(next.getUTCDay()).toBe(1); // Monday
    expect(next.toISOString()).toBe("2026-12-28T00:00:00.000Z");
  });

  it("rotates curated opportunities across consecutive weeks", () => {
    const w1 = getCuratedWeeklyBatch("2026-W51");
    const w2 = getCuratedWeeklyBatch("2026-W52");
    expect(w1).toHaveLength(6);
    expect(w2).toHaveLength(6);
    expect(w1.map((i) => i.title)).not.toEqual(w2.map((i) => i.title));
  });
});
