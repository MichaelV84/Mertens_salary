import { describe, expect, it } from "vitest";
import { calculateSalary } from "./calculateSalary";
import { combineDateAndTime } from "./date";

describe("calculateSalary", () => {
  it("calculates regular daytime shift", () => {
    const result = calculateSalary(
      new Date("2026-01-12T08:00:00"),
      new Date("2026-01-12T16:00:00"),
      { baseRate: 60 },
    );

    expect(result.total).toBe(480);
    expect(result.breakdown).toHaveLength(1);
    expect(result.breakdown[0].rate).toBe(60);
  });

  it("splits shift across day and evening rates", () => {
    const result = calculateSalary(
      new Date("2026-01-12T15:00:00"),
      new Date("2026-01-12T18:00:00"),
      { baseRate: 60 },
    );

    expect(result.breakdown).toHaveLength(2);
    expect(result.total).toBe(204);
  });

  it("applies overtime inside a regular shift", () => {
    const result = calculateSalary(
      new Date("2026-01-12T07:30:00"),
      new Date("2026-01-12T19:30:00"),
      { baseRate: 60 },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([60, 72, 87, 102]);
    expect(result.total).toBe(822);
  });

  it("stacks overtime on top of the shabbat supplement", () => {
    const result = calculateSalary(
      new Date("2026-01-16T16:30:00"),
      new Date("2026-01-17T23:30:00"),
      { baseRate: 60 },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([90, 105, 120]);
    expect(result.total).toBe(3480);
  });

  it("treats a shift crossing midnight as a 7-hour night shift", () => {
    const result = calculateSalary(
      new Date("2026-01-12T22:00:00"),
      new Date("2026-01-13T06:00:00"),
      { baseRate: 60 },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([72, 78, 93]);
    expect(result.total).toBe(627);
  });

  it("stacks overtime on top of a manual full holiday", () => {
    const result = calculateSalary(
      new Date("2026-01-14T08:00:00"),
      new Date("2026-01-14T20:00:00"),
      { baseRate: 60, manualHolidays: [{ date: "2026-01-14", type: "full" }] },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([90, 105, 120]);
    expect(result.total).toBe(1140);
  });

  it("treats manual holiday eve like Friday evening and keeps regular hours before 16:00", () => {
    const result = calculateSalary(
      new Date("2026-01-14T15:00:00"),
      new Date("2026-01-14T18:00:00"),
      { baseRate: 60, manualHolidays: [{ date: "2026-01-14", type: "eve" }] },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([60, 90]);
    expect(result.total).toBe(240);
  });

  it("treats the day after manual holiday eve like a full holiday", () => {
    const result = calculateSalary(
      new Date("2026-01-15T08:00:00"),
      new Date("2026-01-15T20:00:00"),
      { baseRate: 60, manualHolidays: [{ date: "2026-01-14", type: "eve" }] },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([90, 105, 120]);
    expect(result.total).toBe(1140);
  });

  it("treats manual full holiday like Saturday through the next morning", () => {
    const result = calculateSalary(
      new Date("2026-01-15T23:00:00"),
      new Date("2026-01-16T08:00:00"),
      { baseRate: 60, manualHolidays: [{ date: "2026-01-15", type: "full" }] },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([90, 105, 75]);
    expect(result.total).toBe(825);
  });

  it("treats yom kippur eve like Friday timing but pays 200% after 16:00", () => {
    const result = calculateSalary(
      new Date("2026-01-14T15:00:00"),
      new Date("2026-01-14T18:00:00"),
      { baseRate: 60, manualHolidays: [{ date: "2026-01-14", type: "yom_kippur_eve" }] },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([60, 120]);
    expect(result.total).toBe(300);
  });

  it("treats the day after yom kippur eve like a full 200% holiday", () => {
    const result = calculateSalary(
      new Date("2026-01-15T08:00:00"),
      new Date("2026-01-15T20:00:00"),
      { baseRate: 60, manualHolidays: [{ date: "2026-01-14", type: "yom_kippur_eve" }] },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([120, 135, 150]);
    expect(result.total).toBe(1500);
  });

  it("treats yom kippur full like Saturday timing through the next morning at 200%", () => {
    const result = calculateSalary(
      new Date("2026-01-15T23:00:00"),
      new Date("2026-01-16T08:00:00"),
      { baseRate: 60, manualHolidays: [{ date: "2026-01-15", type: "yom_kippur_full" }] },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([120, 135, 75]);
    expect(result.total).toBe(1080);
  });

  it("does not continue overtime from a previous separate shift", () => {
    const nightShift = calculateSalary(
      new Date("2026-01-12T22:00:00"),
      new Date("2026-01-13T06:00:00"),
      { baseRate: 60 },
    );
    const nextShift = calculateSalary(
      new Date("2026-01-13T07:30:00"),
      new Date("2026-01-13T16:30:00"),
      { baseRate: 60 },
    );

    expect(nightShift.total).toBe(627);
    expect(nextShift.breakdown.every((item) => item.rate < 90)).toBe(true);
  });

  it("parses Supabase time values with seconds", () => {
    const result = calculateSalary(
      combineDateAndTime("2026-01-12", "07:30:00"),
      combineDateAndTime("2026-01-12", "16:00:00"),
      { baseRate: 60 },
    );

    expect(result.total).toBe(510);
  });

  it("continues overtime across shifts on the same regular work day", () => {
    const firstShift = calculateSalary(
      new Date("2026-01-12T07:00:00"),
      new Date("2026-01-12T18:00:00"),
      { baseRate: 60 },
    );
    const secondShift = calculateSalary(
      new Date("2026-01-12T18:00:00"),
      new Date("2026-01-12T20:00:00"),
      { baseRate: 60, elapsedHoursOffset: 11 },
    );

    expect(firstShift.breakdown.some((item) => item.rate === 87)).toBe(true);
    expect(secondShift.breakdown.every((item) => item.rate === 102)).toBe(true);
  });

  it("stacks night supplement on top of first overtime", () => {
    const result = calculateSalary(
      new Date("2026-01-13T00:00:00"),
      new Date("2026-01-13T01:00:00"),
      { baseRate: 60, elapsedHoursOffset: 9 },
    );

    expect(result.breakdown).toHaveLength(1);
    expect(result.breakdown[0].rate).toBe(93);
  });

  it("labels both overtime and evening supplement", () => {
    const result = calculateSalary(
      new Date("2026-01-12T18:00:00"),
      new Date("2026-01-12T19:00:00"),
      { baseRate: 60, elapsedHoursOffset: 9 },
    );

    expect(result.breakdown).toHaveLength(1);
    expect(result.breakdown[0].rate).toBe(87);
    expect(result.breakdown[0].type).toContain("125%");
    expect(result.breakdown[0].type).toContain("+20%");
  });

  it("pays the night supplement for morning hours before 07:30", () => {
    const result = calculateSalary(
      new Date("2026-01-12T06:30:00"),
      new Date("2026-01-12T15:30:00"),
      { baseRate: 60 },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([78, 60]);
    expect(result.total).toBe(558);
  });

  it("matches a real night shift (21:00-07:00)", () => {
    const result = calculateSalary(
      combineDateAndTime("2030-01-06", "21:00"),
      combineDateAndTime("2030-01-06", "07:00"),
      { baseRate: 60 },
    );

    expect(result.breakdown.map((item) => item.rate)).toEqual([72, 78, 93, 108]);
    expect(result.total).toBeCloseTo(805.4, 1);
  });

  it("pays vacation day as flat base hours", () => {
    const result = calculateSalary(
      new Date("2026-01-12T07:30:00"),
      new Date("2026-01-12T16:30:00"),
      { baseRate: 60, dayType: "off" },
    );

    expect(result.total).toBe(540);
    expect(result.breakdown).toEqual([
      {
        hours: 9,
        rate: 60,
        amount: 540,
        type: "יום חופש 100%",
      },
    ]);
  });

  it("does not pay first sick day and pays sick day from the second consecutive day", () => {
    const firstSickDay = calculateSalary(
      new Date("2026-01-12T07:30:00"),
      new Date("2026-01-12T16:30:00"),
      { baseRate: 60, dayType: "sick", isPaidSickDay: false },
    );
    const secondSickDay = calculateSalary(
      new Date("2026-01-13T07:30:00"),
      new Date("2026-01-13T16:30:00"),
      { baseRate: 60, dayType: "sick", isPaidSickDay: true },
    );

    expect(firstSickDay.total).toBe(0);
    expect(secondSickDay.total).toBe(540);
  });
  it("pays a Sunday morning shift before 07:30 as night, not Shabbat", () => {
    const result = calculateSalary(combineDateAndTime("2030-01-06", "06:30"), combineDateAndTime("2030-01-06", "15:00"), { baseRate: 60 });

    expect(result.breakdown.map((item) => item.base_category)).toEqual(["night", "regular"]);
  });

  it("keeps a Saturday night shift at the Shabbat rate after midnight", () => {
    const result = calculateSalary(combineDateAndTime("2030-01-05", "19:00"), combineDateAndTime("2030-01-05", "05:00"), { baseRate: 60 });

    expect(result.breakdown.every((item) => item.base_category === "holiday_150")).toBe(true);
  });

  it("does not extend a holiday into the next morning for a shift that starts that morning", () => {
    const result = calculateSalary(new Date("2026-01-16T06:30:00"), new Date("2026-01-16T15:00:00"), {
      baseRate: 60,
      manualHolidays: [{ date: "2026-01-15", type: "full" }],
    });

    expect(result.breakdown[0].base_category).toBe("night");
  });
  it("splits shifts correctly on the 25-hour day when clocks go back (25/10/2026)", () => {
    const evening = calculateSalary(combineDateAndTime("2026-10-25", "14:56"), combineDateAndTime("2026-10-25", "23:02"), { baseRate: 60 });
    const overMidnight = calculateSalary(combineDateAndTime("2026-10-25", "20:00"), combineDateAndTime("2026-10-26", "02:00"), { baseRate: 60 });

    // An 8-hour evening shift is not a night shift and has no overtime.
    expect(evening.breakdown.every((item) => item.overtime_category === "none")).toBe(true);
    expect(overMidnight.breakdown.map((item) => [item.base_category, item.hours])).toEqual([
      ["evening", 4],
      ["night", 2],
    ]);
  });
});
