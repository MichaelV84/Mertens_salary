import { describe, expect, it } from "vitest";
import type { ShiftRecord } from "../types";
import { calculateMonthShifts } from "./monthSalary";

describe("calculateMonthShifts", () => {
  it("counts an overnight shift on the spring-forward night by the clock on the wall", () => {
    // 27/03/2026 02:00 does not exist in Israel; the shift 20:00-02:00 is 6 hours, not 7.
    const shift: ShiftRecord = { id: "1", shift_date: "2026-03-27", start_time: "20:00:00", end_time: "02:00:00", day_type: "work" };
    const [row] = calculateMonthShifts([shift], [shift], 60, []);

    expect(row.salary.breakdown.reduce((sum, item) => sum + item.hours, 0)).toBe(6);
  });
});
