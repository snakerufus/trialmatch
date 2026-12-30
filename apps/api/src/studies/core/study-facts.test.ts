import { describe, expect, it } from "vitest";
import { z } from "zod";
import { StudyFacts } from "./study-facts.js";

const facts: StudyFacts = {
  nctId: "NCT00000000",
  title: "An example study",
  conditions: ["Asthma"],
  sex: "all",
  minAgeYears: 0.5,
  maxAgeYears: null,
  inclusionSummary: "Children with asthma.",
  exclusionSummary: "",
  keyExclusions: [],
};

describe("StudyFacts", () => {
  it("accepts an age that is not stated and a study without exclusions", () => {
    expect(StudyFacts.parse(facts)).toEqual(facts);
  });

  it("accepts more key exclusions than the description asks for", () => {
    const keyExclusions = Array.from({ length: 11 }, (_, index) => `Exclusion ${index + 1}`);
    expect(StudyFacts.parse({ ...facts, keyExclusions }).keyExclusions).toHaveLength(11);
  });

  it("refuses a missing age: only null means not stated", () => {
    const { maxAgeYears: _max, ...withoutMaxAge } = facts;
    expect(StudyFacts.safeParse(withoutMaxAge).success).toBe(false);
  });

  it("describes and requires every field in the JSON schema that the model receives", () => {
    const { properties = {}, required } = z.toJSONSchema(StudyFacts);
    expect(required).toEqual(Object.keys(facts));
    for (const name of Object.keys(facts)) {
      expect(properties[name], name).toHaveProperty("description");
    }
  });
});
