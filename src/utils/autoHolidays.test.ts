import { describe, expect, it } from "vitest";
import { getAutoHolidays, withAutoHolidays } from "./autoHolidays";
import { calculateSalary } from "./calculateSalary";

describe("getAutoHolidays", () => {
  it("marks 2026 rest-day holidays with their eves, like the office report", () => {
    const byDate = Object.fromEntries(getAutoHolidays(2026).map((holiday) => [holiday.date, holiday.type]));

    expect(byDate["2026-04-01"]).toBe("eve");
    expect(byDate["2026-04-02"]).toBe("full");
    expect(byDate["2026-09-11"]).toBe("eve");
    expect(byDate["2026-09-12"]).toBe("full");
    expect(byDate["2026-09-13"]).toBe("full");
    expect(byDate["2026-09-20"]).toBe("yom_kippur_eve");
    expect(byDate["2026-09-21"]).toBe("yom_kippur_full");
    // Hoshana Raba is the eve of Shmini Atzeret: the office paid 50% that evening.
    expect(byDate["2026-10-02"]).toBe("eve");
    expect(byDate["2026-10-03"]).toBe("full");
    expect(byDate["2026-04-22"]).toBe("full");
  });

  it("leaves Chol HaMoed and Chanukah as regular days", () => {
    const dates = new Set(getAutoHolidays(2026).map((holiday) => holiday.date));

    expect(dates.has("2026-09-28")).toBe(false);
    expect(dates.has("2026-12-05")).toBe(false);
  });

  it("lets a saved choice override the automatic one", () => {
    const holidays = withAutoHolidays([{ id: "1", date: "2026-04-22", type: "none" }], new Date(2026, 3, 1));
    const result = calculateSalary(new Date("2026-04-22T08:00:00"), new Date("2026-04-22T16:00:00"), {
      baseRate: 60,
      manualHolidays: holidays,
    });

    expect(result.total).toBe(480);
  });
});

describe("election day", () => {
  it("pays 200% for the whole calendar day only", () => {
    const result = calculateSalary(new Date("2026-01-13T20:00:00"), new Date("2026-01-14T02:00:00"), {
      baseRate: 60,
      manualHolidays: [{ date: "2026-01-13", type: "double" }],
    });

    // 20:00-24:00 at 100% + 100%; 00:00-02:00 back to a regular night (100% + 30%).
    expect(result.breakdown.map((item) => item.rate)).toEqual([120, 78]);
    expect(result.total).toBe(636);
  });
});
