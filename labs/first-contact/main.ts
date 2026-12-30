import { appendFile, mkdir, readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { measure, type Measurement } from "./measure.ts";
import models from "./models.json" with { type: "json" };
import { stream as anthropic } from "./providers/anthropic.ts";
import { stream as ollama } from "./providers/ollama.ts";
import { stream as openai } from "./providers/openai.ts";
import { CallError, isNetworkError } from "./providers/provider.ts";

type Provider = keyof typeof models;
type Options = { providers: Provider[]; promptFile: string; runs: number; effort?: string };

const streams = { anthropic, openai, ollama };
const TIMEOUT_MS = 3 * 60 * 1000;

const COLUMNS = [
  { title: "provider", width: 10 },
  { title: "model", width: 18 },
  { title: "status", width: 28 },
  { title: "input", width: 7 },
  { title: "output", width: 7 },
  { title: "reasoning", width: 10 },
  { title: "cost", width: 11 },
  { title: "ttft", width: 9 },
  { title: "total", width: 9 },
  { title: "stop reason", width: 0 },
];

function readOptions(): Options {
  const { values } = parseArgs({
    options: {
      provider: { type: "string" },
      prompt: { type: "string", default: "fixtures/prompt.txt" },
      runs: { type: "string", default: "1" },
      effort: { type: "string" },
    },
  });
  const all = Object.keys(models) as Provider[];
  const providers = all.filter((name) => (values.provider ?? name) === name);
  if (providers.length === 0) throw new Error(`--provider must be one of: ${all.join(", ")}`);
  if (!/^[1-9]\d*$/.test(values.runs)) throw new Error("--runs must be a positive whole number");
  return {
    providers,
    promptFile: values.prompt,
    runs: Number(values.runs),
    ...(values.effort !== undefined && { effort: values.effort }),
  };
}

async function main(): Promise<void> {
  const options = readOptions();
  const prompt = await readFile(options.promptFile, "utf8");
  printRow(COLUMNS.map(({ title }) => title));
  for (const provider of options.providers) {
    const measurements: Measurement[] = [];
    for (let run = 0; run < options.runs; run++) {
      const measurement = await callOnce(provider, prompt, options);
      if (measurement !== undefined) measurements.push(measurement);
    }
    if (options.runs > 1) printSummary(provider, measurements);
  }
}

/** Prints the row of one call and saves it if it succeeds. No provider error stops the run. */
async function callOnce(
  provider: Provider,
  prompt: string,
  { promptFile, effort }: Options,
): Promise<Measurement | undefined> {
  const model = models[provider];
  const input = { model, prompt, ...(effort !== undefined && { effort }) };
  let measurement: Measurement;
  try {
    const chunks = streams[provider](input, AbortSignal.timeout(TIMEOUT_MS));
    measurement = await measure(`${provider}:${model}`, chunks);
  } catch (error) {
    printRow([provider, model, statusOf(error), "-", "-", "-", "-", "-", "-", "-"]);
    return undefined;
  }
  printRow([provider, model, "ok", ...cellsOf(measurement)]);
  await save({
    at: new Date().toISOString(),
    provider,
    model,
    prompt: promptFile,
    effort: effort ?? null,
    ...measurement,
  });
  return measurement;
}

/** Never the message of an error: a provider's message can repeat part of the API key. */
function statusOf(error: unknown): string {
  if (error instanceof CallError) {
    const { status, httpStatus, code } = error.failure;
    if (status === "skipped") return status;
    return [status, httpStatus, code].filter((part) => part !== undefined).join(" ");
  }
  if (error instanceof DOMException && error.name === "TimeoutError") return "failed timeout";
  if (isNetworkError(error)) return "failed connection_lost";
  return "failed unexpected_error";
}

async function save(record: object): Promise<void> {
  await mkdir("results", { recursive: true });
  await appendFile("results/runs.jsonl", `${JSON.stringify(record)}\n`);
}

function cellsOf(measurement: Measurement): string[] {
  return [
    String(measurement.inputTokens),
    String(measurement.outputTokens),
    String(measurement.reasoningTokens),
    `$${measurement.costUsd.toFixed(6)}`,
    milliseconds(measurement.ttftMs),
    milliseconds(measurement.totalMs),
    measurement.stopReason,
  ];
}

function printRow(cells: string[]): void {
  const padded = cells.map((cell, index) => cell.padEnd(COLUMNS[index]?.width ?? 0));
  console.log(padded.join(" ").trimEnd());
}

function printSummary(provider: Provider, measurements: Measurement[]): void {
  const texts = measurements.map(({ text }) => text);
  const ttfts = measurements.map(({ ttftMs }) => ttftMs).filter((ttft) => ttft !== null);
  const totals = measurements.map(({ totalMs }) => totalMs);
  console.log(
    [
      `${provider}: ${measurements.length} ok`,
      `ttft min/median/max ${spread(ttfts)}`,
      `total min/median/max ${spread(totals)}`,
      `${new Set(texts).size} distinct texts`,
      `${texts.filter(isJson).length} parse as JSON`,
    ].join(", "),
  );
}

function spread(values: number[]): string {
  const sorted = values.toSorted((a, b) => a - b);
  return [sorted.at(0), median(sorted), sorted.at(-1)].map(milliseconds).join(" / ");
}

function median(sorted: number[]): number | undefined {
  const upper = sorted[Math.floor(sorted.length / 2)];
  const lower = sorted[Math.ceil(sorted.length / 2) - 1];
  return upper === undefined || lower === undefined ? undefined : (lower + upper) / 2;
}

function milliseconds(value: number | null | undefined): string {
  return value === null || value === undefined ? "-" : `${Math.round(value)}ms`;
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

try {
  await main();
} catch (error) {
  // Wrong options, or a file that cannot be read or written: provider errors do not get here.
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
