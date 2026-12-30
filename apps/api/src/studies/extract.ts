import { generateStructured, type Model } from "@trialmatch/llm-gateway";
import { buildExtractionPrompt } from "./core/prompts.js";
import { StudyFacts } from "./core/study-facts.js";
import type { StudyRecord } from "./core/study-record.js";

export function extractStudyFacts(model: Model, record: StudyRecord) {
  return generateStructured(model, { ...buildExtractionPrompt(record), schema: StudyFacts });
}
