import type { HolidayType, ManualHoliday } from "../types";
import { shiftDate } from "./date";

export function getEffectiveHolidayType(date: string, manualHolidays: ManualHoliday[]): HolidayType | null {
  const exactHoliday = manualHolidays.find((holiday) => holiday.date === date);
  if (exactHoliday) {
    return exactHoliday.type === "none" ? null : exactHoliday.type;
  }

  const previousDayHoliday = manualHolidays.find((holiday) => holiday.date === shiftDate(date, -1));
  if (previousDayHoliday?.type === "eve") {
    return "full";
  }

  if (previousDayHoliday?.type === "yom_kippur_eve") {
    return "yom_kippur_full";
  }

  return null;
}
