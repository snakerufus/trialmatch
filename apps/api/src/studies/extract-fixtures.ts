import { appendFile, mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createModels, type Model, type ModelRef } from "@trialmatch/llm-gateway";
import { err } from "@trialmatch/result";
import type { StudyFacts } from "./core/study-facts.js";
import { StudyRecord } from "./core/study-record.js";
import { extractStudyFacts } from "./extract.js";

type Extraction = Awaited<ReturnType<typeof extractStudyFacts>>;
type Outcome = { result: Extraction; latencyMs: number; wrongCopies: string[] };
type Run = { at: string; ref: ModelRef; model: Model };

const FIXTURES = fileURLToPath(new URL("../../../../evals/fixtures/ctgov", import.meta.url));
const RESULTS = fileURLToPath(new URL("../../../../evals/results", import.meta.url));
const RESULTS_FILE = join(RESULTS, "extractions.jsonl");

const USAGE = `Usage: extract:fixtures <ModelRef> [--limit N]
A ModelRef is anthropic:<model>, openai:<model> or ollama:<model>. N is a whole number from 1.`;
const COPIED_FIELDS = 4;

async function main(): Promise<void> {
  const args = readArguments();
  if (args === undefined) return fail(USAGE);
  const { ref, limit } = args;
  const model = createModels({
    modelRefs: [ref],
    anthropicApiKey: process.env["ANTHROPIC_API_KEY"],
    openaiApiKey: process.env["OPENAI_API_KEY"],
  }).get(ref);
  if (model === undefined) {
    return fail(`No API key for ${ref}: set ANTHROPIC_API_KEY or OPENAI_API_KEY in .env`);
  }

  await mkdir(RESULTS, { recursive: true });
  const run = { at: new Date().toISOString(), ref, model };
  const outcomes: Outcome[] = [];
  for (const record of await readRecords(limit)) {
    outcomes.push(await extractOne(run, record));
  }
  printSummary(outcomes);
}

function fail(message: string): void {
  console.error(message);
  process.exitCode = 1;
}

/** Undefined when the arguments are not valid. */
function readArguments(): { ref: ModelRef; limit: number | undefined } | undefined {
  try {
    const { positionals, values } = parseArgs({
      allowPositionals: true,
      options: { limit: { type: "string" } },
    });
    const [ref, ...others] = positionals;
    if (ref === undefined || !isModelRef(ref) || others.length > 0) return undefined;
    if (values.limit === undefined) return { ref, limit: undefined };
    return /^[1-9]\d*$/.test(values.limit) ? { ref, limit: Number(values.limit) } : undefined;
  } catch {
    // An unknown option, or --limit without a value.
    return undefined;
  }
}

function isModelRef(text: string): text is ModelRef {
  return /^(anthropic|openai|ollama):./.test(text);
}

async function readRecords(limit: number | undefined): Promise<StudyRecord[]> {
  const names = (await readdir(FIXTURES)).filter((name) => name.endsWith(".json"));
  const picked = names.sort().slice(0, limit);
  return Promise.all(
    picked.map(async (name) =>
      StudyRecord.parse(JSON.parse(await readFile(join(FIXTURES, name), "utf8"))),
    ),
  );
}

async function extractOne({ at, ref, model }: Run, record: StudyRecord): Promise<Outcome> {
  const start = performance.now();
  const result = await extractStudyFacts(model, record);
  const latencyMs = Math.round(performance.now() - start);
  const wrongCopies = result.ok ? findWrongCopies(result.value.output, record) : [];
  const outcome = { result, latencyMs, wrongCopies };

  const { identificationModule, eligibilityModule } = record.protocolSection;
  const { nctId } = identificationModule;
  const registryAge = [eligibilityModule.minimumAge ?? null, eligibilityModule.maximumAge ?? null];
  const line = { at, model: ref, nctId, registryAge, latencyMs, result: withoutMessage(result) };
  // Written at once: a run that stops keeps the answers already paid.
  await appendFile(RESULTS_FILE, `${JSON.stringify(line)}\n`);
  console.log(`${nctId}  ${describeOutcome(outcome)}`);
  return outcome;
}

/** The message of a provider error can repeat part of the key. */
function withoutMessage(result: Extraction) {
  if (result.ok || result.error.kind !== "provider") return result;
  const { kind, status, usage } = result.error;
  return err({ kind, status, usage });
}

function findWrongCopies(facts: StudyFacts, record: StudyRecord): string[] {
  const { identificationModule, conditionsModule, eligibilityModule } = record.protocolSection;
  const checks = {
    nctId: facts.nctId === identificationModule.nctId,
    title: facts.title === identificationModule.briefTitle,
    conditions: JSON.stringify(facts.conditions) === JSON.stringify(conditionsModule.conditions),
    sex: facts.sex.toLowerCase() === eligibilityModule.sex.toLowerCase(),
  } satisfies Partial<Record<keyof StudyFacts, boolean>>;
  return Object.entries(checks)
    .filter(([, isEqual]) => !isEqual)
    .map(([field]) => field);
}

function describeOutcome({ result, latencyMs, wrongCopies }: Outcome): string {
  const usage = usageOf(result);
  return [
    result.ok ? "valid" : describeError(result.error),
    ...(isRepaired(result) ? ["repaired"] : []),
    `in ${usage?.inputTokens ?? "-"}`,
    `out ${usage?.outputTokens ?? "-"}`,
    `${latencyMs} ms`,
    ...(result.ok ? [`wrong: ${wrongCopies.join(", ") || "none"}`] : []),
  ].join("  ");
}

function describeError(error: Extract<Extraction, { ok: false }>["error"]): string {
  return error.kind === "provider" ? `provider ${error.status ?? "without status"}` : error.kind;
}

function isRepaired(result: Extraction): boolean {
  return result.ok && result.value.attempts === 2;
}

function usageOf(result: Extraction) {
  return result.ok ? result.value.usage : result.error.usage;
}

function printSummary(outcomes: Outcome[]): void {
  const total = outcomes.length;
  const results = outcomes.map(({ result }) => result);
  const valid = results.filter(({ ok }) => ok).length;
  const wrong = outcomes.flatMap(({ wrongCopies }) => wrongCopies).length;
  const usages = results.map(usageOf).filter((usage) => usage !== undefined);
  const latencies = outcomes.map(({ latencyMs }) => latencyMs);
  // Shown only when a mean covers fewer studies than the run.
  const coverage = usages.length < total ? ` (${usages.length} of ${total})` : "";

  console.log(`
validity rate       ${formatRate(valid, total)}
repair rate         ${formatRate(results.filter(isRepaired).length, total)}
wrong copies        ${wrong} of ${valid * COPIED_FIELDS}
mean input tokens   ${formatMean(usages.map(({ inputTokens }) => inputTokens))}${coverage}
mean output tokens  ${formatMean(usages.map(({ outputTokens }) => outputTokens))}${coverage}
median latency      ${median(latencies)} ms
maximum latency     ${Math.max(...latencies)} ms`);
}

function formatRate(count: number, total: number): string {
  return `${((100 * count) / total).toFixed(1)}% (${count} of ${total})`;
}

function formatMean(values: number[]): string {
  if (values.length === 0) return "n/a";
  return String(Math.round(values.reduce((sum, value) => sum + value, 0) / values.length));
}

function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const upper = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const lower = sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
  return Math.round((lower + upper) / 2);
}

try {
  await main();
} catch (error) {
  // Without the message: the one of an invalid header repeats the whole key.
  const { name, stack = "" } = error instanceof Error ? error : new Error();
  const frames = stack.split("\n").filter((line) => line.startsWith("    at "));
  fail(["Stopped by an unexpected error:", name, ...frames].join("\n"));
}
