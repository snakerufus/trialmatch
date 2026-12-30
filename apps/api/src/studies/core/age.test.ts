import { describe, expect, it } from "vitest";
import { ageToYears } from "./age.js";

describe("ageToYears", () => {
  it.each([
    { text: "18 Years", years: 18 },
    { text: "1 Year", years: 1 },
    { text: "6 Months", years: 0.5 },
    { text: "1 Month", years: 1 / 12 },
    { text: "2 Weeks", years: 14 / 365.25 },
    { text: "28 Days", years: 28 / 365.25 },
    { text: "12 Hours", years: 0.5 / 365.25 },
    { text: "0 Days", years: 0 },
    { text: " 18 Years ", years: 18 },
  ])("converts $text to years", ({ text, years }) => {
    // The default of 2 decimals would accept a wrong result for ages of hours or days.
    expect(ageToYears(text)).toBeCloseTo(years, 10);
  });

  it.each([
    { text: "N/A" },
    { text: "" },
    { text: "   " },
    { text: "18" },
    { text: "Years" },
    { text: "-1 Years" },
    { text: "18.5 Years" },
    { text: "18 Years old" },
    { text: "10 Decades" },
    { text: "18 years" },
    { text: "18  Years" },
  ])("returns null for $text", ({ text }) => {
    expect(ageToYears(text)).toBeNull();
  });
});
