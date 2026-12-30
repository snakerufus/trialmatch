import { z } from "zod";

/** The part of a raw ClinicalTrials.gov record that we use, in the shape of the registry. */
export const StudyRecord = z.object({
  protocolSection: z.object({
    identificationModule: z.object({ nctId: z.string(), briefTitle: z.string() }),
    statusModule: z.object({
      overallStatus: z.string(),
      lastUpdatePostDateStruct: z.object({ date: z.string() }),
    }),
    conditionsModule: z.object({ conditions: z.array(z.string()) }),
    eligibilityModule: z.object({
      eligibilityCriteria: z.string(),
      sex: z.enum(["ALL", "FEMALE", "MALE"]),
      // The registry leaves out an age limit that the study does not state.
      minimumAge: z.string().optional(),
      maximumAge: z.string().optional(),
      stdAges: z.array(z.string()),
    }),
  }),
});

export type StudyRecord = z.infer<typeof StudyRecord>;
