import { useEffect, useMemo, useState } from "react";
import { MonthDayList } from "../components/MonthDayList";
import { MonthSelector } from "../components/MonthSelector";
import { SummaryCards } from "../components/SummaryCards";
import { deleteShift, fetchHolidays, fetchSettings, fetchShifts, removeHoliday, upsertHoliday, upsertShift } from "../services/api";
import { formatSupabaseError, measureAsync } from "../services/errors";
import { exportShiftsToExcel, exportShiftsToPdf } from "../services/export";
import { useAuth } from "../services/auth-context";
import type { HolidayType, ManualHoliday, ShiftInput, ShiftRecord, UserSettings } from "../types";
import { withAutoHolidays } from "../utils/autoHolidays";
import { formatDate } from "../utils/date";
import { calculateMonthShifts, getMonthContextRange, getMonthRange, RATE_LINES, sumRateLineHours } from "../utils/monthSalary";

const selectedMonthStorageKey = "mertens-selected-month";

function getMonthDates(date: Date) {
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return Array.from({ length: daysInMonth }, (_, index) => formatDate(new Date(date.getFullYear(), date.getMonth(), index + 1)));
}

function getInitialSelectedMonth() {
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

export function DashboardPage() {
  const { user, loading } = useAuth();
  // Reload on a different user only: a session refresh gives a new user object and used to wipe unsaved uploads.
  const userId = user?.id;
  const [selectedMonth, setSelectedMonth] = useState(getInitialSelectedMonth);
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [settings, setSettings] = useState<UserSettings>({
    base_rate: 60,
    default_off_hours: 9,
    default_sick_hours: 9,
  });
  const [manualHolidays, setManualHolidays] = useState<ManualHoliday[]>([]);
  const [editingShift, setEditingShift] = useState<ShiftRecord | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!userId || loading) {
      return;
    }

    let isActive = true;
    const { start, end } = getMonthContextRange(selectedMonth);

    setLoadError("");

    measureAsync("dashboard:initial-load", async () => {
      const [loadedShifts, loadedSettings, loadedHolidays] = await Promise.all([
        fetchShifts(userId, start, end),
        fetchSettings(userId),
        fetchHolidays(userId),
      ]);
      return [loadedShifts, loadedSettings, loadedHolidays] as const;
    })
      .then(([loadedShifts, loadedSettings, loadedHolidays]) => {
        if (!isActive) {
          return;
        }

        setShifts(loadedShifts);
        setSettings(loadedSettings);
        setManualHolidays(
          loadedHolidays.map((holiday) => ({
            id: holiday.id,
            date: holiday.holiday_date,
            type: holiday.holiday_type ?? "full",
          })),
        );
      })
      .catch((error: unknown) => {
        if (!isActive) {
          return;
        }

        const message = formatSupabaseError(error, "Failed to load saved data for this account.");
        setLoadError(message);
        setShifts([]);
        setManualHolidays([]);
      });

    return () => {
      isActive = false;
    };
  }, [loading, selectedMonth, userId]);

  const { start: visibleMonthStart, end: visibleMonthEnd } = useMemo(() => getMonthRange(selectedMonth), [selectedMonth]);
  const visibleShifts = useMemo(
    () => shifts.filter((shift) => shift.shift_date >= visibleMonthStart && shift.shift_date <= visibleMonthEnd),
    [shifts, visibleMonthEnd, visibleMonthStart],
  );

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    window.localStorage.setItem(
      selectedMonthStorageKey,
      `${selectedMonth.getFullYear()}-${String(selectedMonth.getMonth() + 1).padStart(2, "0")}`,
    );
  }, [selectedMonth]);

  const effectiveHolidays = useMemo(() => withAutoHolidays(manualHolidays, selectedMonth), [manualHolidays, selectedMonth]);
  const shiftRows = useMemo(
    () => calculateMonthShifts(visibleShifts, shifts, settings.base_rate, effectiveHolidays),
    [effectiveHolidays, settings.base_rate, shifts, visibleShifts],
  );

  const monthTotal = shiftRows.reduce((sum, item) => sum + item.salary.total, 0);
  const monthHours = shiftRows.reduce(
    (sum, item) => sum + item.salary.breakdown.reduce((breakdownSum, breakdownItem) => breakdownSum + breakdownItem.hours, 0),
    0,
  );
  const monthWorkHours = shiftRows
    .filter((item) => item.shift.day_type === "work")
    .reduce((sum, item) => sum + item.salary.breakdown.reduce((breakdownSum, breakdownItem) => breakdownSum + breakdownItem.hours, 0), 0);
  const monthOffHours = shiftRows
    .filter((item) => item.shift.day_type === "off")
    .reduce((sum, item) => sum + item.salary.breakdown.reduce((breakdownSum, breakdownItem) => breakdownSum + breakdownItem.hours, 0), 0);
  const monthSickHours = shiftRows
    .filter((item) => item.shift.day_type === "sick")
    .reduce((sum, item) => sum + item.salary.breakdown.reduce((breakdownSum, breakdownItem) => breakdownSum + breakdownItem.hours, 0), 0);
  const monthLeaveHours = monthOffHours + monthSickHours;
  const monthWorkingDays = new Set(shiftRows.map((item) => item.shift.shift_date)).size;

  const rateLineHours = sumRateLineHours(shiftRows.flatMap((item) => item.salary.breakdown));
  const monthRateSummary = RATE_LINES.map((line) => ({ label: line.label, hours: rateLineHours[line.key] })).filter((item) => item.hours > 0);

  const monthDates = useMemo(() => getMonthDates(selectedMonth), [selectedMonth]);

  async function handleSaveShift(shift: ShiftInput) {
    if (!user) {
      return;
    }

    const duplicate = shifts.find(
      (item) =>
        item.id !== editingShift?.id &&
        item.shift_date === shift.shift_date &&
        item.start_time === shift.start_time &&
        item.end_time === shift.end_time,
    );

    if (duplicate) {
      throw new Error("כבר קיימת משמרת עם אותם זמנים");
    }

    await upsertShift(user.id, editingShift ? { ...shift, id: editingShift.id } : shift);

    const { start, end } = getMonthContextRange(selectedMonth);
    const loadedShifts = await fetchShifts(user.id, start, end);
    setShifts(loadedShifts);
    setEditingShift(null);
  }

  async function handleDeleteShift(id: string) {
    if (!user) {
      return;
    }

    await deleteShift(id);
    const { start, end } = getMonthContextRange(selectedMonth);
    const loadedShifts = await fetchShifts(user.id, start, end);
    setShifts(loadedShifts);
  }

  async function handleHolidayChange(date: string, holidayType: HolidayType | "") {
    if (!user) {
      return;
    }

    const existingHoliday = manualHolidays.find((holiday) => holiday.date === date);
    const previousHolidays = manualHolidays;

    setManualHolidays((current) => {
      const withoutDate = current.filter((holiday) => holiday.date !== date);
      return holidayType ? [...withoutDate, { id: existingHoliday?.id, date, type: holidayType }] : withoutDate;
    });

    try {
      if (!holidayType) {
        if (existingHoliday?.id) {
          await removeHoliday(existingHoliday.id);
        }
      } else {
        await upsertHoliday(user.id, date, holidayType);
      }

      const loadedHolidays = await fetchHolidays(user.id);
      setManualHolidays(
        loadedHolidays.map((holiday) => ({
          id: holiday.id,
          date: holiday.holiday_date,
          type: holiday.holiday_type ?? "full",
        })),
      );
    } catch (error) {
      setManualHolidays(previousHolidays);
      throw error;
    }
  }

  return (
    <div className="stack">
      {loadError ? <div className="card warning-banner">{loadError}</div> : null}
      <MonthSelector value={selectedMonth} onChange={setSelectedMonth} />
      <SummaryCards
        total={monthTotal}
        hours={monthHours}
        leaveHours={monthLeaveHours}
        workingDays={monthWorkingDays}
        rateSummary={monthRateSummary}
      />
      <MonthDayList
        dates={monthDates}
        items={shiftRows}
        settings={settings}
        manualHolidays={effectiveHolidays}
        editingShift={editingShift}
        editingShiftId={editingShift?.id ?? null}
        onCancelEdit={() => setEditingShift(null)}
        onHolidayChange={handleHolidayChange}
        onSubmit={handleSaveShift}
        onEdit={setEditingShift}
        onDelete={handleDeleteShift}
      />
      <div className="export-row">
        <button
          type="button"
          className="ghost-button small"
          onClick={() =>
            exportShiftsToExcel(shiftRows, selectedMonth, {
              total: monthTotal,
              hours: monthHours,
              workHours: monthWorkHours,
              leaveHours: monthLeaveHours,
              rateSummary: monthRateSummary,
            })
          }
        >
          ייצוא לאקסל
        </button>
        <button
          type="button"
          className="ghost-button small"
          onClick={() =>
            exportShiftsToPdf(shiftRows, selectedMonth, {
              total: monthTotal,
              hours: monthHours,
              workHours: monthWorkHours,
              leaveHours: monthLeaveHours,
              rateSummary: monthRateSummary,
            })
          }
        >
          ייצוא ל-PDF
        </button>
      </div>
    </div>
  );
}
