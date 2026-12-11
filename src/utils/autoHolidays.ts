import { flags, HebrewCalendar } from "@hebcal/core";
import type { ManualHoliday } from "../types";
import { formatDate } from "./date";

const cache = new Map<number, ManualHoliday[]>();

function addDays(date: string, days: number) {
  const next = new Date(`${date}T00:00:00`);
  next.setDate(next.getDate() + days);
  return formatDate(next);
}

/**
 * Israeli rest-day holidays (no work allowed) and Independence Day, marked the way the contract pays them:
 * the day before is like Friday ("eve"), the holiday itself like Saturday ("full"), Yom Kippur at 200%.
 * Chol HaMoed, Chanukah, Purim and the like are not marked.
 */
export function getAutoHolidays(year: number): ManualHoliday[] {
  const cached = cache.get(year);
  if (cached) {
    return cached;
  }

  const holidayDates = new Map<string, ManualHoliday["type"]>();
  const events = HebrewCalendar.calendar({ start: new Date(year, 0, 1), end: new Date(year, 11, 31), il: true });

  for (const event of events) {
    const isRestDay = (event.getFlags() & flags.CHAG) !== 0;
    const isIndependenceDay = event.getDesc() === "Yom HaAtzma'ut";
    if (!isRestDay && !isIndependenceDay) {
      continue;
    }

    const date = formatDate(event.getDate().greg());
    holidayDates.set(date, event.getDesc() === "Yom Kippur" ? "yom_kippur_full" : "full");
  }

  const result: ManualHoliday[] = [];
  for (const [date, type] of holidayDates) {
    const eve = addDays(date, -1);
    // The second day of a two-day holiday (Rosh Hashana) has no eve of its own.
    if (!holidayDates.has(eve)) {
      result.push({ date: eve, type: type === "yom_kippur_full" ? "yom_kippur_eve" : "eve" });
    }
    result.push({ date, type });
  }

  result.sort((left, right) => left.date.localeCompare(right.date));
  cache.set(year, result);
  return result;
}

export function getAutoHoliday(date: string) {
  return getAutoHolidays(Number(date.slice(0, 4))).find((holiday) => holiday.date === date);
}

/** Saved choices win over the automatic calendar; a saved "none" switches an automatic holiday off. */
export function withAutoHolidays(saved: ManualHoliday[], month: Date): ManualHoliday[] {
  const year = month.getFullYear();
  const savedDates = new Set(saved.map((holiday) => holiday.date));
  const auto = [year - 1, year, year + 1]
    .flatMap(getAutoHolidays)
    .filter((holiday) => !savedDates.has(holiday.date));
  return [...saved, ...auto];
}
