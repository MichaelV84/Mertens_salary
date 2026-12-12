import type { RateLineKey } from "./monthSalary";

/** One text fragment of a PDF line; x is the left edge in PDF points. */
export interface TextCell {
  x: number;
  text: string;
}

/** Cells of one visual line, sorted left to right. Lines go top to bottom. */
export type TextRow = TextCell[];

export interface OfficeDay {
  day: number;
  ranges: { start: string; end: string }[];
  paid: number;
  breakHours: number;
  regular: number;
  evening: number;
  night: number;
  holiday: number;
}

export interface OfficeTotals {
  paid: number;
  breakHours: number;
  regular: number;
  evening: number;
  night: number;
  holiday: number;
}

export interface OfficeReport {
  month?: string;
  days: OfficeDay[];
  totals: OfficeTotals;
}

export interface PayslipLine {
  hours: number;
  rate: number;
  amount: number;
}

export interface MertensPayslip {
  month?: string;
  lines: Partial<Record<RateLineKey, PayslipLine>>;
  travel?: number;
  gross?: number;
  /** Attendance the payslip itself records: codes 1082 (days worked), 1083 (hours worked), 1084 (days paid). */
  workedDays?: number;
  workedHours?: number;
  paidDays?: number;
}

const HEBREW_MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];

export const PAYSLIP_CODES: Record<string, RateLineKey> = {
  "954": "base",
  "1126": "ot125",
  "1116": "ot150",
  "1052": "evening",
  "1054": "night",
  "1050": "holiday150",
  "1100": "holiday200",
};

const TRAVEL_CODE = "1402";

const ATTENDANCE_CODES = { "1082": "workedDays", "1083": "workedHours", "1084": "paidDays" } as const;

function parseNumber(text: string) {
  const value = Number(text.replace(/,/g, ""));
  return Number.isFinite(value) ? value : null;
}

function isNumberCell(cell: TextCell) {
  return /^-?[\d,]+(\.\d+)?$/.test(cell.text.trim());
}

function numberIn(row: TextRow, minX: number, maxX: number) {
  const cell = row.find((item) => item.x >= minX && item.x < maxX && isNumberCell(item));
  return cell ? parseNumber(cell.text) ?? 0 : 0;
}

function rowText(row: TextRow) {
  return row.map((cell) => cell.text).join(" ");
}

// shortcut: column positions are fixed for the current report layouts; update them if the office or Mertens change the PDF format.
const OFFICE_COLUMNS = {
  day: [555, 585],
  start: [515, 550],
  end: [490, 515],
  total: [420, 455],
  paid: [390, 420],
  breakHours: [360, 390],
  regular: [320, 360],
  evening: [280, 320],
  night: [240, 280],
  holiday: [200, 240],
} as const;

const TIME_PATTERN = /^\d{2}:\d{2}$/;

function timeIn(row: TextRow, [minX, maxX]: readonly [number, number]) {
  return row.find((cell) => cell.x >= minX && cell.x < maxX && TIME_PATTERN.test(cell.text.trim()))?.text.trim();
}

function officeNumbers(row: TextRow) {
  const read = (key: keyof typeof OFFICE_COLUMNS) => numberIn(row, OFFICE_COLUMNS[key][0], OFFICE_COLUMNS[key][1]);
  return {
    paid: read("paid"),
    breakHours: read("breakHours"),
    regular: read("regular"),
    evening: read("evening"),
    night: read("night"),
    holiday: read("holiday"),
  };
}

/** Parses the office report (דו"ח פיצול). Returns null when it does not look like one. */
export function parseOfficeReport(rows: TextRow[]): OfficeReport | null {
  let month: string | undefined;
  let totals: OfficeTotals | null = null;
  const days: OfficeDay[] = [];
  let currentDay: OfficeDay | null = null;

  for (const row of rows) {
    const text = rowText(row);
    const period = text.match(/(\d{2})\s*\/\s*(\d{4})/);
    if (!month && text.includes("לתקופה") && period) {
      month = `${period[2]}-${period[1]}`;
    }

    if (text.includes("סה") && text.includes("שעות") && row.some(isNumberCell)) {
      if (!totals) {
        totals = officeNumbers(row);
      }
      currentDay = null;
      continue;
    }

    if (totals) {
      continue;
    }

    const dayCell = row.find(
      (cell) => cell.x >= OFFICE_COLUMNS.day[0] && cell.x < OFFICE_COLUMNS.day[1] && /^\d{2}$/.test(cell.text.trim()),
    );
    const start = timeIn(row, OFFICE_COLUMNS.start);
    const end = timeIn(row, OFFICE_COLUMNS.end);

    if (dayCell) {
      currentDay = { day: Number(dayCell.text), ranges: [], ...officeNumbers(row) };
      days.push(currentDay);
    } else if (currentDay) {
      // A second in/out pair of the same day is printed on its own line.
      const extra = officeNumbers(row);
      for (const key of Object.keys(extra) as (keyof typeof extra)[]) {
        currentDay[key] += extra[key];
      }
    }

    if (currentDay && start && end) {
      currentDay.ranges.push({ start, end });
    }
  }

  const workedDays = days.filter((day) => day.ranges.length > 0);
  if (!totals || workedDays.length === 0) {
    return null;
  }

  return { month, days: workedDays, totals };
}

// shortcut: column positions are fixed for the current Malam payslip layout; update them if the format changes.
const PAYSLIP_COLUMNS = {
  code: [385, 415],
  hours: [270, 310],
  rate: [235, 270],
  amount: [100, 150],
  attendanceCode: [560, 600],
  attendanceValue: [470, 515],
} as const;

/** Parses the Mertens payslip (תלוש). Returns null when no salary line was found. */
export function parseMertensPayslip(rows: TextRow[]): MertensPayslip | null {
  const result: MertensPayslip = { lines: {} };

  for (const row of rows) {
    const text = rowText(row);
    const monthMatch = text.match(new RegExp(`(${HEBREW_MONTHS.join("|")})\\s+(\\d{4})`));
    if (!result.month && monthMatch) {
      result.month = `${monthMatch[2]}-${String(HEBREW_MONTHS.indexOf(monthMatch[1]) + 1).padStart(2, "0")}`;
    }

    if (result.gross === undefined && text.includes("ברוטו שוטף")) {
      const grossCell = row.find(isNumberCell);
      result.gross = grossCell ? parseNumber(grossCell.text) ?? undefined : undefined;
    }

    // Attendance block in the side column: "<value> <name> <code>".
    const attendanceCell = row.find(
      (cell) => cell.x >= PAYSLIP_COLUMNS.attendanceCode[0] && cell.text.trim() in ATTENDANCE_CODES,
    );
    if (attendanceCell) {
      const key = ATTENDANCE_CODES[attendanceCell.text.trim() as keyof typeof ATTENDANCE_CODES];
      result[key] = numberIn(row, PAYSLIP_COLUMNS.attendanceValue[0], PAYSLIP_COLUMNS.attendanceValue[1]);
    }

    const codeCell = row.find(
      (cell) => cell.x >= PAYSLIP_COLUMNS.code[0] && cell.x < PAYSLIP_COLUMNS.code[1] && /^\d{3,4}$/.test(cell.text.trim()),
    );
    if (!codeCell) {
      continue;
    }

    const code = codeCell.text.trim();
    const amount = numberIn(row, PAYSLIP_COLUMNS.amount[0], PAYSLIP_COLUMNS.amount[1]);

    if (code === TRAVEL_CODE) {
      result.travel = amount;
      continue;
    }

    const key = PAYSLIP_CODES[code];
    if (key && !result.lines[key]) {
      result.lines[key] = {
        hours: numberIn(row, PAYSLIP_COLUMNS.hours[0], PAYSLIP_COLUMNS.hours[1]),
        rate: numberIn(row, PAYSLIP_COLUMNS.rate[0], PAYSLIP_COLUMNS.rate[1]),
        amount,
      };
    }
  }

  return result.lines.base ? result : null;
}
