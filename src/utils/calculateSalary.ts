import type { ManualHoliday, SalaryBreakdownItem, SalaryCalculationOptions, SalaryCalculationResult } from "../types";
import { minutesBetween } from "./date";
import { getEffectiveHolidayType } from "./holidays";

const DEFAULT_BASE_RATE = 60;
const REGULAR_HOURS_LIMIT = 9;
const NIGHT_SHIFT_HOURS_LIMIT = 7;
const FIRST_OVERTIME_HOURS = 2;

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60000);
}

// Calendar days, not 24-hour blocks: a daylight-saving day has 23 or 25 hours.
function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function formatDateForLookup(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function nextBoundary(date: Date, shiftStart: Date, elapsedHoursOffset: number, regularHoursLimit: number) {
  const dayStart = startOfDay(date);
  const boundaries = [
    new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate(), 7, 30),
    new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate(), 16, 0),
    addDays(dayStart, 1),
    addMinutes(shiftStart, (regularHoursLimit - elapsedHoursOffset) * 60),
    addMinutes(shiftStart, (regularHoursLimit + FIRST_OVERTIME_HOURS - elapsedHoursOffset) * 60),
  ].sort((left, right) => left.getTime() - right.getTime());

  for (const boundary of boundaries) {
    if (boundary > date) {
      return boundary;
    }
  }

  return addDays(dayStart, 1);
}

// Contract: Shabbat runs "until the end of Saturday's night shift", a holiday "until the end of its night shift".
// So Sunday (or the day after a holiday) before 07:30 belongs to it only for a shift that started the day before.
function startedBefore(date: Date, shiftStart: Date) {
  return shiftStart < startOfDay(date);
}

function isWeekendWindow(date: Date, shiftStart: Date) {
  const day = date.getDay();
  const totalMinutes = date.getHours() * 60 + date.getMinutes();

  if (day === 5 && totalMinutes >= 16 * 60) {
    return true;
  }

  if (day === 6) {
    return true;
  }

  if (day === 0 && totalMinutes < 7 * 60 + 30) {
    return startedBefore(date, shiftStart);
  }

  return false;
}

function isManualHolidayWindow(date: Date, manualHolidays: ManualHoliday[], shiftStart: Date) {
  const currentDateKey = formatDateForLookup(date);
  const effectiveType = getEffectiveHolidayType(currentDateKey, manualHolidays);

  if (!effectiveType) {
    const previousDay = addDays(startOfDay(date), -1);
    const previousDayType = getEffectiveHolidayType(formatDateForLookup(previousDay), manualHolidays);

    if (previousDayType !== "full" && previousDayType !== "yom_kippur_full") {
      return false;
    }

    const previousDayEnd = new Date(
      previousDay.getFullYear(),
      previousDay.getMonth(),
      previousDay.getDate() + 1,
      7,
      30,
    );

    return date >= previousDay && date < previousDayEnd && startedBefore(date, shiftStart);
  }

  const dayStart = startOfDay(date);

  if (effectiveType === "double") {
    return date >= dayStart && date < addDays(dayStart, 1);
  }

  if (effectiveType === "eve" || effectiveType === "yom_kippur_eve") {
    const holidayStart = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate(), 16, 0);
    const holidayEnd = addDays(dayStart, 1);
    return date >= holidayStart && date < holidayEnd;
  }

  const holidayEnd = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() + 1, 7, 30);
  return date >= dayStart && date < holidayEnd;
}

function getManualHolidayCategory(date: Date, manualHolidays: ManualHoliday[]) {
  const effectiveHolidayType = getEffectiveHolidayType(formatDateForLookup(date), manualHolidays);

  if (effectiveHolidayType === "double") {
    return "double" as const;
  }

  if (effectiveHolidayType === "yom_kippur_eve" || effectiveHolidayType === "yom_kippur_full") {
    return "holiday_200" as const;
  }

  if (effectiveHolidayType === "eve" || effectiveHolidayType === "full") {
    return "holiday_150" as const;
  }

  const previousDay = addDays(startOfDay(date), -1);
  const previousDayType = getEffectiveHolidayType(formatDateForLookup(previousDay), manualHolidays);

  if (previousDayType === "yom_kippur_full") {
    return "holiday_200" as const;
  }

  if (previousDayType === "full") {
    return "holiday_150" as const;
  }

  return null;
}

function getSupplement(date: Date, shiftStart: Date, manualHolidays: ManualHoliday[], treatAsHoliday: boolean) {
  if (treatAsHoliday) {
    return { label: "חג +50%", supplement: 0.5, category: "holiday_150" as const };
  }

  if (isManualHolidayWindow(date, manualHolidays, shiftStart)) {
    const holidayCategory = getManualHolidayCategory(date, manualHolidays);
    if (holidayCategory === "double") {
      return { label: "יום בחירות +100%", supplement: 1, category: "holiday_200" as const };
    }

    if (holidayCategory === "holiday_200") {
      return { label: "יום כיפור +100%", supplement: 1, category: "holiday_200" as const };
    }

    return { label: "חג +50%", supplement: 0.5, category: "holiday_150" as const };
  }

  if (isWeekendWindow(date, shiftStart)) {
    return { label: "שבת +50%", supplement: 0.5, category: "holiday_150" as const };
  }

  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes >= 7 * 60 + 30 && minutes < 16 * 60) {
    return { label: "", supplement: 0, category: "regular" as const };
  }

  if (minutes >= 16 * 60) {
    return { label: "ערב +20%", supplement: 0.2, category: "evening" as const };
  }

  return { label: "לילה +30%", supplement: 0.3, category: "night" as const };
}

function getOvertimeMultiplier(elapsedHours: number, regularHoursLimit: number) {
  if (elapsedHours >= regularHoursLimit + FIRST_OVERTIME_HOURS) {
    return 1.5;
  }

  if (elapsedHours >= regularHoursLimit) {
    return 1.25;
  }

  return 1;
}

// Night shift = at least 2 hours between 22:00 and 06:00; its regular day is 7 hours.
function isNightShift(start: Date, end: Date) {
  let nightMinutes = 0;

  for (let day = addDays(startOfDay(start), -1); day < end; day = addDays(day, 1)) {
    const windowStart = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 22, 0);
    const windowEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 6, 0);
    const overlapStart = windowStart > start ? windowStart : start;
    const overlapEnd = windowEnd < end ? windowEnd : end;
    nightMinutes += Math.max(0, minutesBetween(overlapStart, overlapEnd));
  }

  return nightMinutes >= 120;
}

function getOvertimeCategory(multiplier: number): "none" | "125" | "150" {
  if (multiplier === 1.5) {
    return "150";
  }

  if (multiplier === 1.25) {
    return "125";
  }

  return "none";
}

function pushBreakdown(breakdown: SalaryBreakdownItem[], item: SalaryBreakdownItem) {
  const lastItem = breakdown[breakdown.length - 1];

  if (
    lastItem &&
    lastItem.type === item.type &&
    lastItem.rate === item.rate &&
    lastItem.base_category === item.base_category &&
    lastItem.overtime_category === item.overtime_category
  ) {
    lastItem.hours += item.hours;
    lastItem.amount += item.amount;
    return;
  }

  breakdown.push(item);
}

function getFlatDayResult(start: Date, end: Date, rate: number, type: string): SalaryCalculationResult {
  let adjustedEnd = end;
  if (adjustedEnd <= start) {
    adjustedEnd = addDays(adjustedEnd, 1);
  }

  const hours = Number((minutesBetween(start, adjustedEnd) / 60).toFixed(2));
  const amount = Number((hours * rate).toFixed(2));

  return {
    total: amount,
    breakdown: [
      {
        hours,
        rate,
        amount,
        type,
      },
    ],
  };
}

export function calculateSalary(
  start: Date,
  end: Date,
  options: SalaryCalculationOptions = {},
): SalaryCalculationResult {
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error("טווח תאריכים לא תקין");
  }

  let adjustedEnd = end;
  if (adjustedEnd <= start) {
    adjustedEnd = addDays(adjustedEnd, 1);
  }

  const baseRate = options.baseRate ?? DEFAULT_BASE_RATE;
  const elapsedHoursOffset = options.elapsedHoursOffset ?? 0;
  const treatAsHoliday = options.treatAsHoliday ?? false;
  const manualHolidays = options.manualHolidays ?? [];

  if (options.dayType === "off") {
    return getFlatDayResult(start, adjustedEnd, baseRate, "יום חופש 100%");
  }

  if (options.dayType === "sick") {
    // Sick Pay Law: day 1 unpaid, days 2-3 at 50%, from day 4 at 100% (the payslip pays it this way).
    const sickDayNumber = options.sickDayNumber ?? 1;
    const fraction = sickDayNumber <= 1 ? 0 : sickDayNumber <= 3 ? 0.5 : 1;
    const label = fraction === 0 ? "מחלה - יום ראשון ללא תשלום" : `מחלה ${fraction * 100}%`;
    return getFlatDayResult(start, adjustedEnd, baseRate * fraction, label);
  }

  const breakdown: SalaryBreakdownItem[] = [];
  const regularHoursLimit = isNightShift(start, adjustedEnd) ? NIGHT_SHIFT_HOURS_LIMIT : REGULAR_HOURS_LIMIT;
  let cursor = new Date(start);

  while (cursor < adjustedEnd) {
    const boundary = nextBoundary(cursor, start, elapsedHoursOffset, regularHoursLimit);
    const segmentEnd = boundary < adjustedEnd ? boundary : adjustedEnd;
    const elapsedHours = elapsedHoursOffset + minutesBetween(start, cursor) / 60;
    const durationHours = minutesBetween(cursor, segmentEnd) / 60;
    const { label: supplementLabel, supplement, category: baseCategory } = getSupplement(cursor, start, manualHolidays, treatAsHoliday);
    const overtimeMultiplier = getOvertimeMultiplier(elapsedHours, regularHoursLimit);
    // Supplements are paid on top of the hour rate, overtime included (as on the payslip).
    const rate = baseRate * (overtimeMultiplier + supplement);
    const amount = rate * durationHours;
    const hourLabel = overtimeMultiplier > 1 ? `שעות נוספות ${overtimeMultiplier * 100}%` : "רגיל 100%";
    const type = supplementLabel ? `${hourLabel} ${supplementLabel}` : hourLabel;
    const overtimeCategory = getOvertimeCategory(overtimeMultiplier);

    pushBreakdown(breakdown, {
      hours: Number(durationHours.toFixed(2)),
      rate: Number(rate.toFixed(2)),
      amount: Number(amount.toFixed(2)),
      type,
      base_category: baseCategory,
      overtime_category: overtimeCategory,
    });

    cursor = segmentEnd;
  }

  const total = breakdown.reduce((sum, item) => sum + item.amount, 0);

  return {
    total: Number(total.toFixed(2)),
    breakdown: breakdown.map((item) => ({
      ...item,
      hours: Number(item.hours.toFixed(2)),
      amount: Number(item.amount.toFixed(2)),
    })),
  };
}
