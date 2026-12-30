import { z } from "zod";

/**
 * What a model extracts from a study. The descriptions travel in the JSON schema: they are part
 * of the prompt. Nullable and never optional, because OpenAI refuses optional fields.
 */
export const StudyFacts = z.object({
  nctId: z.string().describe("The study id, copied exactly. Never null."),
  title: z.string().describe("The study title, copied exactly. Never null."),
  conditions: z
    .array(z.string())
    .describe("The conditions, copied exactly and in the same order. Never null."),
  sex: z
    .enum(["all", "female", "male"])
    .describe("The sex that can take part, in lower case. Never null."),
  minAgeYears: z
    .number()
    .nullable()
    .describe(
      "The stated minimum age in years. Convert other units and round to 2 decimals: " +
        "6 Months is 0.5, 28 Days is 0.08. Use null when the minimum age is not stated.",
    ),
  maxAgeYears: z
    .number()
    .nullable()
    .describe(
      "The stated maximum age in years. Convert other units and round to 2 decimals: " +
        "6 Months is 0.5, 28 Days is 0.08. Use null when the maximum age is not stated.",
    ),
  inclusionSummary: z
    .string()
    .describe(
      "The inclusion criteria in 1 to 3 sentences of plain English. " +
        "Use an empty string, never null, when the text states none.",
    ),
  exclusionSummary: z
    .string()
    .describe(
      "The exclusion criteria in 1 to 3 sentences of plain English. " +
        "Use an empty string, never null, when the text states none.",
    ),
  // The limit is only in the description: an eleventh item must not invalidate a paid answer.
  keyExclusions: z
    .array(z.string())
    .describe(
      "The clinical exclusion criteria, one short phrase each, in the order of the text: " +
        "conditions, treatments and laboratory limits. Leave out consent, logistics and the " +
        "opinion of the investigator. At most 10: if there are more, keep the first 10. " +
        "Use an empty array, never null, when there are none.",
    ),
});

export type StudyFacts = z.infer<typeof StudyFacts>;
