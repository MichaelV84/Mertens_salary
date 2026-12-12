import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { DayType, HolidayType, ManualHoliday, SalaryCalculationResult, ShiftInput, ShiftRecord, UserSettings } from "../types";
import { getAutoHoliday } from "../utils/autoHolidays";
import { TimeInput } from "./TimeInput";

interface MonthDayListProps {
  dates: string[];
  items: Array<{ shift: ShiftRecord; salary: SalaryCalculationResult }>;
  settings: UserSettings;
  manualHolidays: ManualHoliday[];
  editingShift?: ShiftRecord | null;
  editingShiftId?: string | null;
  onCancelEdit: () => void;
  onHolidayChange: (date: string, holidayType: HolidayType | "") => Promise<void>;
  onSubmit: (shift: ShiftInput) => Promise<void>;
  onEdit: (shift: ShiftRecord) => void;
  onDelete: (id: string) => Promise<void>;
}

const labels = {
  start: "\u05d4\u05ea\u05d7\u05dc\u05d4",
  end: "\u05e1\u05d9\u05d5\u05dd",
  type: "\u05e1\u05d5\u05d2",
  work: "\u05e2\u05d1\u05d5\u05d3\u05d4",
  sick: "\u05de\u05d7\u05dc\u05d4",
  off: "\u05d9\u05d5\u05dd \u05d7\u05d5\u05e4\u05e9",
  add: "\u05d4\u05d5\u05e1\u05e4\u05d4",
  save: "\u05e9\u05de\u05d9\u05e8\u05d4",
  cancel: "\u05d1\u05d9\u05d8\u05d5\u05dc",
  edit: "\u05e2\u05e8\u05d9\u05db\u05d4",
  editing: "\u05d1\u05e2\u05e8\u05d9\u05db\u05d4",
  delete: "\u05de\u05d7\u05d9\u05e7\u05d4",
  holidayRule: "\u05db\u05dc\u05dc \u05ea\u05e9\u05dc\u05d5\u05dd \u05dc\u05d7\u05d2",
  regularDay: "\u05d9\u05d5\u05dd \u05e8\u05d2\u05d9\u05dc",
  holidayEve: "\u05d7\u05d2 \u05db\u05de\u05d5 \u05d9\u05d5\u05dd \u05e9\u05d9\u05e9\u05d9",
  fullHoliday: "\u05d7\u05d2 \u05db\u05de\u05d5 \u05e9\u05d1\u05ea",
  yomKippurEve: "\u05d9\u05d5\u05dd \u05db\u05d9\u05e4\u05d5\u05e8 \u05d9\u05d5\u05dd \u05d0",
  yomKippurFull: "\u05d9\u05d5\u05dd \u05db\u05d9\u05e4\u05d5\u05e8 \u05d9\u05d5\u05dd \u05d1",
  electionDay: "יום בחירות 200%",
  automatic: "אוטומטי",
  fillTimes: "\u05de\u05dc\u05d0 \u05e9\u05e2\u05ea \u05d4\u05ea\u05d7\u05dc\u05d4 \u05d5\u05e9\u05e2\u05ea \u05e1\u05d9\u05d5\u05dd",
  invalidTime: "\u05d4\u05d6\u05df \u05e9\u05e2\u05d4 \u05d1\u05e4\u05d5\u05e8\u05de\u05d8 00:00 \u05e2\u05d3 23:59",
  saveError: "\u05d0\u05d9 \u05d0\u05e4\u05e9\u05e8 \u05dc\u05e9\u05de\u05d5\u05e8 \u05d0\u05ea \u05d4\u05de\u05e9\u05de\u05e8\u05ea",
  holidayError: "\u05d0\u05d9 \u05d0\u05e4\u05e9\u05e8 \u05dc\u05e9\u05de\u05d5\u05e8 \u05d0\u05ea \u05d4\u05d7\u05d2",
  holidaySchemaError:
    "\u05e6\u05e8\u05d9\u05da \u05dc\u05e2\u05d3\u05db\u05df \u05d0\u05ea Supabase \u05db\u05d3\u05d9 \u05dc\u05e9\u05de\u05d5\u05e8 \u05d0\u05ea \u05d9\u05d5\u05dd \u05db\u05d9\u05e4\u05d5\u05e8 \u05d9\u05d5\u05dd \u05d0/\u05d1",
  hours: "\u05e9\u05e2\u05d5\u05ea",
} as const;

function createDefaultShift(date: string): ShiftInput {
  return {
    shift_date: date,
    start_time: "07:30",
    end_time: "16:00",
    day_type: "work",
  };
}

function addHoursToTime(time: string, hours: number) {
  const [hour = "0", minute = "0"] = time.split(":");
  const totalMinutes = Number(hour) * 60 + Number(minute) + hours * 60;
  const normalizedMinutes = ((totalMinutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalizedMinutes / 60)).padStart(2, "0")}:${String(normalizedMinutes % 60).padStart(2, "0")}`;
}

function formatTime(time: string) {
  return time.slice(0, 5);
}

function formatDayLabel(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("he-IL", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function getHolidayLabel(holiday?: ManualHoliday) {
  if (!holiday) {
    return labels.regularDay;
  }

  if (holiday.type === "eve") {
    return labels.holidayEve;
  }

  if (holiday.type === "full") {
    return labels.fullHoliday;
  }

  if (holiday.type === "yom_kippur_eve") {
    return labels.yomKippurEve;
  }

  if (holiday.type === "double") {
    return labels.electionDay;
  }

  if (holiday.type === "none") {
    return labels.regularDay;
  }

  return labels.yomKippurFull;
}

function getDayTypeLabel(dayType: DayType) {
  if (dayType === "sick") {
    return labels.sick;
  }

  if (dayType === "off") {
    return labels.off;
  }

  return labels.work;
}

function getErrorMessage(error: unknown, fallback: string) {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    "message" in error &&
    String(error.code) === "23514" &&
    String(error.message).includes("holidays_holiday_type_check")
  ) {
    return labels.holidaySchemaError;
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (error && typeof error === "object" && "message" in error) {
    const details = "details" in error ? ` ${String(error.details)}` : "";
    const hint = "hint" in error ? ` ${String(error.hint)}` : "";
    const code = "code" in error ? ` (${String(error.code)})` : "";
    return `${String(error.message)}${details}${hint}${code}`;
  }

  return fallback;
}

const WEEKDAY_HEADERS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

function getTodayKey() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function getCellKind(dayItems: Array<{ shift: ShiftRecord; salary: SalaryCalculationResult }>) {
  if (!dayItems.length) {
    return "";
  }

  if (dayItems.some((item) => item.shift.day_type !== "work")) {
    return "cal-cell-leave";
  }

  const nightHours = dayItems
    .flatMap((item) => item.salary.breakdown)
    .filter((item) => item.base_category === "night")
    .reduce((sum, item) => sum + item.hours, 0);
  return nightHours >= 2 ? "cal-cell-night" : "cal-cell-work";
}

export function MonthDayList({
  dates,
  items,
  settings,
  manualHolidays,
  editingShift,
  editingShiftId,
  onCancelEdit,
  onHolidayChange,
  onSubmit,
  onEdit,
  onDelete,
}: MonthDayListProps) {
  const [forms, setForms] = useState<Record<string, ShiftInput>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [holidayErrors, setHolidayErrors] = useState<Record<string, string>>({});
  // A shift over 12 hours is usually a typo: the first save only warns, a second save with the same times confirms.
  const [confirmedLongShift, setConfirmedLongShift] = useState<string | null>(null);
  // Deleting takes two taps: the first arms the button, the second deletes.
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  async function handleDelete(date: string, id: string) {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }

    setConfirmDeleteId(null);
    try {
      await onDelete(id);
    } catch (deleteError) {
      setErrors((current) => ({ ...current, [date]: getErrorMessage(deleteError, labels.saveError) }));
    }
  }
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const today = getTodayKey();
    return dates.includes(today) ? today : dates[0];
  });

  // Keep the selection inside the visible month when the month changes.
  useEffect(() => {
    if (!dates.includes(selectedDate)) {
      const today = getTodayKey();
      setSelectedDate(dates.includes(today) ? today : dates[0]);
    }
  }, [dates, selectedDate]);

  const itemsByDate = useMemo(() => {
    return items.reduce<Record<string, Array<{ shift: ShiftRecord; salary: SalaryCalculationResult }>>>((groups, item) => {
      groups[item.shift.shift_date] = [...(groups[item.shift.shift_date] ?? []), item];
      return groups;
    }, {});
  }, [items]);

  useEffect(() => {
    if (!editingShift) {
      return;
    }

    setSelectedDate(editingShift.shift_date);
    setForms((current) => ({
      ...current,
      [editingShift.shift_date]: {
        ...editingShift,
        start_time: formatTime(editingShift.start_time),
        end_time: formatTime(editingShift.end_time),
      },
    }));
  }, [editingShift]);

  function getForm(date: string) {
    return forms[date] ?? createDefaultShift(date);
  }

  function updateForm(date: string, updater: ShiftInput | ((current: ShiftInput) => ShiftInput)) {
    setForms((current) => {
      const currentForm = current[date] ?? createDefaultShift(date);
      const nextForm = typeof updater === "function" ? updater(currentForm) : updater;
      return { ...current, [date]: nextForm };
    });
  }

  function updateDayType(date: string, dayType: DayType) {
    if (dayType === "sick") {
      updateForm(date, (form) => ({
        ...form,
        day_type: dayType,
        start_time: "07:30",
        end_time: addHoursToTime("07:30", settings.default_sick_hours),
      }));
      return;
    }

    if (dayType === "off") {
      updateForm(date, (form) => ({
        ...form,
        day_type: dayType,
        start_time: "07:30",
        end_time: addHoursToTime("07:30", settings.default_off_hours),
      }));
      return;
    }

    updateForm(date, (form) => ({ ...form, day_type: dayType }));
  }

  async function handleSubmit(event: FormEvent, date: string) {
    event.preventDefault();
    const form = getForm(date);
    const wasEditing = editingShift?.shift_date === date;
    setErrors((current) => ({ ...current, [date]: "" }));

    if (!form.start_time || !form.end_time) {
      setErrors((current) => ({ ...current, [date]: labels.fillTimes }));
      return;
    }

    if (
      !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(form.start_time) ||
      !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(form.end_time)
    ) {
      setErrors((current) => ({ ...current, [date]: labels.invalidTime }));
      return;
    }

    const [startHour, startMinute] = form.start_time.split(":").map(Number);
    const [endHour, endMinute] = form.end_time.split(":").map(Number);
    const shiftMinutes = (((endHour * 60 + endMinute - (startHour * 60 + startMinute)) % 1440) + 1440) % 1440 || 1440;
    const longShiftKey = `${date} ${form.start_time} ${form.end_time}`;
    if (form.day_type === "work" && shiftMinutes > 12 * 60 && confirmedLongShift !== longShiftKey) {
      setConfirmedLongShift(longShiftKey);
      setErrors((current) => ({
        ...current,
        [date]: `משמרת של ${(shiftMinutes / 60).toFixed(2)} שעות, יותר מ-12. אם זה נכון, לחצו שוב לשמירה.`,
      }));
      return;
    }

    try {
      await onSubmit(form);
      updateForm(date, createDefaultShift(date));
      // After adding a shift move on to the next day, ready for the next entry.
      const nextDate = dates[dates.indexOf(date) + 1];
      if (!wasEditing && nextDate) {
        setSelectedDate(nextDate);
      }
    } catch (submitError) {
      setErrors((current) => ({
        ...current,
        [date]: getErrorMessage(submitError, labels.saveError),
      }));
    }
  }

  async function handleHolidaySelect(date: string, holidayType: HolidayType | "") {
    setHolidayErrors((current) => ({ ...current, [date]: "" }));

    try {
      // "Regular day" on an automatic holiday must be saved, or the calendar would mark it again.
      await onHolidayChange(date, !holidayType && getAutoHoliday(date) ? "none" : holidayType);
    } catch (error) {
      setHolidayErrors((current) => ({
        ...current,
        [date]: getErrorMessage(error, labels.holidayError),
      }));
    }
  }

  const leadingBlanks = dates.length ? new Date(`${dates[0]}T00:00:00`).getDay() : 0;
  const todayKey = getTodayKey();
  const date = selectedDate;
  const dayItems = itemsByDate[date] ?? [];
  const dayTotal = dayItems.reduce((sum, item) => sum + item.salary.total, 0);
  const dayHours = dayItems.reduce(
    (sum, item) => sum + item.salary.breakdown.reduce((breakdownSum, breakdownItem) => breakdownSum + breakdownItem.hours, 0),
    0,
  );
  const form = getForm(date);
  const manualHoliday = manualHolidays.find((holiday) => holiday.date === date);
  const isEditingDay = editingShift?.shift_date === date;

  return (
    <div className="stack">
      <section className="card calendar" aria-label="לוח החודש">
        <div className="cal-grid">
          {WEEKDAY_HEADERS.map((header) => (
            <span key={header} className="cal-head" aria-hidden="true">
              {header}
            </span>
          ))}
          {Array.from({ length: leadingBlanks }, (_, index) => (
            <span key={`blank-${index}`} aria-hidden="true" />
          ))}
          {dates.map((cellDate) => {
            const cellItems = itemsByDate[cellDate] ?? [];
            const cellHours = cellItems.reduce(
              (sum, item) => sum + item.salary.breakdown.reduce((breakdownSum, breakdownItem) => breakdownSum + breakdownItem.hours, 0),
              0,
            );
            const isHoliday = manualHolidays.some((holiday) => holiday.date === cellDate && holiday.type !== "none");
            const className = [
              "cal-cell",
              getCellKind(cellItems),
              cellDate === selectedDate ? "cal-cell-selected" : "",
              cellDate === todayKey ? "cal-cell-today" : "",
              isHoliday ? "cal-cell-holiday" : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <button
                key={cellDate}
                type="button"
                className={className}
                aria-pressed={cellDate === selectedDate}
                aria-label={`${formatDayLabel(cellDate)}${cellItems.length ? `, ${cellHours.toFixed(2)} ${labels.hours}` : ""}`}
                onClick={() => setSelectedDate(cellDate)}
              >
                <span className="cal-day">{Number(cellDate.slice(8))}</span>
                <small className="cal-hours">{cellItems.length ? Number(cellHours.toFixed(1)) : ""}</small>
              </button>
            );
          })}
        </div>
        <div className="cal-legend" aria-hidden="true">
          <span><i className="legend-work" />יום / ערב</span>
          <span><i className="legend-night" />לילה</span>
          <span><i className="legend-leave" />חופש / מחלה</span>
          <span><i className="legend-holiday" />חג</span>
        </div>
      </section>

      <section className="card day-detail" aria-labelledby="day-detail-title">
        <div className="day-detail-head">
          <div>
            <h2 id="day-detail-title">{formatDayLabel(date)}</h2>
            <p className="muted">
              {getHolidayLabel(manualHoliday)}
              {manualHoliday && !manualHoliday.id ? ` (${labels.automatic})` : ""}
              {dayItems.length ? ` · ${dayHours.toFixed(2)} ${labels.hours}` : ""}
            </p>
          </div>
          {dayItems.length ? <strong className="day-detail-total num">₪{dayTotal.toFixed(2)}</strong> : null}
        </div>

        <label className="field holiday-field">
          <span>{labels.holidayRule}</span>
          <select value={manualHoliday && manualHoliday.type !== "none" ? manualHoliday.type : ""} onChange={(event) => void handleHolidaySelect(date, event.target.value as HolidayType | "")}>
            <option value="">{labels.regularDay}</option>
            <option value="eve">{labels.holidayEve}</option>
            <option value="full">{labels.fullHoliday}</option>
            <option value="yom_kippur_eve">{labels.yomKippurEve}</option>
            <option value="yom_kippur_full">{labels.yomKippurFull}</option>
            <option value="double">{labels.electionDay}</option>
          </select>
          {holidayErrors[date] ? <p className="error-text">{holidayErrors[date]}</p> : null}
        </label>

        {dayItems.map(({ shift, salary }) => {
          const isEditing = editingShiftId === shift.id;

          return (
            <div key={shift.id} className={`shift-block${isEditing ? " shift-block-editing" : ""}`}>
              <div className="shift-block-head">
                <b className="num">
                  {formatTime(shift.start_time)} – {formatTime(shift.end_time)}
                </b>
                <span className="muted">{getDayTypeLabel(shift.day_type)}</span>
                <span className="num shift-block-amount">₪{salary.total.toFixed(2)}</span>
              </div>
              <table className="breakdown-table">
                <tbody>
                  {salary.breakdown.map((item, index) => (
                    <tr key={`${shift.id}-${index}`}>
                      <td>{item.type}</td>
                      <td className="num">
                        {item.hours.toFixed(2)} × ₪{item.rate.toFixed(2)} = ₪{item.amount.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="shift-block-actions">
                <button type="button" className={`ghost-button small${isEditing ? " active-button" : ""}`} onClick={() => onEdit(shift)}>
                  {isEditing ? labels.editing : labels.edit}
                </button>
                <button type="button" className="ghost-button small danger" onClick={() => void handleDelete(date, shift.id)}>
                  {confirmDeleteId === shift.id ? "למחוק? לחצו שוב" : labels.delete}
                </button>
              </div>
            </div>
          );
        })}

        <form className={`shift-form${isEditingDay ? " shift-form-editing" : ""}`} onSubmit={(event) => void handleSubmit(event, date)}>
          <div className="segmented" role="group" aria-label={labels.type}>
            {(["work", "off", "sick"] as DayType[]).map((dayType) => (
              <button
                key={dayType}
                type="button"
                aria-pressed={form.day_type === dayType}
                onClick={() => updateDayType(date, dayType)}
              >
                {getDayTypeLabel(dayType)}
              </button>
            ))}
          </div>
          <div className="shift-form-row">
            <label className="field">
              <span>{labels.start}</span>
              <TimeInput value={form.start_time} onChange={(value) => updateForm(date, (current) => ({ ...current, start_time: value }))} />
            </label>
            <label className="field">
              <span>{labels.end}</span>
              <TimeInput value={form.end_time} onChange={(value) => updateForm(date, (current) => ({ ...current, end_time: value }))} />
            </label>
            <button type="submit" className="shift-form-submit">
              {isEditingDay ? labels.save : labels.add}
            </button>
          </div>
          {isEditingDay ? (
            <button type="button" className="ghost-button small" onClick={onCancelEdit}>
              {labels.cancel}
            </button>
          ) : null}
          {errors[date] ? <p className="error-text">{errors[date]}</p> : null}
        </form>

      </section>
    </div>
  );
}
