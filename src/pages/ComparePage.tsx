import { Fragment, useEffect, useMemo, useState } from "react";
import { MonthSelector } from "../components/MonthSelector";
import { TimeInput } from "../components/TimeInput";
import { fetchHolidays, fetchPayReports, fetchSettings, fetchShifts, savePayReport, upsertShift } from "../services/api";
import { useAuth } from "../services/auth-context";
import { formatSupabaseError } from "../services/errors";
import { extractPdfRows } from "../services/pdfText";
import type { ManualHoliday, ShiftRecord } from "../types";
import { withAutoHolidays } from "../utils/autoHolidays";
import { formatDate } from "../utils/date";
import {
  calculateMonthShifts,
  getInitialSelectedMonth,
  getMonthContextRange,
  getMonthRange,
  RATE_LINES,
  saveSelectedMonth,
  sumRateLineHours,
  type RateLineKey,
} from "../utils/monthSalary";
import {
  parseMertensPayslip,
  parseOfficeReport,
  type MertensPayslip,
  type OfficeReport,
  type OfficeTotals,
} from "../utils/parseReports";

const CONTRACT_CLEAR_LINES = new Set<RateLineKey>(["evening", "night", "holiday150"]);

// Hours closer than this are treated as equal (reports round to 0.01 per line).
const TOLERANCE = 0.05;
// Highlight only a clear underpayment, not rounding or a few minutes.
const HIGHLIGHT_HOURS = 0.5;

const LINE_NAMES: Record<RateLineKey, string> = {
  base: "שעות רגילות 100%",
  ot125: "שעות נוספות 125%",
  ot150: "שעות נוספות 150%",
  evening: "תוספת ערב 20%",
  night: "תוספת לילה 30%",
  holiday150: "תוספת שבת/חג 50%",
  holiday200: "כיפור/בחירות: עוד 50% (בתלוש: חג 100%)",
};

// Office report columns that match payslip lines.
const OFFICE_LINE: Partial<Record<RateLineKey, keyof OfficeTotals>> = {
  evening: "evening",
  night: "night",
  holiday150: "holiday",
};

const emptyOfficeTotals: OfficeTotals = { paid: 0, breakHours: 0, regular: 0, evening: 0, night: 0, holiday: 0 };

function monthKey(date: Date) {
  return formatDate(new Date(date.getFullYear(), date.getMonth(), 1));
}

function formatHours(value: number | undefined) {
  return value === undefined ? "—" : value.toFixed(2);
}

function NumberInput({ value, onChange }: { value: number | undefined; onChange: (value: number) => void }) {
  return (
    <input
      type="number"
      step="0.01"
      inputMode="decimal"
      dir="ltr"
      value={value ?? ""}
      onChange={(event) => onChange(Number(event.target.value) || 0)}
    />
  );
}

export function ComparePage() {
  const { user, loading } = useAuth();
  // Reload on a different user only: a session refresh gives a new user object and used to wipe unsaved uploads.
  const userId = user?.id;
  const [selectedMonth, setSelectedMonth] = useState(getInitialSelectedMonth);
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [baseRate, setBaseRate] = useState(60);
  const [manualHolidays, setManualHolidays] = useState<ManualHoliday[]>([]);
  const [office, setOffice] = useState<OfficeReport | null>(null);
  const [mertens, setMertens] = useState<MertensPayslip | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  // Inline editor in the daily table: the day being edited and its times.
  const [editing, setEditing] = useState<{ date: string; start: string; end: string; shift?: ShiftRecord } | null>(null);

  useEffect(() => {
    if (!userId || loading) {
      return;
    }

    let isActive = true;
    const { start, end } = getMonthContextRange(selectedMonth);
    setMessage("");

    Promise.all([fetchShifts(userId, start, end), fetchSettings(userId), fetchHolidays(userId), fetchPayReports(userId, monthKey(selectedMonth))])
      .then(([loadedShifts, settings, holidays, reports]) => {
        if (!isActive) {
          return;
        }

        setShifts(loadedShifts);
        setBaseRate(settings.base_rate);
        setManualHolidays(holidays.map((holiday) => ({ id: holiday.id, date: holiday.holiday_date, type: holiday.holiday_type ?? "full" })));
        setOffice((reports.find((report) => report.source === "office")?.data as OfficeReport | undefined) ?? null);
        setMertens((reports.find((report) => report.source === "mertens")?.data as MertensPayslip | undefined) ?? null);
      })
      .catch((error: unknown) => {
        if (isActive) {
          // Drop the previous month's reports, or Save would write them into this month.
          setOffice(null);
          setMertens(null);
          setMessage(formatSupabaseError(error, "לא ניתן לטעון את נתוני החודש"));
        }
      });

    return () => {
      isActive = false;
    };
  }, [loading, selectedMonth, userId]);

  useEffect(() => saveSelectedMonth(selectedMonth), [selectedMonth]);

  const { start: monthStart, end: monthEnd } = getMonthRange(selectedMonth);
  const shiftRows = useMemo(
    () =>
      calculateMonthShifts(
        shifts.filter((shift) => shift.shift_date >= monthStart && shift.shift_date <= monthEnd),
        shifts,
        baseRate,
        withAutoHolidays(manualHolidays, selectedMonth),
      ),
    [baseRate, manualHolidays, monthEnd, monthStart, selectedMonth, shifts],
  );
  const contractHours = sumRateLineHours(shiftRows.flatMap((row) => row.salary.breakdown));
  const selectedMonthLabel = monthKey(selectedMonth).slice(0, 7);

  async function handleUpload(file: File | undefined, source: "office" | "mertens") {
    if (!file) {
      return;
    }

    setMessage("");
    try {
      const rows = await extractPdfRows(file);
      const parsed = source === "office" ? parseOfficeReport(rows) : parseMertensPayslip(rows);

      if (!parsed) {
        setMessage("לא הצלחנו לקרוא את הקובץ. אפשר להזין את המספרים ידנית למטה.");
        if (source === "office" && !office) {
          setOffice({ days: [], totals: emptyOfficeTotals });
        }
        if (source === "mertens" && !mertens) {
          setMertens({ lines: {} });
        }
        return;
      }

      // Never keep a report of another month: saving it would overwrite this month's stored report.
      if (parsed.month && parsed.month !== selectedMonthLabel) {
        setMessage(`הקובץ הוא של ${parsed.month}, והחודש שנבחר הוא ${selectedMonthLabel}. עברו לחודש הנכון והעלו שוב.`);
        return;
      }

      if (source === "office") {
        setOffice(parsed as OfficeReport);
      } else {
        setMertens(parsed as MertensPayslip);
      }
    } catch {
      setMessage("לא הצלחנו לפתוח את הקובץ. אפשר להזין את המספרים ידנית למטה.");
    }
  }

  // Copies the office times into the site: one shift is corrected in place, a missing day is added.
  // Days with several shifts on either side are left for manual editing.
  async function handleSaveTimes(date: string, times: { start: string; end: string }, shift?: ShiftRecord) {
    if (!userId) {
      return;
    }

    setMessage("");
    try {
      await upsertShift(
        userId,
        shift
          ? { ...shift, start_time: times.start, end_time: times.end }
          : { shift_date: date, start_time: times.start, end_time: times.end, day_type: "work" },
      );
      const { start, end } = getMonthContextRange(selectedMonth);
      setShifts(await fetchShifts(userId, start, end));
      setEditing(null);
    } catch (error) {
      setMessage(formatSupabaseError(error, "לא ניתן לעדכן את המשמרת"));
    }
  }

  async function handleSave() {
    if (!user) {
      return;
    }

    setSaving(true);
    setMessage("");
    try {
      if (office) {
        await savePayReport(user.id, monthKey(selectedMonth), "office", office);
      }
      if (mertens) {
        await savePayReport(user.id, monthKey(selectedMonth), "mertens", mertens);
      }
      setMessage("נשמר");
    } catch (error) {
      setMessage(formatSupabaseError(error, "השמירה נכשלה"));
    } finally {
      setSaving(false);
    }
  }

  function setMertensHours(key: RateLineKey, hours: number) {
    setMertens((current) => {
      const lines = { ...(current?.lines ?? {}) };
      const line = lines[key];
      lines[key] = { hours, rate: line?.rate ?? 0, amount: line?.amount ?? 0 };
      return { ...(current ?? {}), lines };
    });
  }

  function setOfficeTotal(key: keyof OfficeTotals, value: number) {
    setOffice((current) => ({ days: current?.days ?? [], month: current?.month, totals: { ...(current?.totals ?? emptyOfficeTotals), [key]: value } }));
  }

  // The office deducts its 30-minute break from regular hours first, then from supplement hours. The break is
  // settled between the office and Mertens, so it is not an underpayment: deduct it from the contract hours too.
  const dayRows = (office?.days ?? []).map((officeDay) => {
    const date = `${selectedMonthLabel}-${String(officeDay.day).padStart(2, "0")}`;
    const ownRows = shiftRows.filter((row) => row.shift.shift_date === date);
    const ownItems = ownRows.flatMap((row) => row.salary.breakdown);
    const raw = sumRateLineHours(ownItems);
    let breakLeft = officeDay.breakHours;
    const take = (hours: number) => {
      const taken = Math.min(hours, breakLeft);
      breakLeft -= taken;
      return taken;
    };
    take(ownItems.filter((item) => item.base_category === "regular").reduce((sum, item) => sum + item.hours, 0));
    const deducted = { evening: take(raw.evening), night: take(raw.night), holiday150: take(raw.holiday150) };
    const own = {
      evening: raw.evening - deducted.evening,
      night: raw.night - deducted.night,
      holiday150: raw.holiday150 - deducted.holiday150,
    };
    const ownTimes = ownRows.map((row) => `${row.shift.start_time.slice(0, 5)}–${row.shift.end_time.slice(0, 5)}`).join(", ");
    const officeTimes = officeDay.ranges.map((range) => `${range.start}–${range.end}`).join(", ");
    const checks = {
      evening: own.evening - officeDay.evening,
      night: own.night - officeDay.night,
      holiday: own.holiday150 - officeDay.holiday,
    };
    const timesDiffer = ownTimes.replace(/\s/g, "") !== officeTimes.replace(/\s/g, "");
    return { date, own, deducted, ownRows, ownTimes, officeDay, officeTimes, checks, timesDiffer };
  });
  const breakDeducted = dayRows.reduce(
    (sum, row) => ({
      evening: sum.evening + row.deducted.evening,
      night: sum.night + row.deducted.night,
      holiday150: sum.holiday150 + row.deducted.holiday150,
    }),
    { evening: 0, night: 0, holiday150: 0 },
  );

  // The first check: every hour worked is paid. Paid hours = 100% + 125% + 150% lines of the payslip.
  const siteWorkedHours = shiftRows
    .filter((row) => row.shift.day_type === "work")
    .reduce((sum, row) => sum + row.salary.breakdown.reduce((rowSum, item) => rowSum + item.hours, 0), 0);
  const officeWorkedHours = office?.days.length ? office.totals.paid + office.totals.breakHours : undefined;
  const paidHours = mertens
    ? (mertens.lines.base?.hours ?? 0) + (mertens.lines.ot125?.hours ?? 0) + (mertens.lines.ot150?.hours ?? 0)
    : undefined;
  const leaveDays = mertens?.paidDays !== undefined && mertens.workedDays !== undefined ? mertens.paidDays - mertens.workedDays : 0;
  const workedHours = Math.max(siteWorkedHours, mertens?.workedHours ?? 0, officeWorkedHours ?? 0);
  const unpaidHours = paidHours !== undefined && leaveDays === 0 ? workedHours - paidHours : 0;

  const lineRows = RATE_LINES.map((line) => {
    const contract = contractHours[line.key] - (line.key in breakDeducted ? breakDeducted[line.key as keyof typeof breakDeducted] : 0);
    const paid = mertens ? mertens.lines[line.key]?.hours ?? 0 : undefined;
    const officeKey = OFFICE_LINE[line.key];
    const officeHours = office && officeKey ? office.totals[officeKey] : undefined;
    const missingHours = paid === undefined ? 0 : contract - paid;
    return { line, contract, paid, officeHours, missingHours, missingAmount: missingHours * baseRate * line.multiplier };
  });
  // Only shift supplements have clear contract rules (time windows). Mertens' overtime and holiday lines follow
  // rules we do not fully know, so they are shown but not added to the total.
  const totalMissing = lineRows
    .filter((row) => CONTRACT_CLEAR_LINES.has(row.line.key))
    .reduce((sum, row) => sum + row.missingAmount, 0);


  return (
    <div className="stack">
      <MonthSelector value={selectedMonth} onChange={setSelectedMonth} />

      <div className="card stack">
        <h2 className="compare-title">העלאת מסמכים</h2>
        <div className="upload-grid">
          <label className="upload-box">
            <span>דו"ח פיצול (משרד)</span>
            <span className="upload-button">בחירת קובץ PDF</span>
            <input className="visually-hidden" type="file" accept="application/pdf" onChange={(event) => {
                void handleUpload(event.target.files?.[0], "office");
                // Lets the same file be picked again later.
                event.target.value = "";
              }} />
            <span className="muted">{office ? `✓ ${office.days.length} ימים` : "לא הועלה"}</span>
          </label>
          <label className="upload-box">
            <span>תלוש מרטנס</span>
            <span className="upload-button">בחירת קובץ PDF</span>
            <input className="visually-hidden" type="file" accept="application/pdf" onChange={(event) => {
                void handleUpload(event.target.files?.[0], "mertens");
                // Lets the same file be picked again later.
                event.target.value = "";
              }} />
            <span className="muted">{mertens ? "✓ נטען" : "לא הועלה"}</span>
          </label>
        </div>
        <div className="row wrap">
          {!office ? (
            <button type="button" className="ghost-button" onClick={() => setOffice({ days: [], totals: emptyOfficeTotals })}>
              הזנה ידנית - משרד
            </button>
          ) : null}
          {!mertens ? (
            <button type="button" className="ghost-button" onClick={() => setMertens({ lines: {} })}>
              הזנה ידנית - תלוש
            </button>
          ) : null}
          {office || mertens ? (
            <button type="button" onClick={() => void handleSave()} disabled={saving}>
              {saving ? "שומר..." : "שמירה"}
            </button>
          ) : null}
        </div>
        {message ? <div className="status-banner">{message}</div> : null}
      </div>

      {mertens ? (
        <div className="card stack">
          <h2 className="compare-title">בדיקת שעות: האם שולמו כל השעות שעבדת?</h2>
          <div className="table-scroll">
            <table className="compare-table">
              <tbody>
                <tr>
                  <td>שעות עבודה אצלי (באתר)</td>
                  <td className="num">{siteWorkedHours.toFixed(2)}</td>
                </tr>
                {officeWorkedHours !== undefined ? (
                  <tr>
                    <td>שעות עבודה בדו״ח המשרד (כולל הפסקה)</td>
                    <td className="num">{officeWorkedHours.toFixed(2)}</td>
                  </tr>
                ) : null}
                {mertens.workedHours !== undefined ? (
                  <tr>
                    <td>שעות עבודה בפועל לפי התלוש (1083)</td>
                    <td className="num">{mertens.workedHours.toFixed(2)}</td>
                  </tr>
                ) : null}
                <tr>
                  <td>שעות ששולמו בתלוש (100% + 125% + 150%)</td>
                  <td className="num">{paidHours!.toFixed(2)}</td>
                </tr>
                {leaveDays > 0 ? (
                  <tr>
                    <td>ימי חופש/מחלה ששולמו (ימים בתשלום פחות ימי עבודה)</td>
                    <td className="num">{leaveDays}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {leaveDays > 0 ? (
            <p className="muted">
              החודש שולמו גם {leaveDays} ימי חופש/מחלה, לכן אי אפשר להשוות ישירות. שולמו {(paidHours! - workedHours).toFixed(2)} שעות מעבר
              לשעות העבודה.
            </p>
          ) : unpaidHours > TOLERANCE ? (
            <div className="warning-banner">
              שולמו {unpaidHours.toFixed(2)} שעות פחות ממה שעבדת (לפחות ₪{(unpaidHours * baseRate).toFixed(2)}).
            </div>
          ) : (
            <p className="muted">כל שעות העבודה שולמו.</p>
          )}
        </div>
      ) : null}

      <div className="card stack">
        <h2 className="compare-title">השוואה חודשית (שעות)</h2>
        <div className="table-scroll">
          <table className="compare-table">
            <thead>
              <tr>
                <th>רכיב</th>
                <th>לפי חוזה</th>
                <th>משרד</th>
                <th>תלוש מרטנס</th>
                <th>חסר (שעות)</th>
                <th>חסר (₪)</th>
              </tr>
            </thead>
            <tbody>
              {lineRows.map((row) => (
                <tr
                  key={row.line.key}
                  className={
                    !CONTRACT_CLEAR_LINES.has(row.line.key) ? "row-info" : row.missingHours >= HIGHLIGHT_HOURS ? "diff-bad" : ""
                  }
                >
                  <td>
                    {LINE_NAMES[row.line.key]}
                    {CONTRACT_CLEAR_LINES.has(row.line.key) ? "" : " *"}
                  </td>
                  <td dir="ltr">{formatHours(row.contract)}</td>
                  <td dir="ltr">
                    {office && OFFICE_LINE[row.line.key] ? (
                      <NumberInput value={row.officeHours} onChange={(value) => setOfficeTotal(OFFICE_LINE[row.line.key]!, value)} />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td dir="ltr">{mertens ? <NumberInput value={row.paid} onChange={(value) => setMertensHours(row.line.key, value)} /> : "—"}</td>
                  <td dir="ltr">{row.paid === undefined ? "—" : row.missingHours.toFixed(2)}</td>
                  <td dir="ltr">{row.paid === undefined ? "—" : `₪${row.missingAmount.toFixed(2)}`}</td>
                </tr>
              ))}
            </tbody>
            {mertens ? (
              <tfoot>
                <tr>
                  <td colSpan={5}>{totalMissing >= 0 ? "סה״כ חסר בתוספות משמרת (20/30/50%)" : "תוספות משמרת: שולם יותר מהחוזה"}</td>
                  <td dir="ltr">₪{Math.abs(totalMissing).toFixed(2)}</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
        <p className="muted">
          חיובי = שולם פחות מהחוזה. שעות החוזה מוצגות אחרי ניכוי ההפסקה כמו בדו״ח המשרד. הסה״כ כולל רק תוספות משמרת, שהכללים שלהן ברורים בחוזה. שעות נוספות ותוספת חג
          מחושבות אצל מרטנס בכללים שלא ידועים לנו במלואם, לכן מוצגות להשוואה בלבד. שעות רגילות בתלוש כוללות גם ימי
          חופשה ומחלה.
        </p>
      </div>

      {dayRows.length ? (
        <div className="card stack">
          <h2 className="compare-title">השוואה יומית מול דו"ח המשרד</h2>
          <div className="table-scroll">
            <table className="compare-table">
              <thead>
                <tr>
                  <th>תאריך</th>
                  <th>שעות אצלי</th>
                  <th>שעות במשרד</th>
                  <th>ערב 20% (חוזה / משרד)</th>
                  <th>לילה 30% (חוזה / משרד)</th>
                  <th>שבת/חג (חוזה / משרד)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {dayRows.map((row) => (
                  <Fragment key={row.date}>
                    <tr>
                    <td dir="ltr">{row.date.slice(8)}/{row.date.slice(5, 7)}</td>
                    <td dir="ltr" className={row.timesDiffer ? "cell-bad" : ""}>{row.ownTimes || "אין משמרת"}</td>
                    <td dir="ltr" className={row.timesDiffer ? "cell-bad" : ""}>{row.officeTimes}</td>
                    <td dir="ltr" className={row.checks.evening >= HIGHLIGHT_HOURS ? "cell-bad" : ""}>
                      {row.own.evening.toFixed(2)} / {row.officeDay.evening.toFixed(2)}
                    </td>
                    <td dir="ltr" className={row.checks.night >= HIGHLIGHT_HOURS ? "cell-bad" : ""}>
                      {row.own.night.toFixed(2)} / {row.officeDay.night.toFixed(2)}
                    </td>
                    <td dir="ltr" className={row.checks.holiday >= HIGHLIGHT_HOURS ? "cell-bad" : ""}>
                      {row.own.holiday150.toFixed(2)} / {row.officeDay.holiday.toFixed(2)}
                    </td>
                    <td>
                      {row.ownRows.length <= 1 && editing?.date !== row.date ? (
                        <button
                          type="button"
                          className="ghost-button small"
                          onClick={() => {
                            const officeRange = row.officeDay.ranges[0];
                            const shift = row.ownRows[0]?.shift;
                            setEditing({
                              date: row.date,
                              // Start from the office times: they are usually the right ones.
                              start: officeRange?.start ?? shift?.start_time.slice(0, 5) ?? "",
                              end: officeRange?.end ?? shift?.end_time.slice(0, 5) ?? "",
                              shift,
                            });
                          }}
                        >
                          {row.ownRows.length ? "עריכה" : "הוספה"}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                  {editing?.date === row.date ? (
                    <tr>
                      <td colSpan={7}>
                        <form
                          className="inline-edit"
                          onSubmit={(event) => {
                            event.preventDefault();
                            if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(editing.start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(editing.end)) {
                              setMessage("הזינו שעה בפורמט 00:00");
                              return;
                            }
                            void handleSaveTimes(editing.date, { start: editing.start, end: editing.end }, editing.shift);
                          }}
                        >
                          <span className="muted num">
                            {row.date.slice(8)}/{row.date.slice(5, 7)}
                          </span>
                          <TimeInput value={editing.start} onChange={(value) => setEditing({ ...editing, start: value })} />
                          <TimeInput value={editing.end} onChange={(value) => setEditing({ ...editing, end: value })} />
                          <button type="submit" className="small">
                            שמירה
                          </button>
                          <button type="button" className="ghost-button small" onClick={() => setEditing(null)}>
                            ביטול
                          </button>
                        </form>
                      </td>
                    </tr>
                  ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">אדום = במשרד רשום פחות ממה שמגיע לפי החוזה, או שהשעות שונות ממה שהזנתם.</p>
        </div>
      ) : null}
    </div>
  );
}
