import { describe, expect, it } from "vitest";
import { StudyRecord } from "./study-record.js";

const eligibilityModule = {
  eligibilityCriteria: "Inclusion Criteria:\n\n* Adults with asthma",
  sex: "ALL",
  minimumAge: "18 Years",
  maximumAge: "75 Years",
  stdAges: ["ADULT", "OLDER_ADULT"],
};

const protocolSection = {
  identificationModule: { nctId: "NCT00000000", briefTitle: "An example study" },
  statusModule: {
    overallStatus: "RECRUITING",
    lastUpdatePostDateStruct: { date: "2026-01-31" },
  },
  conditionsModule: { conditions: ["Asthma"] },
  eligibilityModule,
};

describe("StudyRecord", () => {
  it("accepts a record with every field", () => {
    expect(StudyRecord.parse({ protocolSection })).toEqual({ protocolSection });
  });

  it("accepts a record without age limits", () => {
    const { minimumAge: _min, maximumAge: _max, ...withoutAges } = eligibilityModule;
    const record = { protocolSection: { ...protocolSection, eligibilityModule: withoutAges } };
    expect(StudyRecord.parse(record)).toEqual(record);
  });

  it("drops the fields that we do not use", () => {
    const raw = { protocolSection: { ...protocolSection, designModule: {} }, hasResults: false };
    expect(StudyRecord.parse(raw)).toEqual({ protocolSection });
  });

  it.each([
    { name: "no criteria", change: { eligibilityCriteria: undefined } },
    { name: "an unknown sex", change: { sex: "OTHER" } },
  ])("refuses a record with $name", ({ change }) => {
    const changed = { ...eligibilityModule, ...change };
    const raw = { protocolSection: { ...protocolSection, eligibilityModule: changed } };
    expect(StudyRecord.safeParse(raw).success).toBe(false);
  });
});
