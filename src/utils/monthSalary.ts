import type { ManualHoliday, SalaryBreakdownItem, SalaryCalculationResult, ShiftRecord } from "../types";
import { calculateSalary } from "./calculateSalary";
import { combineDateAndTime, formatDate, shiftDate } from "./date";

interface ShiftSalaryRow {
  shift: ShiftRecord;
  salary: SalaryCalculationResult;
}

// The month chosen on one tab opens on the other tabs too, and after a reload.
const selectedMonthStorageKey = "mertens-selected-month";

export function getInitialSelectedMonth() {
  if (typeof window === "undefined") {
    return new Date();
  }

  const storedMonth = window.localStorage.getItem(selectedMonthStorageKey);
  if (!storedMonth) {
    return new Date();
  }

  const [year, month] = storedMonth.split("-").map(Number);
  if (!year || !month) {
    return new Date();
  }

  return new Date(year, month - 1, 1);
}

export function saveSelectedMonth(month: Date) {
  try {
    window.localStorage.setItem(selectedMonthStorageKey, `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`);
  } catch {
    // Not remembered; the page still works.
  }
}

export function getMonthRange(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return {
    start: formatDate(start),
    end: formatDate(end),
  };
}

// Includes the last 3 days of the previous month: needed to know a sick day's place in its sick streak.
export function getMonthContextRange(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  start.setDate(start.getDate() - 3);

  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);

  return {
    start: formatDate(start),
    end: formatDate(end),
  };
}

// Position of a sick day in its streak of consecutive sick days (capped at 4: from day 4 the rate stops changing).
function getSickDayNumber(date: string, sickDates: Set<string>) {
  let number = 1;
  let previous = shiftDate(date, -1);
  while (number < 4 && sickDates.has(previous)) {
    number += 1;
    previous = shiftDate(previous, -1);
  }
  return number;
}

/** Salary of every shift of the month; `contextShifts` may include days outside the month. */
export function calculateMonthShifts(
  monthShifts: ShiftRecord[],
  contextShifts: ShiftRecord[],
  baseRate: number,
  manualHolidays: ManualHoliday[],
): ShiftSalaryRow[] {
  const elapsedHoursByDate: Record<string, number> = {};
  const sickDates = new Set(contextShifts.filter((shift) => shift.day_type === "sick").map((shift) => shift.shift_date));

  return [...monthShifts]
    .sort((left, right) => `${left.shift_date} ${left.start_time}`.localeCompare(`${right.shift_date} ${right.start_time}`))
    .map((shift) => {
      const elapsedHoursOffset = elapsedHoursByDate[shift.shift_date] ?? 0;
      // An overnight shift ends on the next calendar date; building it from that date keeps a time that does not
      // exist on the start date (the skipped daylight-saving hour) from shifting the end by an hour.
      const endDate = shift.end_time.slice(0, 5) <= shift.start_time.slice(0, 5) ? shiftDate(shift.shift_date, 1) : shift.shift_date;
      const salary = calculateSalary(combineDateAndTime(shift.shift_date, shift.start_time), combineDateAndTime(endDate, shift.end_time), {
        baseRate,
        elapsedHoursOffset,
        sickDayNumber: shift.day_type === "sick" ? getSickDayNumber(shift.shift_date, sickDates) : undefined,
        manualHolidays,
        dayType: shift.day_type,
      });

      elapsedHoursByDate[shift.shift_date] = elapsedHoursOffset + salary.breakdown.reduce((sum, item) => sum + item.hours, 0);

      return { shift, salary };
    });
}

export type RateLineKey = "base" | "ot125" | "ot150" | "evening" | "night" | "holiday150" | "holiday200";

// Same lines as the Mertens payslip: hours at 100/125/150% plus supplement hours paid on top.
export const RATE_LINES: { key: RateLineKey; label: string; multiplier: number; matches: (item: SalaryBreakdownItem) => boolean }[] = [
  { key: "base", label: "100%", multiplier: 1, matches: (item) => item.rate > 0 && (item.overtime_category ?? "none") === "none" },
  { key: "ot125", label: "125%", multiplier: 1.25, matches: (item) => item.overtime_category === "125" },
  { key: "ot150", label: "150%", multiplier: 1.5, matches: (item) => item.overtime_category === "150" },
  { key: "evening", label: "+20%", multiplier: 0.2, matches: (item) => item.base_category === "evening" },
  { key: "night", label: "+30%", multiplier: 0.3, matches: (item) => item.base_category === "night" },
  // As on the payslip, every Shabbat/holiday hour is in the 50% line; a 200% day (Yom Kippur, election day) adds
  // another 50% on top. Together they keep the 200% total.
  {
    key: "holiday150",
    label: "+50%",
    multiplier: 0.5,
    matches: (item) => item.base_category === "holiday_150" || item.base_category === "holiday_200",
  },
  { key: "holiday200", label: "+50% (200%)", multiplier: 0.5, matches: (item) => item.base_category === "holiday_200" },
];

export function sumRateLineHours(items: SalaryBreakdownItem[]) {
  return Object.fromEntries(
    RATE_LINES.map((line) => [line.key, items.filter(line.matches).reduce((sum, item) => sum + item.hours, 0)]),
  ) as Record<RateLineKey, number>;
}
