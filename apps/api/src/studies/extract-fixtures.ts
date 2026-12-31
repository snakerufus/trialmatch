import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  type Attempt,
  createGateway,
  createModels,
  DEFAULT_POLICY,
  type Generate,
  type ModelRef,
  type RouteEntry,
} from "@trialmatch/llm-gateway";
import type { StudyFacts } from "./core/study-facts.js";
import { StudyRecord } from "./core/study-record.js";
import { extractStudyFacts } from "./extract.js";

type Extraction = Awaited<ReturnType<typeof extractStudyFacts>>;
type Outcome = { result: Extraction; latencyMs: number; wrongCopies: string[] };
type Run = { at: string; route: ModelRef[]; generate: Generate };
type Tokens = { inputTokens: number; outputTokens: number };

const FIXTURES = fileURLToPath(new URL("../../../../evals/fixtures/ctgov", import.meta.url));
const RESULTS = fileURLToPath(new URL("../../../../evals/results", import.meta.url));
const RESULTS_FILE = join(RESULTS, "extractions.jsonl");

const USAGE = `Usage: extract:fixtures <ModelRef>[,<ModelRef>...] [--limit N]
A ModelRef is anthropic:<model>, openai:<model> or ollama:<model>. N is a whole number from 1.
With more than one, a model is called when those before it have failed.`;
const COPIED_FIELDS = 4;

const CLOUD_TIMEOUT_MS = 30_000;
// A long answer can take two minutes on a local model.
const LOCAL_TIMEOUT_MS = 180_000;

async function main(): Promise<void> {
  const args = readArguments();
  if (args === undefined) return fail(USAGE);
  const { route, limit } = args;
  const models = createModels({
    modelRefs: route,
    anthropicApiKey: process.env["ANTHROPIC_API_KEY"],
    openaiApiKey: process.env["OPENAI_API_KEY"],
  });
  // The gateway would skip them: the results would not be those of the route asked for.
  const withoutKey = route.filter((ref) => !models.has(ref));
  if (withoutKey.length > 0) {
    const names = withoutKey.join(", ");
    return fail(`No API key for ${names}: set ANTHROPIC_API_KEY or OPENAI_API_KEY in .env`);
  }
  const { generate } = createGateway({
    models,
    routes: { extraction: route.map(toRouteEntry) },
    policy: DEFAULT_POLICY,
    clock: Date,
    random: Math.random,
    sleep: setTimeout,
  });

  await mkdir(RESULTS, { recursive: true });
  const run = { at: new Date().toISOString(), route, generate };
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
function readArguments(): { route: ModelRef[]; limit: number | undefined } | undefined {
  try {
    const { positionals, values } = parseArgs({
      allowPositionals: true,
      options: { limit: { type: "string" } },
    });
    const [list, ...others] = positionals;
    if (list === undefined || others.length > 0) return undefined;
    const route = list.split(",");
    if (!route.every(isModelRef)) return undefined;
    if (values.limit === undefined) return { route, limit: undefined };
    return /^[1-9]\d*$/.test(values.limit) ? { route, limit: Number(values.limit) } : undefined;
  } catch {
    // An unknown option, or --limit without a value.
    return undefined;
  }
}

function isModelRef(text: string): text is ModelRef {
  return /^(anthropic|openai|ollama):./.test(text);
}

function toRouteEntry(model: ModelRef): RouteEntry {
  const timeoutMs = model.startsWith("ollama:") ? LOCAL_TIMEOUT_MS : CLOUD_TIMEOUT_MS;
  return { model, effort: "medium", timeoutMs };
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

async function extractOne({ at, route, generate }: Run, record: StudyRecord): Promise<Outcome> {
  const start = performance.now();
  const result = await extractStudyFacts(generate, record, { requestId: randomUUID() });
  const latencyMs = Math.round(performance.now() - start);
  const wrongCopies = result.ok ? findWrongCopies(result.value.output, record) : [];
  const outcome = { result, latencyMs, wrongCopies };

  const { identificationModule, eligibilityModule } = record.protocolSection;
  const { nctId } = identificationModule;
  const registryAge = [eligibilityModule.minimumAge ?? null, eligibilityModule.maximumAge ?? null];
  const model = result.ok ? result.value.model : null;
  const line = { at, route, model, nctId, registryAge, latencyMs, result };
  // Written at once: a run that stops keeps the answers already paid.
  await appendFile(RESULTS_FILE, `${JSON.stringify(line)}\n`);
  console.log(`${nctId}  ${describeOutcome(outcome)}`);
  for (const attempt of attemptsOf(result)) console.log(`  ${describeAttempt(attempt)}`);
  return outcome;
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
  const tokens = tokensOf(result);
  return [
    result.ok ? "valid" : result.error.kind,
    ...(isRepaired(result) ? ["repaired"] : []),
    `in ${tokens?.inputTokens ?? "-"}`,
    `out ${tokens?.outputTokens ?? "-"}`,
    `${latencyMs} ms`,
    ...(result.ok ? [`wrong: ${wrongCopies.join(", ") || "none"}`] : []),
  ].join("  ");
}

function describeAttempt({ model, outcome, status, latencyMs }: Attempt): string {
  return [model, outcome, `status ${status ?? "-"}`, `${latencyMs} ms`].join("  ");
}

function attemptsOf(result: Extraction): Attempt[] {
  return result.ok ? result.value.attempts : result.error.attempts;
}

function isRepaired(result: Extraction): boolean {
  return attemptsOf(result).some(({ repaired }) => repaired);
}

/** The sum over the attempts with a usage. Undefined when there is none. */
function tokensOf(result: Extraction): Tokens | undefined {
  const usages = attemptsOf(result).flatMap(({ usage }) => usage ?? []);
  if (usages.length === 0) return undefined;
  return {
    inputTokens: usages.reduce((sum, { inputTokens }) => sum + inputTokens, 0),
    outputTokens: usages.reduce((sum, { outputTokens }) => sum + outputTokens, 0),
  };
}

function printSummary(outcomes: Outcome[]): void {
  const total = outcomes.length;
  const results = outcomes.map(({ result }) => result);
  const valid = results.filter(({ ok }) => ok).length;
  const wrong = outcomes.flatMap(({ wrongCopies }) => wrongCopies).length;
  const tokens = results.map(tokensOf).filter((sum) => sum !== undefined);
  const latencies = outcomes.map(({ latencyMs }) => latencyMs);
  // Shown only when a mean covers fewer studies than the run.
  const coverage = tokens.length < total ? ` (${tokens.length} of ${total})` : "";

  console.log(`
validity rate       ${formatRate(valid, total)}
repair rate         ${formatRate(results.filter(isRepaired).length, total)}
wrong copies        ${wrong} of ${valid * COPIED_FIELDS}
mean input tokens   ${formatMean(tokens.map(({ inputTokens }) => inputTokens))}${coverage}
mean output tokens  ${formatMean(tokens.map(({ outputTokens }) => outputTokens))}${coverage}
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
