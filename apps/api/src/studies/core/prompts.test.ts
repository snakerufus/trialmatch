import { describe, expect, it } from "vitest";
import { buildExtractionPrompt } from "./prompts.js";
import type { StudyRecord } from "./study-record.js";

type Ages = { minimumAge?: string; maximumAge?: string };

function recordWith(ages: Ages): StudyRecord {
  return {
    protocolSection: {
      identificationModule: { nctId: "NCT00000000", briefTitle: "An example study" },
      statusModule: {
        overallStatus: "RECRUITING",
        lastUpdatePostDateStruct: { date: "2026-01-31" },
      },
      conditionsModule: { conditions: ["Asthma", "Allergy, seasonal"] },
      eligibilityModule: {
        eligibilityCriteria: "Inclusion Criteria:\n\n* Asthma\n\nExclusion Criteria:\n\n* Smoker",
        sex: "FEMALE",
        stdAges: ["CHILD"],
        ...ages,
      },
    },
  };
}

describe("buildExtractionPrompt", () => {
  it("holds every field of the record that the facts need", () => {
    const { prompt } = buildExtractionPrompt(
      recordWith({ minimumAge: "6 Months", maximumAge: "17 Years" }),
    );
    expect(prompt).toBe(`Study id: NCT00000000
Title: An example study
Conditions:
- Asthma
- Allergy, seasonal
Sex: FEMALE
Minimum age: 6 Months
Maximum age: 17 Years

Eligibility criteria:
Inclusion Criteria:

* Asthma

Exclusion Criteria:

* Smoker`);
  });

  it("says when an age is not stated", () => {
    const { prompt } = buildExtractionPrompt(recordWith({}));
    expect(prompt).toContain("Minimum age: not stated\nMaximum age: not stated\n");
  });

  it("gives every study the same system text", () => {
    const first = buildExtractionPrompt(recordWith({}));
    const second = buildExtractionPrompt(recordWith({ minimumAge: "18 Years" }));
    expect(first.system).toBe(second.system);
    expect(first.system).toContain("Never guess");
  });
});
