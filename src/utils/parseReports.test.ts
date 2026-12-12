import { describe, expect, it } from "vitest";
import sample from "./__fixtures__/reports-sample.json";
import { parseMertensPayslip, parseOfficeReport, type TextRow } from "./parseReports";

// Made-up reports with the real PDF layout (column positions as pdf.js reads them). No real person's data.
const office = sample.office as TextRow[];
const payslip = sample.payslip as TextRow[];

describe("parseOfficeReport", () => {
  it("reads month, worked days and totals", () => {
    const report = parseOfficeReport(office)!;

    expect(report.month).toBe("2030-01");
    expect(report.totals).toEqual({ paid: 33, breakHours: 1, regular: 8, evening: 6.5, night: 7, holiday: 11.5 });
    // The absence day (no times) is left out.
    expect(report.days.map((day) => day.day)).toEqual([6, 8, 11]);
    expect(report.days[0]).toEqual({
      day: 6,
      ranges: [{ start: "21:00", end: "07:00" }],
      paid: 9.5,
      breakHours: 0.5,
      regular: 0,
      evening: 2.5,
      night: 7,
      holiday: 0,
    });
  });

  it("joins a split day into one entry", () => {
    const day8 = parseOfficeReport(office)!.days.find((day) => day.day === 8)!;

    expect(day8.ranges).toEqual([
      { start: "08:00", end: "17:00" },
      { start: "19:00", end: "22:00" },
    ]);
    expect(day8.evening).toBe(4);
  });

  it("day columns add up to the report totals", () => {
    const report = parseOfficeReport(office)!;
    const sum = (key: "evening" | "night" | "holiday") => report.days.reduce((total, day) => total + day[key], 0);

    expect(sum("evening")).toBeCloseTo(report.totals.evening, 2);
    expect(sum("night")).toBeCloseTo(report.totals.night, 2);
    expect(sum("holiday")).toBeCloseTo(report.totals.holiday, 2);
  });

  it("rejects something that is not an office report", () => {
    expect(parseOfficeReport(payslip)).toBeNull();
  });
});

describe("parseMertensPayslip", () => {
  it("reads every hour line, travel and gross", () => {
    const result = parseMertensPayslip(payslip)!;

    expect(result.month).toBe("2030-01");
    expect(result.gross).toBe(6432.5);
    expect(result.travel).toBe(300);
    expect(result.lines).toEqual({
      base: { hours: 100, rate: 0, amount: 5000 },
      holiday150: { hours: 11.5, rate: 25, amount: 287.5 },
      evening: { hours: 6.5, rate: 10, amount: 65 },
      night: { hours: 7, rate: 15, amount: 105 },
      holiday200: { hours: 4, rate: 50, amount: 200 },
      ot150: { hours: 3, rate: 75, amount: 225 },
      ot125: { hours: 4, rate: 62.5, amount: 250 },
    });
  });

  it("line amounts add up to the gross", () => {
    const result = parseMertensPayslip(payslip)!;
    const lines = Object.values(result.lines).reduce((total, line) => total + line.amount, 0);

    expect(lines + (result.travel ?? 0)).toBeCloseTo(result.gross!, 2);
  });

  it("reads the attendance the payslip records (worked days, hours, paid days)", () => {
    const result = parseMertensPayslip(payslip)!;

    expect(result.workedDays).toBe(3);
    expect(result.workedHours).toBe(34);
    expect(result.paidDays).toBe(3);
  });

  it("rejects something that is not a payslip", () => {
    expect(parseMertensPayslip(office)).toBeNull();
  });
});
