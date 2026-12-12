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

describe("sick streak", () => {
  it("counts consecutive sick days, also across the month start", () => {
    const sick = (id: string, date: string): ShiftRecord => ({ id, shift_date: date, start_time: "07:30:00", end_time: "16:30:00", day_type: "sick" });
    const context = [sick("a", "2026-02-27"), sick("b", "2026-02-28"), sick("c", "2026-03-01"), sick("d", "2026-03-02"), sick("e", "2026-03-04")];
    const rows = calculateMonthShifts(context.slice(2), context, 60, []);

    // 01/03 is day 3 (half), 02/03 day 4 (full), 04/03 starts a new streak (unpaid).
    expect(rows.map((row) => row.salary.total)).toEqual([270, 540, 0]);
  });
});

describe("overtime per shift", () => {
  it("does not carry hours of an earlier shift on the same date into the next one", () => {
    const work = (id: string, start: string, end: string): ShiftRecord => ({ id, shift_date: "2026-01-12", start_time: start, end_time: end, day_type: "work" });
    const rows = calculateMonthShifts([work("a", "06:00:00", "10:00:00"), work("b", "22:00:00", "06:00:00")], [], 60, []);

    // The night shift has 7 regular hours of its own before overtime, as if it were alone.
    expect(rows[1].salary.breakdown.filter((item) => item.overtime_category === "none").reduce((sum, item) => sum + item.hours, 0)).toBe(7);
  });
});
