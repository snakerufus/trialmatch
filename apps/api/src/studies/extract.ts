import type { Generate } from "@trialmatch/llm-gateway";
import { buildExtractionPrompt } from "./core/prompts.js";
import { StudyFacts } from "./core/study-facts.js";
import type { StudyRecord } from "./core/study-record.js";

export function extractStudyFacts(
  generate: Generate,
  record: StudyRecord,
  { requestId }: { requestId: string },
) {
  const prompt = buildExtractionPrompt(record);
  return generate({ task: "extraction", requestId, ...prompt, schema: StudyFacts });
}
